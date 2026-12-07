import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { buildV2BuyOrder, kellyFraction, MATERIAL_PRICE_MOVE, takerFeeDollars } from "../money-os-desk/src/lib/pricing.js";
import { isWeatherTicker, weatherBlocked } from "./desk-rules.js";
import { fetchMarket, fetchOrderbook, marketAsk, type RawMarket } from "./kalshi-public.js";
import { keysConfigured, readPositions, readShardCash, shardLabel, signedKalshi, type OpenPosition } from "./kalshi-private.js";
import { passwordConfigured, reviewPassword } from "./password.js";
import { readStakeFloor } from "./moneybot-settings.js";
import { serverFairFor } from "./scan.js";
import { appendOrderLog, deskRoot } from "./store.js";

export type OrderRequest = {
  source: "user-confirm" | "schedule" | "chat" | "webhook";
  confirm: unknown;
  password: unknown;
  ticker: unknown;
  side: unknown;
  count: unknown;
  price: unknown;
  acknowledgedPrice: unknown;
  acknowledgedEdge: unknown;
  /** Computed on the server just before the gate. Never taken from the browser. */
  serverEdge: number | null;
  intent_id?: unknown;
};

export type OrderDeps = {
  env: Record<string, string | undefined>;
  now?: () => number;
  fetchMarket?: (ticker: string) => Promise<RawMarket | null>;
  edgeFor?: (ticker: string, side: "YES" | "NO", price: number, count: number) => Promise<number | null>;
  fetchBook?: (ticker: string) => Promise<{ yesAsk: number; yesAskSize: number; noAsk: number; noAskSize: number } | null>;
  readCash?: () => Promise<Array<{ index: number; dollars: number | null; label: string }>>;
  readPositions?: () => Promise<OpenPosition[]>;
  fairFor?: (ticker: string, side: "YES" | "NO", price: number) => Promise<number | null>;
  includeCash?: boolean;
  send?: (body: unknown) => Promise<{ status: number; body: unknown }>;
  log?: (entry: Record<string, unknown>) => void;
};

export type OrderResult =
  | { ok: true; order: Record<string, unknown>; logged: true }
  | { ok: false; status: number; error: string; code: string; fresh?: Record<string, unknown>; logged: boolean };

const TICKER = /^[A-Z0-9._-]{2,80}$/;

