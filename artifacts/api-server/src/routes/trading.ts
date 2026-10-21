import { Router, type IRouter, type Request, type Response } from "express";
import {
  cancelOrderOrBot,
  closeTradingPosition,
  createBot,
  createOrder,
  processWebhookToken,
  refreshMarkets,
  tradingSnapshot,
  type CreateBotInput,
  type CreateOrderInput,
  type TradeTargetInput,
} from "../lib/trading-engine";
import { initializeTradingDatabase } from "../lib/trading-db";

const router: IRouter = Router();
initializeTradingDatabase();

type Body = Record<string, unknown>;
const webhookRateWindows = new Map<string, number[]>();
const tokenPattern = /^[A-Za-z0-9_-]{24,64}$/;

function bodyObject(value: unknown): Body {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object");
  return value as Body;
}

function requiredString(body: Body, key: string, options: { min?: number; max?: number; pattern?: RegExp } = {}) {
  const value = body[key];
  if (typeof value !== "string") throw new Error(`${key} must be text`);
  const result = value.trim();
  if (result.length < (options.min ?? 1) || result.length > (options.max ?? 128)) throw new Error(`${key} has an invalid length`);
  if (options.pattern && !options.pattern.test(result)) throw new Error(`${key} has an invalid format`);
  return result;
}

function optionalNumber(body: Body, key: string) {
  if (body[key] === undefined || body[key] === null || body[key] === "") return undefined;
  const value = Number(body[key]);
  if (!Number.isFinite(value)) throw new Error(`${key} must be a finite number`);
  return value;
}

function requiredNumber(body: Body, key: string, minimum: number, maximum: number) {
  const value = optionalNumber(body, key);
  if (value === undefined || value < minimum || value > maximum) throw new Error(`${key} must be between ${minimum} and ${maximum}`);
  return value;
}

function enumValue<T extends string>(body: Body, key: string, values: readonly T[]): T {
  const value = body[key];
  if (typeof value !== "string" || !values.includes(value as T)) throw new Error(`${key} must be one of: ${values.join(", ")}`);
  return value as T;
}

function parseTargets(value: unknown): TradeTargetInput[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 8) throw new Error("takeProfitTargets must contain at most 8 targets");
  return value.map((item, index) => {
    const target = bodyObject(item);
    const triggerMode = enumValue(target, "triggerMode", ["price", "webhook"] as const);
    const triggerPrice = optionalNumber(target, "triggerPrice");
    if (triggerMode === "price" && (triggerPrice === undefined || triggerPrice <= 0)) {
      throw new Error(`Take-profit target ${index + 1} needs a positive trigger price`);
    }
    return {
      triggerMode,
      ...(triggerPrice === undefined ? {} : { triggerPrice }),
      quantityPercent: requiredNumber(target, "quantityPercent", 1, 100),
    };
  });
}

function parseOrder(value: unknown): CreateOrderInput {
  const body = bodyObject(value);
  const orderType = enumValue(body, "orderType", ["market", "limit", "stop", "trailing"] as const);
  const triggerMode = enumValue(body, "triggerMode", ["price", "webhook"] as const);
  const stopLossMode = enumValue(body, "stopLossMode", ["disabled", "price", "webhook"] as const);
  const limitPrice = optionalNumber(body, "limitPrice");
  const triggerPrice = optionalNumber(body, "triggerPrice");
  const stopLossPrice = optionalNumber(body, "stopLossPrice");
  const trailingPercent = optionalNumber(body, "trailingPercent");
  if (orderType === "limit" && (limitPrice === undefined || limitPrice <= 0)) throw new Error("Limit orders need a positive limitPrice");
  if (orderType === "stop" && triggerMode === "price" && (triggerPrice === undefined || triggerPrice <= 0)) throw new Error("Price-triggered stop orders need a positive triggerPrice");
  if (orderType === "trailing" && triggerMode === "price" && (triggerPrice === undefined || triggerPrice <= 0)) throw new Error("Price-triggered trailing orders need a positive triggerPrice");
  if (orderType === "trailing" && (trailingPercent === undefined || trailingPercent <= 0 || trailingPercent > 100)) throw new Error("Trailing distance must be between 0 and 100 percent");
  if (stopLossMode === "price" && (stopLossPrice === undefined || stopLossPrice <= 0)) throw new Error("Price-based stop loss needs a positive stopLossPrice");
  return {
    market: requiredString(body, "market", { max: 20, pattern: /^[A-Z0-9_]{1,20}$/ }),
    side: enumValue(body, "side", ["long", "short"] as const),
    orderType,
    size: requiredNumber(body, "size", 0.00000001, 1e12),
    leverage: requiredNumber(body, "leverage", 1, 100),
    ...(limitPrice === undefined ? {} : { limitPrice }),
    ...(triggerPrice === undefined ? {} : { triggerPrice }),
    ...(trailingPercent === undefined ? {} : { trailingPercent }),
    triggerMode,
    takeProfitTargets: parseTargets(body.takeProfitTargets),
    stopLossMode,
    ...(stopLossPrice === undefined ? {} : { stopLossPrice }),
  };
}