export async function placeConfirmedOrder(input: OrderRequest, deps: OrderDeps): Promise<OrderResult> {
  const log = deps.log ?? ((entry) => appendOrderLog(deskRoot(deps.env), entry));
  const reject = (status: number, code: string, error: string, logged = false, fresh?: Record<string, unknown>): OrderResult => {
    if (logged) {
      log({
        at: new Date().toISOString(),
        code,
        error,
        ticker: typeof input.ticker === "string" ? input.ticker : "",
        side: input.side,
        count: input.count,
        price: input.price,
        source: input.source,
      });
    }
    return { ok: false, status, error, code, fresh, logged };
  };

  if (input.source !== "user-confirm") {
    return reject(403, "not_user", "Orders are only placed from an explicit confirmation. Nothing was placed.", true);
  }
  if (input.confirm !== true) {
    return reject(400, "no_confirm", "Confirm this exact trade before anything is placed. Nothing was placed.", true);
  }
  if (!passwordConfigured(deps.env.MONEY_DESK_APPROVAL_PASSWORD)) {
    return reject(403, "password_unset", "MONEY_DESK_APPROVAL_PASSWORD is not set. Nothing was placed.", true);
  }
  const password = reviewPassword(input.password, deps.env.MONEY_DESK_APPROVAL_PASSWORD, deps.env, deps.now?.() ?? Date.now());
  if (password === "locked") {
    return reject(403, "password_locked", "Approval is locked for 15 minutes after 5 failures. Nothing was placed.", true);
  }
  if (password !== "ok") {
    return reject(403, "password_rejected", "Approval rejected. Nothing was placed.", true);
  }

  const ticker = typeof input.ticker === "string" ? input.ticker.trim() : "";
  const side = input.side === "YES" || input.side === "NO" ? input.side : null;
  const count = typeof input.count === "number" ? input.count : Number(input.count);
  const price = typeof input.price === "number" ? input.price : Number(input.price);
  const acknowledged = typeof input.acknowledgedPrice === "number" ? input.acknowledgedPrice : Number(input.acknowledgedPrice);
  if (!TICKER.test(ticker) || !side || !Number.isFinite(count) || count <= 0 || !Number.isFinite(price) || price <= 0 || price >= 1) {
    return reject(400, "bad_order", "Ticker, side, count, and price must describe one exact trade. Nothing was placed.", true);
  }
  if (!Number.isFinite(acknowledged)) {
    return reject(400, "no_ack", "The previewed price has to be acknowledged. Nothing was placed.", true);
  }
  if (!keysConfigured(deps.env)) {
    return reject(403, "kalshi_unset", "KALSHI_API_KEY_ID or KALSHI_PRIVATE_KEY_PEM is not set. Nothing was placed.", true);
  }

  const market = await (deps.fetchMarket ?? fetchMarket)(ticker);
  if (!market) return reject(404, "no_market", `No Kalshi market for ${ticker}. Nothing was placed.`, true);
  const exchangeIndex = market.exchange_index;
  if (exchangeIndex == null || !Number.isInteger(exchangeIndex) || exchangeIndex < 0) {
    return reject(400, "no_shard", "This market has no exchange_index. Refusing to guess a shard. Nothing was placed.", true);
  }
  const book = await (deps.fetchBook ?? fetchOrderbook)(ticker);
  const quoted = liveAsk(market, book, side);
  if (!(quoted.price > 0) || quoted.price >= 1) {
    return reject(409, "no_quote", "No live ask. Nothing was placed.", true);
  }
  let serverEdge = input.serverEdge;
  if (deps.edgeFor) {
    try {
      serverEdge = await deps.edgeFor(ticker, side, quoted.price, count);
    } catch {
      serverEdge = null;
    }
  }
  const modelEdge = Number(input.acknowledgedEdge);
  const priceMoved = Math.abs(quoted.price - acknowledged) >= MATERIAL_PRICE_MOVE - 1e-9;
  const edgeBroken = Number.isFinite(modelEdge) && modelEdge >= 2 && serverEdge != null && serverEdge < 2;
  if (priceMoved || quoted.price > price + 0.001) {
    return reject(409, "price_moved", "The price moved. Nothing was placed. Confirm the new price and edge.", true, {
      ask: quoted.price,
      depth: quoted.size,
      fee_dollars: takerFeeDollars(quoted.price, count),
      edge_cents: serverEdge,
      acknowledged_edge: Number.isFinite(modelEdge) ? modelEdge : null,
    });
  }
  if (edgeBroken) {
    return reject(409, "edge_moved", "The edge fell below 2 cents. Nothing was placed. Confirm the new price and edge.", true, {
      ask: quoted.price,
      depth: quoted.size,
    });
  }
  if (quoted.size + 1e-9 < count) {
    return reject(409, "thin_book", `Only ${quoted.size} contracts are on the ask. Nothing was placed.`, true);
  }

  let cash: Array<{ index: number; dollars: number | null; label: string }> = [];
  try {
    cash = await (deps.readCash ?? (() => readShardCash(deps.env)))();
  } catch (error) {
    return reject(502, "balance_unread", `Shard cash could not be read (${error instanceof Error ? error.message : "error"}). Nothing was placed.`, true);
  }
  const shard = cash.find((row) => row.index === exchangeIndex);
  const cost = count * price + takerFeeDollars(price, count);
  const available = shard?.dollars;
  if (available == null) {
    return reject(409, "cash_unknown", `Cash on shard ${exchangeIndex} (${shardLabel(exchangeIndex)}) was not in the balance response. Nothing was placed and no transfer was sent.`, true);
  }
  if (available + 1e-9 < cost) {
    return reject(409, "insufficient_balance", `Shard ${exchangeIndex} (${shard?.label || shardLabel(exchangeIndex)}) has $${available.toFixed(2)}. This order needs $${cost.toFixed(2)} on that shard. Cash was not moved. Nothing was placed.`, true);
  }

  const rules = `${market.rules_primary || ""} ${market.rules_secondary || ""}`;
  if (weatherBlocked(deps.env) && isWeatherTicker(ticker, rules)) {
    return reject(403, "weather_blocked", "Weather markets are blocked. Nothing was placed.", true);
  }
  let fair: number | null = null;
  try {
    fair = deps.fairFor
      ? await deps.fairFor(ticker, side, price)
      : await serverFairFor(ticker, side, undefined, deps.env);
  } catch {
    fair = null;
  }
  if (fair == null || !(fair > 0) || fair > 1) {
    return reject(409, "no_server_fair", "No server fair value for this market. Nothing was placed.", true);
  }
  const stake = count * price;
  const kellyCap = 0.25 * kellyFraction(fair, price) * available;
  if (cost > kellyCap + 1e-9) {
    return reject(409, "over_kelly", "Stake plus fee is above quarter-Kelly of shard cash. Nothing was placed.", true);
  }
  const floor = readStakeFloor(deps.env).min_stake_usd;
  if (stake + 1e-9 < floor) {
    return reject(409, "under_floor", `Stake is under the $${floor} floor. The stake is not raised. Nothing was placed.`, true);
  }
  if (price < 0.25 && cost > available * 0.05 + 1e-9) {
    return reject(409, "longshot_cap", "Longshot stake plus fee is above 5% of shard cash. Nothing was placed.", true);
  }
  let positions: OpenPosition[] = [];
  try {
    positions = await (deps.readPositions ?? (() => readPositions(deps.env)))();
  } catch (error) {
    return reject(502, "positions_unread", `Open positions could not be read (${error instanceof Error ? error.message : "error"}). Nothing was placed.`, true);
  }
  if (positions.some((row) => row.ticker === ticker && row.contracts !== 0)) {
    return reject(409, "duplicate_position", "An open position already exists for this ticker. Nothing was placed.", true);
  }
  const intentId = typeof input.intent_id === "string" ? input.intent_id.trim() : "";
  const intent = takeIntent(deps.env, intentId, { ticker, side, count, price }, deps.now?.() ?? Date.now());
  if (!intent.ok) return reject(409, intent.code, intent.error, true);
  if (recentDuplicate(deps.env, ticker, side, deps.now?.() ?? Date.now())) {
    return reject(409, "duplicate_order", "This ticker and side was already sent in the last 24 hours. Nothing was placed.", true);
  }

  let body;
  try {
    body = buildV2BuyOrder({
      ticker,
      side,
      count,
      price,
      exchangeIndex,
      clientOrderId: intentId,
    });
  } catch (error) {
    return reject(400, "bad_order", error instanceof Error ? error.message : "Bad order. Nothing was placed.", true);
  }

  const send = deps.send ?? ((payload) => signedKalshi(deps.env, "POST", "/portfolio/events/orders", payload));
  rememberRecent(deps.env, ticker, side, deps.now?.() ?? Date.now());
  let response: { status: number; body: unknown };
  try {
    response = await send(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "order request failed";
    log({ at: new Date().toISOString(), code: "transport", error: message, ticker, side, count, price, exchange_index: market.exchange_index, request: publicOrder(body) });
    return { ok: false, status: 502, code: "transport", error: `${message} Nothing else was tried.`, logged: true };
  }
  const failed = response.status >= 400;
  const message = kalshiMessage(response.body) || (failed ? `Kalshi HTTP ${response.status}` : "placed");
  log({
    at: new Date().toISOString(),
    code: failed ? "exchange_rejected" : "placed",
    error: failed ? message : undefined,
    ticker,
    side,
    count,
    price,
    exchange_index: market.exchange_index,
    request: publicOrder(body),
    response: response.body,
    http_status: response.status,
  });
  if (failed) {
    return { ok: false, status: response.status, code: "exchange_rejected", error: `${message} Nothing was retried and no other market was tried.`, logged: true };
  }
  return { ok: true, logged: true, order: { request: publicOrder(body), response: response.body, shard: market.exchange_index, cost } };
}

function liveAsk(market: RawMarket, book: { yesAsk: number; yesAskSize: number; noAsk: number; noAskSize: number } | null, side: "YES" | "NO"): { price: number; size: number } {
  const fromMarket = marketAsk(market, side);
  if (!book) return fromMarket;
  const fromBook = side === "YES" ? { price: book.yesAsk, size: book.yesAskSize } : { price: book.noAsk, size: book.noAskSize };
  if (!(fromBook.price > 0)) return fromMarket;
  return { price: fromBook.price, size: fromBook.size || fromMarket.size };
}

function publicOrder(body: ReturnType<typeof buildV2BuyOrder>): Record<string, unknown> {
  return { ...body };
}

const INTENT_TTL_MS = 2 * 60 * 1000;
const RECENT_MS = 24 * 60 * 60 * 1000;

type IntentRecord = {
  id: string;
  hash: string;
  ticker: string;
  side: "YES" | "NO";
  count: number;
  price: number;
  expiresAt: number;
  used: boolean;
};

function intentFile(env: Record<string, string | undefined>): string {
  return path.join(deskRoot(env), "orders", "intents.json");
}

function recentFile(env: Record<string, string | undefined>): string {
  return path.join(deskRoot(env), "orders", "recent-orders.jsonl");
}

function paramsHash(input: { ticker: string; side: string; count: number; price: number }): string {
  const body = `${input.ticker}|${input.side}|${input.count}|${input.price.toFixed(4)}`;
  return createHash("sha256").update(body).digest("hex");
}

function readIntents(env: Record<string, string | undefined>): IntentRecord[] {
  const file = intentFile(env);
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(parsed) ? parsed as IntentRecord[] : [];
  } catch {
    return [];
  }
}

function writeIntents(env: Record<string, string | undefined>, rows: IntentRecord[]): void {
  const file = intentFile(env);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(rows));
}

function issueIntent(
  env: Record<string, string | undefined>,
  input: { ticker: string; side: "YES" | "NO"; count: number; price: number },
  now: number,
): IntentRecord {
  const row: IntentRecord = {
    id: randomUUID(),
    hash: paramsHash(input),
    ticker: input.ticker,
    side: input.side,
    count: input.count,
    price: input.price,
    expiresAt: now + INTENT_TTL_MS,
    used: false,
  };
  const live = readIntents(env).filter((item) => item.expiresAt > now);
  live.push(row);
  writeIntents(env, live);
  return row;
}

function takeIntent(
  env: Record<string, string | undefined>,
  id: string,
  input: { ticker: string; side: "YES" | "NO"; count: number; price: number },
  now: number,
): { ok: true } | { ok: false; code: string; error: string } {
  if (!id) return { ok: false, code: "intent_missing", error: "Preview this trade again. The order needs a fresh intent_id. Nothing was placed." };
  const rows = readIntents(env);
  const row = rows.find((item) => item.id === id);
  if (!row) return { ok: false, code: "intent_missing", error: "That intent is unknown. Preview the trade again. Nothing was placed." };
  if (row.used) return { ok: false, code: "intent_reused", error: "That intent was already used. Preview the trade again. Nothing was placed." };
  if (row.expiresAt <= now) return { ok: false, code: "intent_expired", error: "That intent expired. Preview the trade again. Nothing was placed." };
  if (row.hash !== paramsHash(input)) return { ok: false, code: "intent_mismatch", error: "The order does not match the preview. Nothing was placed." };
  row.used = true;
  writeIntents(env, rows.filter((item) => item.expiresAt > now - INTENT_TTL_MS));
  return { ok: true };
}