function parseBot(value: unknown): CreateBotInput {
  const body = bodyObject(value);
  const type = enumValue(body, "type", ["dca", "grid"] as const);
  const entryMode = enumValue(body, "entryMode", ["webhook", "price"] as const);
  const takeProfitMode = enumValue(body, "takeProfitMode", ["price", "webhook"] as const);
  const stopLossMode = enumValue(body, "stopLossMode", ["disabled", "price", "webhook"] as const);
  const entryPrice = optionalNumber(body, "entryPrice");
  const stopLossPrice = optionalNumber(body, "stopLossPrice");
  const gridLower = optionalNumber(body, "gridLower");
  const gridUpper = optionalNumber(body, "gridUpper");
  const gridLevels = optionalNumber(body, "gridLevels");
  const averagingCount = requiredNumber(body, "averagingCount", 0, 100);
  if (type === "dca" && entryMode === "price" && (entryPrice === undefined || entryPrice <= 0)) throw new Error("Price-triggered DCA entries need a positive entryPrice");
  if (stopLossMode === "price" && (stopLossPrice === undefined || stopLossPrice <= 0)) throw new Error("Price-based stop loss needs a positive stopLossPrice");
  if (type === "grid" && (gridLower === undefined || gridUpper === undefined || gridLower <= 0 || gridLower >= gridUpper)) {
    throw new Error("Grid bot needs a positive lower bound below its upper bound");
  }
  if (type === "grid" && (gridLevels === undefined || gridLevels < 2 || gridLevels > 40)) throw new Error("Grid levels must be between 2 and 40");
  if (!Number.isInteger(averagingCount)) throw new Error("averagingCount must be a whole number");
  if (type === "grid" && !Number.isInteger(gridLevels)) throw new Error("gridLevels must be a whole number");
  const repeatOnClose = body.repeatOnClose;
  if (typeof repeatOnClose !== "boolean") throw new Error("repeatOnClose must be a boolean");
  return {
    market: requiredString(body, "market", { max: 20, pattern: /^[A-Z0-9_]{1,20}$/ }),
    type,
    side: enumValue(body, "side", ["long", "short"] as const),
    size: requiredNumber(body, "size", 0.00000001, 1e12),
    leverage: requiredNumber(body, "leverage", 1, 100),
    entryMode,
    ...(entryPrice === undefined ? {} : { entryPrice }),
    averagingCount,
    stepPercent: requiredNumber(body, "stepPercent", 0.01, 100),
    sizeMultiplier: requiredNumber(body, "sizeMultiplier", 0.01, 100),
    repeatOnClose,
    takeProfitMode,
    stopLossMode,
    ...(stopLossPrice === undefined ? {} : { stopLossPrice }),
    takeProfitTargets: parseTargets(body.takeProfitTargets),
    ...(gridLower === undefined ? {} : { gridLower }),
    ...(gridUpper === undefined ? {} : { gridUpper }),
    ...(gridLevels === undefined ? {} : { gridLevels }),
  };
}