function recentDuplicate(env: Record<string, string | undefined>, ticker: string, side: string, now: number): boolean {
  const file = recentFile(env);
  if (!existsSync(file)) return false;
  const lines = readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
  return lines.some((line) => {
    try {
      const row = JSON.parse(line) as { ticker?: string; side?: string; at?: number };
      return row.ticker === ticker && row.side === side && typeof row.at === "number" && now - row.at < RECENT_MS;
    } catch {
      return false;
    }
  });
}

function rememberRecent(env: Record<string, string | undefined>, ticker: string, side: string, now: number): void {
  const file = recentFile(env);
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify({ ticker, side, at: now })}\n`);
}

function kalshiMessage(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as { message?: unknown; error?: unknown; code?: unknown };
  return [record.code, record.message || record.error].filter(Boolean).join(": ");
}

export async function previewOrder(input: { ticker: string; side: "YES" | "NO"; count: number; price: number }, deps: OrderDeps): Promise<Record<string, unknown>> {
  const market = await (deps.fetchMarket ?? fetchMarket)(input.ticker);
  if (!market) return { ok: false, error: "Market not found. Nothing was placed." };
  const book = await (deps.fetchBook ?? fetchOrderbook)(input.ticker);
  const quoted = liveAsk(market, book, input.side);
  const fee = takerFeeDollars(quoted.price || input.price, input.count);
  let cash: Array<{ index: number; dollars: number | null; label: string }> | null = null;
  let cashError = "";
  if (keysConfigured(deps.env)) {
    try {
      cash = await (deps.readCash ?? (() => readShardCash(deps.env)))();
    } catch (error) {
      cashError = error instanceof Error ? error.message : "balance unread";
    }
  }
  const shard = market.exchange_index;
  const row = cash?.find((item) => item.index === shard);
  const intent = issueIntent(deps.env, {
    ticker: input.ticker,
    side: input.side,
    count: input.count,
    price: input.price,
  }, deps.now?.() ?? Date.now());
  return {
    ok: true,
    placed: false,
    intent_id: intent.id,
    params_hash: intent.hash,
    intent_expires_at: new Date(intent.expiresAt).toISOString(),
    ticker: input.ticker,
    side: input.side,
    count: input.count,
    acknowledgedPrice: quoted.price || input.price,
    fee_dollars: fee,
    cost_dollars: input.count * (quoted.price || input.price) + fee,
    depth: quoted.size,
    exchange_index: shard,
    shard_label: row?.label || (shard == null ? "unknown" : shardLabel(shard)),
    shard_cash: deps.includeCash ? (row?.dollars ?? null) : null,
    cash_error: deps.includeCash ? cashError : "",
    needs_keys: !keysConfigured(deps.env),
    needs_password: !passwordConfigured(deps.env.MONEY_DESK_APPROVAL_PASSWORD),
    transfer: "This preview does not move cash. A shard transfer is sent only by requestIntraExchangeTransfer after KALSHI_TRANSFER_APPROVED=yes.",
  };
}