function paramString(request: Request, name: string) {
  const value = request.params[name];
  return Array.isArray(value) ? value[0] : value;
}

function sendValidationError(res: Response, error: unknown) {
  const message = error instanceof Error ? error.message : "Invalid request";
  res.status(message.includes("not available") ? 404 : 400).json({ error: message });
}

function rateLimited(token: string) {
  const now = Date.now();
  const recent = (webhookRateWindows.get(token) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 30) {
    webhookRateWindows.set(token, recent);
    return true;
  }
  recent.push(now);
  webhookRateWindows.set(token, recent);
  return false;
}

function handleWebhook(request: Request, response: Response) {
  const token = paramString(request, "token") ?? "";
  if (!tokenPattern.test(token)) {
    response.status(404).json({ error: "Webhook endpoint is unavailable" });
    return;
  }
  if (rateLimited(token)) {
    response.setHeader("Retry-After", "60");
    response.status(429).json({ error: "Webhook rate limit exceeded" });
    return;
  }
  const suppliedKey = request.get("Idempotency-Key") ?? request.get("X-Webhook-Event-Id");
  const idempotencyKey = suppliedKey?.trim() || `tv-${Math.floor(Date.now() / 1000)}`;
  if (idempotencyKey.length > 128 || /[\u0000-\u001f\u007f]/.test(idempotencyKey)) {
    response.status(400).json({ error: "Invalid idempotency key" });
    return;
  }
  const result = processWebhookToken(token, idempotencyKey);
  response.status(result.status).json(result.found
    ? { ok: true, duplicate: result.duplicate, result: result.result }
    : { error: result.message });
}

router.get("/trading/snapshot", async (_request, response, next) => {
  try {
    const markets = await refreshMarkets();
    response.json({
      ...tradingSnapshot(),
      markets: markets.markets,
      marketFreshness: markets.freshness,
      marketError: markets.error,
    });
  } catch (error) { next(error); }
});

router.get("/trading/markets", async (_request, response, next) => {
  try {
    const result = await refreshMarkets();
    response.status(result.freshness === "unavailable" ? 503 : 200).json(result);
  } catch (error) { next(error); }
});

router.post("/trading/orders", async (request, response) => {
  try {
    const markets = await refreshMarkets();
    if (markets.freshness !== "live") {
      response.status(503).json({ error: markets.error ?? "Live Kraken Futures quotes are unavailable; paper order was not placed" });
      return;
    }
    response.status(201).json(createOrder(parseOrder(request.body)));
  } catch (error) { sendValidationError(response, error); }
});

router.post("/trading/bots", async (request, response) => {
  try {
    const markets = await refreshMarkets();
    if (markets.freshness !== "live") {
      response.status(503).json({ error: markets.error ?? "Live Kraken Futures quotes are unavailable; bot was not created" });
      return;
    }
    response.status(201).json(createBot(parseBot(request.body)));
  } catch (error) { sendValidationError(response, error); }
});

router.post("/trading/orders/:orderId/cancel", (request, response) => {
  try {
    const orderId = paramString(request, "orderId") ?? "";
    const result = cancelOrderOrBot("order", orderId);
    response.status(result.accepted ? 200 : 409).json(result);
  } catch (error) { sendValidationError(response, error); }
});

router.post("/trading/bots/:botId/cancel", (request, response) => {
  try {
    const botId = paramString(request, "botId") ?? "";
    const result = cancelOrderOrBot("bot", botId);
    response.status(result.accepted ? 200 : 409).json(result);
  } catch (error) { sendValidationError(response, error); }
});

router.post("/trading/positions/:positionId/close", (request, response) => {
  const positionId = paramString(request, "positionId") ?? "";
  const result = closeTradingPosition(positionId);
  response.status(result.accepted ? 200 : 409).json(result);
});

// The request payload is deliberately not inspected: each opaque URL selects one preconfigured action.
router.post("/trading/webhooks/:token", handleWebhook);
router.post("/trading/webhooks/:token/test", handleWebhook);

export default router;
