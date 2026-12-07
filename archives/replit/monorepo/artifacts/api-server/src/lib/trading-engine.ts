import { randomBytes } from "node:crypto";
import { krakenFuturesAdapter, paperExecutionAdapter } from "./adapters";
import { initializeTradingDatabase, tradingDb, tradingId, tradingNow } from "./trading-db";

type SqlValue = string | number | bigint | Buffer | null;
type OrderSide = "long" | "short";
type TriggerMode = "price" | "webhook";

export type TradeTargetInput = {
  triggerMode: TriggerMode;
  triggerPrice?: number;
  quantityPercent: number;
};

export type CreateOrderInput = {
  market: string;
  side: OrderSide;
  orderType: "market" | "limit" | "stop" | "trailing";
  size: number;
  leverage: number;
  limitPrice?: number;
  triggerPrice?: number;
  trailingPercent?: number;
  triggerMode: TriggerMode;
  takeProfitTargets: TradeTargetInput[];
  stopLossMode: "disabled" | TriggerMode;
  stopLossPrice?: number;
};

export type CreateBotInput = {
  market: string;
  type: "dca" | "grid";
  side: OrderSide;
  size: number;
  leverage: number;
  entryMode: "webhook" | "price";
  entryPrice?: number;
  averagingCount: number;
  stepPercent: number;
  sizeMultiplier: number;
  repeatOnClose: boolean;
  takeProfitMode: TriggerMode;
  stopLossMode: "disabled" | TriggerMode;
  stopLossPrice?: number;
  takeProfitTargets: TradeTargetInput[];
  gridLower?: number;
  gridUpper?: number;
  gridLevels?: number;
};

export type MarketRow = {
  symbol: string;
  base: string;
  name: string;
  maxLeverage: number;
  markPrice: number;
  indexPrice: number;
  fundingRate: number;
  dayChangePct: number;
  volume24h: number;
  bestBid: number | null;
  bestAsk: number | null;
  bidSize: number | null;
  askSize: number | null;
  source: "kraken";
  updatedAt: string;
  history: number[];
};

export type MarketFreshness = "live" | "stale" | "unavailable";
export type MarketRefreshResult = {
  markets: MarketRow[];
  freshness: MarketFreshness;
  error?: string;
};

export type Owner = { ownerType: "order" | "bot"; ownerId: string };

const queryAll = <T>(sql: string, ...values: SqlValue[]) =>
  tradingDb.prepare(sql).all(...values) as T[];
const queryOne = <T>(sql: string, ...values: SqlValue[]) =>
  tradingDb.prepare(sql).get(...values) as T | undefined;
const run = (sql: string, ...values: SqlValue[]) => tradingDb.prepare(sql).run(...values);
const json = (value: unknown) => JSON.stringify(value ?? {});
export function writeTradingEvent(eventType: string, ownerType: string | null, ownerId: string | null, message: string, data: unknown = {}) {
  run(
    "INSERT INTO trading_event_log (id, event_type, owner_type, owner_id, message, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    tradingId("event"), eventType, ownerType, ownerId, message, json(data), tradingNow(),
  );
}

export function createWebhook(owner: Owner, action: string, targetId: string | null = null) {
  const id = tradingId("hook");
  const token = randomBytes(24).toString("base64url");
  run(
    "INSERT INTO trading_webhook_endpoints (id, token, owner_type, owner_id, action, target_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)",
    id, token, owner.ownerType, owner.ownerId, action, targetId, tradingNow(),
  );
  return { id, ownerType: owner.ownerType, ownerId: owner.ownerId, action, url: `/api/trading/webhooks/${token}`, active: true };
}

function requireMarket(symbol: string) {
  const market = queryOne<{ symbol: string }>(
    "SELECT symbol FROM trading_markets WHERE symbol = ? AND source = 'kraken'",
    symbol,
  );
  if (!market) throw new Error("No live Kraken Futures quote is available for this market");
}

export function getMarketPrice(symbol: string) {
  const market = queryOne<{ markPrice: number; source: string; updatedAt: string }>(
    "SELECT mark_price AS markPrice, source, updated_at AS updatedAt FROM trading_markets WHERE symbol = ?",
    symbol,
  );
  if (!market || market.source !== "kraken") throw new Error("No verified Kraken Futures quote is available");
  if (Date.now() - Date.parse(market.updatedAt) > 45_000) throw new Error("Kraken Futures market quote is stale; paper action was not executed");
  return market.markPrice;
}

function insertExecution(input: {
  accountId: string; orderId?: string | null; botId?: string | null; positionId?: string | null;
  market: string; action: string; side: OrderSide; size: number; price: number; pnl?: number;
}) {
  run(
    `INSERT INTO trading_executions
      (id, account_id, order_id, bot_id, position_id, market, action, side, size, price, pnl, mode, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paper', ?)`,
    tradingId("exec"), input.accountId, input.orderId ?? null, input.botId ?? null, input.positionId ?? null,
    input.market, input.action, input.side, input.size, input.price, input.pnl ?? 0, tradingNow(),
  );
}

function positionPnl(side: OrderSide, entry: number, mark: number, size: number) {
  return (side === "long" ? mark - entry : entry - mark) * size;
}

function createPosition(input: {
  accountId: string; market: string; side: OrderSide; size: number; leverage: number;
  price: number; sourceType: string; sourceId: string; orderId?: string; botId?: string;
}) {
  const positionId = tradingId("pos");
  const timestamp = tradingNow();
  const fill = paperExecutionAdapter.executeMarketOrder({
    market: input.market,
    side: input.side,
    size: input.size,
    leverage: input.leverage,
    markPrice: input.price,
  });
  run(
    `INSERT INTO trading_positions
      (id, account_id, market, side, size, original_size, avg_entry_price, mark_price, leverage, unrealized_pnl, realized_pnl, status, source_type, source_id, opened_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'open', ?, ?, ?)`,
    positionId, input.accountId, input.market, input.side, input.size, input.size, fill.price, fill.price,
    input.leverage, input.sourceType, input.sourceId, timestamp,
  );
  insertExecution({
    accountId: input.accountId, orderId: input.orderId, botId: input.botId, positionId,
    market: input.market, action: "open", side: input.side, size: input.size, price: fill.price,
  });
  return positionId;
}

function activateBotLegs(bot: { id: string; market: string; side: OrderSide; size: number; stepPercent: number; sizeMultiplier: number }, entryPrice: number) {
  const legs = queryAll<{ id: string; sequence: number; kind: string }>(
    "SELECT id, sequence, kind FROM trading_bot_legs WHERE bot_id = ? AND kind = 'averaging'",
    bot.id,
  );
  for (const leg of legs) {
    const distance = (bot.stepPercent / 100) * leg.sequence;
    const price = bot.side === "long" ? entryPrice * (1 - distance) : entryPrice * (1 + distance);
    const size = bot.size * Math.pow(bot.sizeMultiplier, leg.sequence);
    run("UPDATE trading_bot_legs SET trigger_price = ?, size = ?, status = 'waiting' WHERE id = ?", price, size, leg.id);
  }
}

function executeOrder(order: {
  id: string; accountId: string; market: string; side: OrderSide; size: number; leverage: number;
  status: string; orderType: string;
}, price: number) {
  if (!["pending", "open"].includes(order.status)) return false;
  const positionId = createPosition({
    accountId: order.accountId, market: order.market, side: order.side, size: order.size,
    leverage: order.leverage, price, sourceType: "order", sourceId: order.id, orderId: order.id,
  });
  run("UPDATE trading_orders SET status = 'filled', position_id = ?, updated_at = ? WHERE id = ?", positionId, tradingNow(), order.id);
  writeTradingEvent("order.filled", "order", order.id, `${order.market} ${order.side} order filled in paper mode`, { price, size: order.size });
  return true;
}

function isPriceTrigger(side: OrderSide, type: string, mark: number, trigger: number) {
  if (type === "take-profit") return side === "long" ? mark >= trigger : mark <= trigger;
  if (type === "stop-loss") return side === "long" ? mark <= trigger : mark >= trigger;
  return false;
}

function fillTarget(ownerType: "bot" | "order", ownerId: string, targetId: string, price: number) {
  const targetTable = ownerType === "bot" ? "trading_bot_targets" : "trading_order_targets";
  const ownerColumn = ownerType === "bot" ? "bot_id" : "order_id";
  const owner = queryOne<{ positionId: string | null; botId: string | null; orderId: string | null; accountId: string; market: string }>(
    ownerType === "bot"
      ? `SELECT open_position_id AS positionId, id AS botId, NULL AS orderId, account_id AS accountId, market FROM trading_bots WHERE id = ?`
      : `SELECT position_id AS positionId, NULL AS botId, id AS orderId, account_id AS accountId, market FROM trading_orders WHERE id = ?`,
    ownerId,
  );
  const target = queryOne<{ kind: string; quantityPercent: number; status: string }>(
    `SELECT kind, quantity_percent AS quantityPercent, status FROM ${targetTable} WHERE id = ? AND ${ownerColumn} = ?`,
    targetId, ownerId,
  );
  if (!owner?.positionId || !target || target.status !== "waiting") return { accepted: false, message: "No open position or pending target" };
  const position = queryOne<{ id: string; accountId: string; market: string; side: OrderSide; size: number; avgEntryPrice: number; originalSize: number; status: string; sourceType: string; sourceId: string | null; realizedPnl: number }>(
    `SELECT id, account_id AS accountId, market, side, size, avg_entry_price AS avgEntryPrice,
      original_size AS originalSize, status, source_type AS sourceType, source_id AS sourceId, realized_pnl AS realizedPnl
      FROM trading_positions WHERE id = ?`,
    owner.positionId,
  );
  if (!position || position.status !== "open") return { accepted: false, message: "Position is already closed" };
  const quantity = target.kind === "stop-loss"
    ? position.size
    : Math.min(position.size, position.originalSize * Math.max(0, Math.min(100, target.quantityPercent)) / 100);
  const pnl = positionPnl(position.side, position.avgEntryPrice, price, quantity);
  const remaining = Math.max(0, position.size - quantity);
  run(
    `UPDATE trading_positions SET size = ?, realized_pnl = realized_pnl + ?, mark_price = ?,
      unrealized_pnl = ?, status = ?, closed_at = ? WHERE id = ?`,
    remaining,
    pnl,
    price,
    remaining > 0 ? positionPnl(position.side, position.avgEntryPrice, price, remaining) : 0,
    remaining > 0 ? "open" : "closed",
    remaining > 0 ? null : tradingNow(),
    position.id,
  );
  run(`UPDATE ${targetTable} SET status = 'filled' WHERE id = ?`, targetId);
  insertExecution({
    accountId: position.accountId,
    orderId: owner.orderId,
    botId: owner.botId,
    positionId: position.id,
    market: position.market,
    action: target.kind,
    side: position.side === "long" ? "short" : "long",
    size: quantity,
    price,
    pnl,
  });
  writeTradingEvent(`${target.kind}.triggered`, ownerType, ownerId, `${target.kind} executed in paper mode`, { quantity, price, pnl });
  if (remaining <= 1e-10) {
    if (ownerType === "bot" && owner.botId) finishBotCycle(owner.botId);
    return { accepted: true, message: `${target.kind} closed the position`, quantity, pnl, closed: true };
  }
  return { accepted: true, message: `${target.kind} reduced the position`, quantity, pnl, closed: false };
}

function closePosition(positionId: string, price: number, reason: string) {
  const position = queryOne<{ id: string; accountId: string; market: string; side: OrderSide; size: number; avgEntryPrice: number; status: string; sourceType: string; sourceId: string | null; realizedPnl: number }>(
    `SELECT id, account_id AS accountId, market, side, size, avg_entry_price AS avgEntryPrice,
      status, source_type AS sourceType, source_id AS sourceId, realized_pnl AS realizedPnl
      FROM trading_positions WHERE id = ?`,
    positionId,
  );
  if (!position || position.status !== "open") return { accepted: false, message: "No open position" };
  const pnl = positionPnl(position.side, position.avgEntryPrice, price, position.size);
  run(
    `UPDATE trading_positions SET size = 0, mark_price = ?, realized_pnl = realized_pnl + ?,
      unrealized_pnl = 0, status = 'closed', closed_at = ? WHERE id = ?`,
    price, pnl, tradingNow(), position.id,
  );
  insertExecution({
    accountId: position.accountId,
    botId: position.sourceType === "bot" || position.sourceType === "grid" ? position.sourceId : null,
    orderId: position.sourceType === "order" ? position.sourceId : null,
    positionId: position.id,
    market: position.market,
    action: reason,
    side: position.side === "long" ? "short" : "long",
    size: position.size,
    price,
    pnl,
  });
  writeTradingEvent(`position.${reason}`, position.sourceType, position.sourceId, `${position.market} position closed in paper mode`, { size: position.size, price, pnl });
  if (position.sourceType === "bot" && position.sourceId) finishBotCycle(position.sourceId);
  return { accepted: true, message: "Position closed in paper mode", pnl, closed: true };
}

function finishBotCycle(botId: string) {
  const bot = queryOne<{ repeatOnClose: number; status: string }>(
    "SELECT repeat_on_close AS repeatOnClose, status FROM trading_bots WHERE id = ?",
    botId,
  );
  if (!bot || !["in_position", "active"].includes(bot.status)) return;
  const nextStatus = bot.repeatOnClose ? "waiting_entry" : "completed";
  run("UPDATE trading_bots SET status = ?, open_position_id = NULL, updated_at = ? WHERE id = ?", nextStatus, tradingNow(), botId);
  run("UPDATE trading_bot_legs SET status = 'waiting' WHERE bot_id = ? AND kind = 'averaging'", botId);
  if (bot.repeatOnClose) {
    run("UPDATE trading_bot_legs SET trigger_price = NULL WHERE bot_id = ? AND kind = 'averaging'", botId);
    run("UPDATE trading_bot_targets SET status = 'waiting' WHERE bot_id = ?", botId);
  }
  writeTradingEvent("bot.cycle_finished", "bot", botId, bot.repeatOnClose ? "Bot reset and is waiting for another entry signal" : "Bot completed after its position closed", { status: nextStatus });
}

export function executeWebhookAction(owner: Owner, action: string, targetId: string | null) {
  const timestamp = tradingNow();
  if (action === "cancel") {
    if (owner.ownerType === "order") {
      const order = queryOne<{ status: string }>("SELECT status FROM trading_orders WHERE id = ?", owner.ownerId);
      if (!order || ["filled", "cancelled"].includes(order.status)) return { accepted: false, message: "Order is no longer cancellable" };
      run("UPDATE trading_orders SET status = 'cancelled', updated_at = ? WHERE id = ?", timestamp, owner.ownerId);
    } else {
      const bot = queryOne<{ status: string }>("SELECT status FROM trading_bots WHERE id = ?", owner.ownerId);
      if (!bot || ["completed", "cancelled"].includes(bot.status)) return { accepted: false, message: "Bot is no longer active" };
      run("UPDATE trading_bots SET status = 'cancelled', updated_at = ? WHERE id = ?", timestamp, owner.ownerId);
      run("UPDATE trading_bot_legs SET status = 'cancelled' WHERE bot_id = ? AND status = 'waiting'", owner.ownerId);
    }
    run("UPDATE trading_webhook_endpoints SET active = 0 WHERE owner_type = ? AND owner_id = ?", owner.ownerType, owner.ownerId);
    writeTradingEvent(`${owner.ownerType}.cancelled`, owner.ownerType, owner.ownerId, `${owner.ownerType === "bot" ? "Bot" : "Order"} cancelled`, {});
    return { accepted: true, message: `${owner.ownerType === "bot" ? "Bot" : "Order"} cancelled` };
  }

  if (owner.ownerType === "order") {
    const order = queryOne<{
      id: string; accountId: string; market: string; side: OrderSide; size: number; leverage: number;
      status: string; orderType: string; triggerMode: string; positionId: string | null;
    }>(
      `SELECT id, account_id AS accountId, market, side, size, leverage, status, order_type AS orderType,
        trigger_mode AS triggerMode, position_id AS positionId FROM trading_orders WHERE id = ?`,
      owner.ownerId,
    );
    if (!order) return { accepted: false, message: "Order not found" };
    const price = getMarketPrice(order.market);
    if (action === "limit_order_trigger" || action === "trailing_activation") {
      if (!["awaiting_trigger", "pending"].includes(order.status)) return { accepted: false, message: "Order trigger is no longer waiting" };
      if (order.orderType === "trailing") {
        run("UPDATE trading_orders SET status = 'trailing_active', trigger_price = ?, updated_at = ? WHERE id = ?", price, timestamp, order.id);
        writeTradingEvent("order.trailing_activated", "order", order.id, "Trailing order activated by webhook in paper mode", { price });
        return { accepted: true, message: "Trailing order activated at current paper mark", price };
      }
      if (order.orderType === "stop" && order.triggerMode === "webhook") {
        const filled = executeOrder({ ...order, status: "pending" }, price);
        return { accepted: filled, message: filled ? "Webhook-triggered stop filled in paper mode" : "Order trigger was already handled", price };
      }
      run("UPDATE trading_orders SET status = 'open', updated_at = ? WHERE id = ?", timestamp, order.id);
      const updated = { ...order, status: "open" };
      const filled = tryFillOrder(updated, price);
      writeTradingEvent("order.triggered", "order", order.id, "Order trigger received in paper mode", { price, filled });
      return { accepted: true, message: filled ? "Order filled in paper mode" : "Order activated and waiting for price", filled };
    }
    if (action === "take_profit") {
      const target = findNextTarget("order", owner.ownerId, "take-profit", "webhook");
      return target ? fillTarget("order", owner.ownerId, target.id, price) : { accepted: false, message: "No pending take-profit targets" };
    }
    if (action === "stop_loss") {
      const target = findNextTarget("order", owner.ownerId, "stop-loss", "webhook");
      return target ? fillTarget("order", owner.ownerId, target.id, price) : { accepted: false, message: "No pending stop-loss target" };
    }
    return { accepted: false, message: "Unsupported order action" };
  }

  const bot = queryOne<{
    id: string; accountId: string; market: string; side: OrderSide; botType: string; status: string;
    entryMode: string; entryPrice: number | null; size: number; leverage: number; stepPercent: number;
    sizeMultiplier: number; openPositionId: string | null; stopLossMode: string; stopLossPrice: number | null;
  }>(
    `SELECT id, account_id AS accountId, market, side, bot_type AS botType, status, entry_mode AS entryMode,
      entry_price AS entryPrice, size, leverage, step_percent AS stepPercent, size_multiplier AS sizeMultiplier,
      open_position_id AS openPositionId, stop_loss_mode AS stopLossMode, stop_loss_price AS stopLossPrice
      FROM trading_bots WHERE id = ?`,
    owner.ownerId,
  );
  if (!bot) return { accepted: false, message: "Bot not found" };
  const price = getMarketPrice(bot.market);
  if (action === "dca_entry") {
    if (bot.status === "in_position" || bot.openPositionId) {
      writeTradingEvent("bot.entry_ignored", "bot", bot.id, "Entry webhook ignored while a bot position is open", {});
      return { accepted: false, ignored: true, message: "Entry ignored because the bot already has an open position" };
    }
    if (!["waiting_entry", "active"].includes(bot.status)) return { accepted: false, message: "Bot is not waiting for entry" };
    const positionId = createPosition({
      accountId: bot.accountId, market: bot.market, side: bot.side, size: bot.size,
      leverage: bot.leverage, price, sourceType: "bot", sourceId: bot.id, botId: bot.id,
    });
    run("UPDATE trading_bots SET status = 'in_position', open_position_id = ?, updated_at = ? WHERE id = ?", positionId, timestamp, bot.id);
    activateBotLegs(bot, price);
    writeTradingEvent("bot.entry_filled", "bot", bot.id, "DCA entry executed by webhook in paper mode", { positionId, price, size: bot.size });
    return { accepted: true, message: "DCA position opened in paper mode", positionId, price };
  }
  if (action === "dca_close_position") {
    if (!bot.openPositionId) return { accepted: false, message: "No open bot position to close" };
    return closePosition(bot.openPositionId, price, "webhook_close");
  }
  if (action === "take_profit") {
    const target = findNextTarget("bot", bot.id, "take-profit", "webhook");
    return target ? fillTarget("bot", bot.id, target.id, price) : { accepted: false, message: "No pending take-profit targets" };
  }
  if (action === "stop_loss") {
    const target = findNextTarget("bot", bot.id, "stop-loss", "webhook");
    return target ? fillTarget("bot", bot.id, target.id, price) : { accepted: false, message: "No pending stop-loss target" };
  }
  return { accepted: false, message: "Unsupported bot action" };
}

function findNextTarget(ownerType: "bot" | "order", ownerId: string, kind: string, triggerMode: string) {
  const table = ownerType === "bot" ? "trading_bot_targets" : "trading_order_targets";
  const column = ownerType === "bot" ? "bot_id" : "order_id";
  return queryOne<{ id: string }>(
    `SELECT id FROM ${table} WHERE ${column} = ? AND kind = ? AND trigger_mode = ?
      AND status = 'waiting' ORDER BY sequence ASC LIMIT 1`,
    ownerId, kind, triggerMode,
  );
}

function tryFillOrder(order: {
  id: string; accountId: string; market: string; side: OrderSide; size: number; leverage: number;
  status: string; orderType: string; limitPrice?: number | null; triggerPrice?: number | null; trailingPercent?: number | null;
}, price: number) {
  if (order.orderType === "market") return executeOrder(order, price);
  if (order.orderType === "limit" && order.limitPrice != null) {
    if (order.side === "long" ? price <= order.limitPrice : price >= order.limitPrice) return executeOrder(order, price);
  }
  if (order.orderType === "stop" && order.triggerPrice != null) {
    if (order.side === "long" ? price >= order.triggerPrice : price <= order.triggerPrice) return executeOrder(order, price);
  }
  if (order.orderType === "trailing" && order.status === "open" && order.triggerPrice != null) {
    const activated = order.side === "long" ? price >= order.triggerPrice : price <= order.triggerPrice;
    if (activated) {
      run("UPDATE trading_orders SET status = 'trailing_active', trigger_price = ?, updated_at = ? WHERE id = ?", price, tradingNow(), order.id);
      writeTradingEvent("order.trailing_activated", "order", order.id, "Trailing order activated by paper price condition", { price });
    }
    return false;
  }
  if (order.orderType === "trailing" && order.status === "trailing_active" && order.triggerPrice != null && order.trailingPercent) {
    const improved = order.side === "long" ? price > order.triggerPrice : price < order.triggerPrice;
    if (improved) {
      run("UPDATE trading_orders SET trigger_price = ?, updated_at = ? WHERE id = ?", price, tradingNow(), order.id);
      return false;
    }
    const trigger = order.side === "long"
      ? order.triggerPrice * (1 - order.trailingPercent / 100)
      : order.triggerPrice * (1 + order.trailingPercent / 100);
    if (order.side === "long" ? price <= trigger : price >= trigger) return executeOrder(order, price);
  }
  return false;
}

export function createOrder(input: CreateOrderInput) {
  initializeTradingDatabase();
  requireMarket(input.market);
  const currentPrice = getMarketPrice(input.market);
  const timestamp = tradingNow();
  const id = tradingId("ord");
  const status = input.orderType === "market" ? "pending" : input.triggerMode === "webhook" ? "awaiting_trigger" : "open";
  run(
    `INSERT INTO trading_orders
      (id, account_id, market, side, order_type, status, size, leverage, limit_price, trigger_price,
       trailing_percent, trigger_mode, stop_loss_mode, stop_loss_price, created_at, updated_at)
      VALUES (?, 'paper-default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, input.market, input.side, input.orderType, status, input.size, input.leverage,
    input.limitPrice ?? null, input.triggerPrice ?? null, input.trailingPercent ?? null, input.triggerMode,
    input.stopLossMode, input.stopLossPrice ?? null, timestamp, timestamp,
  );
  const createdTargets = input.takeProfitTargets.map((target, index) => {
    const targetId = tradingId("target");
    run(
      `INSERT INTO trading_order_targets
        (id, order_id, sequence, kind, trigger_mode, trigger_price, quantity_percent, status)
        VALUES (?, ?, ?, 'take-profit', ?, ?, ?, 'waiting')`,
      targetId, id, index + 1, target.triggerMode, target.triggerPrice ?? null, target.quantityPercent,
    );
    return targetId;
  });
  if (input.stopLossMode !== "disabled") {
    const stopId = tradingId("target");
    run(
      `INSERT INTO trading_order_targets
        (id, order_id, sequence, kind, trigger_mode, trigger_price, quantity_percent, status)
        VALUES (?, ?, 1, 'stop-loss', ?, ?, 100, 'waiting')`,
      stopId, id, input.stopLossMode, input.stopLossPrice ?? null,
    );
  }
  const owner: Owner = { ownerType: "order", ownerId: id };
  const webhooks = [];
  if (input.orderType !== "market") {
    const triggerAction = input.orderType === "trailing" ? "trailing_activation" : "limit_order_trigger";
    if (input.triggerMode === "webhook") webhooks.push(createWebhook(owner, triggerAction));
  }
  if (createdTargets.some((targetId) => {
    const row = queryOne<{ triggerMode: string }>("SELECT trigger_mode AS triggerMode FROM trading_order_targets WHERE id = ?", targetId);
    return row?.triggerMode === "webhook";
  })) webhooks.push(createWebhook(owner, "take_profit"));
  if (input.stopLossMode === "webhook") webhooks.push(createWebhook(owner, "stop_loss"));
  webhooks.push(createWebhook(owner, "cancel"));
  if (input.orderType === "market") executeOrder({ id, accountId: "paper-default", market: input.market, side: input.side, size: input.size, leverage: input.leverage, status: "pending", orderType: "market" }, currentPrice);
  else if (input.triggerMode === "price") {
    const order = queryOne<{ id: string; accountId: string; market: string; side: OrderSide; size: number; leverage: number; status: string; orderType: string; limitPrice: number | null; triggerPrice: number | null; trailingPercent: number | null }>(
      `SELECT id, account_id AS accountId, market, side, size, leverage, status, order_type AS orderType,
        limit_price AS limitPrice, trigger_price AS triggerPrice, trailing_percent AS trailingPercent FROM trading_orders WHERE id = ?`,
      id,
    );
    if (order) tryFillOrder(order, currentPrice);
  }
  writeTradingEvent("order.created", "order", id, `${input.orderType} ${input.side} order created in paper mode`, { market: input.market, size: input.size });
  return { order: queryOne("SELECT id, market, side, order_type AS orderType, status, size, leverage, limit_price AS limitPrice, trigger_price AS triggerPrice, trigger_mode AS triggerMode, created_at AS createdAt FROM trading_orders WHERE id = ?", id), webhooks };
}

export function createBot(input: CreateBotInput) {
  initializeTradingDatabase();
  requireMarket(input.market);
  getMarketPrice(input.market);
  if (input.type === "grid" && (!(input.gridLower && input.gridUpper) || input.gridLower >= input.gridUpper)) {
    throw new Error("Grid range must have a lower and upper price");
  }
  const timestamp = tradingNow();
  const id = tradingId("bot");
  run(
    `INSERT INTO trading_bots
      (id, account_id, market, bot_type, side, status, entry_mode, entry_price, size, leverage,
       averaging_count, step_percent, size_multiplier, repeat_on_close, take_profit_mode,
       stop_loss_mode, stop_loss_price, grid_lower, grid_upper, grid_levels, created_at, updated_at)
      VALUES (?, 'paper-default', ?, ?, ?, 'waiting_entry', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, input.market, input.type, input.side, input.entryMode, input.entryPrice ?? null, input.size, input.leverage,
    input.type === "dca" ? input.averagingCount : 0, input.stepPercent, input.sizeMultiplier,
    input.repeatOnClose ? 1 : 0, input.takeProfitMode, input.stopLossMode, input.stopLossPrice ?? null,
    input.gridLower ?? null, input.gridUpper ?? null, input.gridLevels ?? null, timestamp, timestamp,
  );
  const webhooks = [];
  const owner: Owner = { ownerType: "bot", ownerId: id };
  if (input.type === "dca" && input.entryMode === "webhook") webhooks.push(createWebhook(owner, "dca_entry"));
  webhooks.push(createWebhook(owner, "dca_close_position"));
  webhooks.push(createWebhook(owner, "cancel"));

  if (input.type === "dca") {
    for (let sequence = 1; sequence <= input.averagingCount; sequence++) {
      run(
        "INSERT INTO trading_bot_legs (id, bot_id, sequence, kind, trigger_price, size, status) VALUES (?, ?, ?, 'averaging', NULL, ?, 'waiting')",
        tradingId("leg"), id, sequence, input.size * Math.pow(input.sizeMultiplier, sequence),
      );
    }
  } else {
    const levels = Math.max(2, Math.min(40, Math.floor(input.gridLevels ?? 8)));
    for (let sequence = 0; sequence < levels; sequence++) {
      const price = input.gridLower! + ((input.gridUpper! - input.gridLower!) * sequence) / (levels - 1);
      run(
        "INSERT INTO trading_bot_legs (id, bot_id, sequence, kind, trigger_price, size, status) VALUES (?, ?, ?, 'grid', ?, ?, 'waiting')",
        tradingId("leg"), id, sequence + 1, price, input.size,
      );
    }
  }
  input.takeProfitTargets.forEach((target, index) => {
    const targetId = tradingId("target");
    run(
      `INSERT INTO trading_bot_targets
        (id, bot_id, sequence, kind, trigger_mode, trigger_price, quantity_percent, status)
        VALUES (?, ?, ?, 'take-profit', ?, ?, ?, 'waiting')`,
      targetId, id, index + 1, target.triggerMode, target.triggerPrice ?? null, target.quantityPercent,
    );
  });
  if (input.stopLossMode !== "disabled") {
    run(
      `INSERT INTO trading_bot_targets
        (id, bot_id, sequence, kind, trigger_mode, trigger_price, quantity_percent, status)
        VALUES (?, ?, 1, 'stop-loss', ?, ?, 100, 'waiting')`,
      tradingId("target"), id, input.stopLossMode, input.stopLossPrice ?? null,
    );
  }
  if (input.takeProfitTargets.some((target) => target.triggerMode === "webhook")) webhooks.push(createWebhook(owner, "take_profit"));
  if (input.stopLossMode === "webhook") webhooks.push(createWebhook(owner, "stop_loss"));
  writeTradingEvent("bot.created", "bot", id, `${input.type.toUpperCase()} bot configured in paper mode`, { market: input.market, side: input.side });
  return {
    bot: queryOne("SELECT id, market, bot_type AS type, side, status, entry_mode AS entryMode, size, leverage, averaging_count AS averagingCount, repeat_on_close AS repeatOnClose, created_at AS createdAt FROM trading_bots WHERE id = ?", id),
    webhooks,
  };
}

export async function refreshMarkets(): Promise<MarketRefreshResult> {
  initializeTradingDatabase();
  const previousPrices = new Map(
    queryAll<{ symbol: string; markPrice: number }>(
      "SELECT symbol, mark_price AS markPrice FROM trading_markets WHERE source = 'kraken'",
    ).map((market) => [market.symbol, market.markPrice]),
  );
  let freshness: MarketFreshness = "unavailable";
  let error: string | undefined;
  try {
    const markets = await krakenFuturesAdapter.fetchMarkets();
    if (!markets.length) throw new Error("Kraken Futures returned no live perpetual markets");
    const timestamp = tradingNow();
    for (const market of markets) {
      run(
        `INSERT INTO trading_markets
          (symbol, name, max_leverage, mark_price, index_price, funding_rate, day_change_pct, volume_24h,
            best_bid, best_ask, bid_size, ask_size, source, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'kraken', ?)
          ON CONFLICT(symbol) DO UPDATE SET name = excluded.name, max_leverage = excluded.max_leverage,
            mark_price = excluded.mark_price, index_price = excluded.index_price, funding_rate = excluded.funding_rate,
            day_change_pct = excluded.day_change_pct, volume_24h = excluded.volume_24h,
            best_bid = excluded.best_bid, best_ask = excluded.best_ask,
            bid_size = excluded.bid_size, ask_size = excluded.ask_size,
            source = 'kraken', updated_at = excluded.updated_at`,
        market.symbol, market.name, market.maxLeverage, market.markPrice, market.indexPrice,
        market.fundingRate, market.dayChangePct, market.volume24h,
        market.bestBid, market.bestAsk, market.bidSize, market.askSize, timestamp,
      );
      run(
        "INSERT INTO trading_market_ticks (id, market, price, source, created_at) VALUES (?, ?, ?, 'kraken', ?)",
        tradingId("tick"), market.symbol, market.markPrice, timestamp,
      );
    }
    freshness = "live";
    processPriceRules(previousPrices);
    tradingDb.exec(`
      DELETE FROM trading_market_ticks
      WHERE id IN (
        SELECT id FROM (
          SELECT id, ROW_NUMBER() OVER (PARTITION BY market ORDER BY created_at DESC, id DESC) AS row_number
          FROM trading_market_ticks WHERE source = 'kraken'
        ) WHERE row_number > 120
      )
    `);
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Kraken Futures live market data is unavailable";
  }

  const markets = queryAll<{
    symbol: string; name: string; maxLeverage: number; markPrice: number; indexPrice: number; fundingRate: number;
    dayChangePct: number; volume24h: number; bestBid: number | null; bestAsk: number | null;
    bidSize: number | null; askSize: number | null; updatedAt: string;
  }>(
    `SELECT symbol, name, max_leverage AS maxLeverage, mark_price AS markPrice, index_price AS indexPrice,
      funding_rate AS fundingRate, day_change_pct AS dayChangePct, volume_24h AS volume24h,
      best_bid AS bestBid, best_ask AS bestAsk, bid_size AS bidSize, ask_size AS askSize,
      updated_at AS updatedAt FROM trading_markets WHERE source = 'kraken'
      ORDER BY volume_24h DESC, symbol LIMIT 500`,
  );
  if (freshness === "unavailable" && markets.length) freshness = "stale";
  return {
    markets: markets.map((market) => ({
      ...market,
      base: market.symbol,
      source: "kraken",
      history: queryAll<{ price: number }>(
        "SELECT price FROM trading_market_ticks WHERE market = ? AND source = 'kraken' ORDER BY created_at DESC, id DESC LIMIT 60",
        market.symbol,
      ).reverse().map((tick) => tick.price),
    })),
    freshness,
    ...(error ? { error } : {}),
  };
}

function processPriceRules(previousPrices?: Map<string, number>) {
  const marketRows = queryAll<{ symbol: string; markPrice: number }>(
    "SELECT symbol, mark_price AS markPrice FROM trading_markets WHERE source = 'kraken'",
  );
  for (const market of marketRows) {
    const orders = queryAll<{
      id: string; accountId: string; market: string; side: OrderSide; size: number; leverage: number; status: string;
      orderType: string; limitPrice: number | null; triggerPrice: number | null; trailingPercent: number | null;
    }>(
      `SELECT id, account_id AS accountId, market, side, size, leverage, status, order_type AS orderType,
        limit_price AS limitPrice, trigger_price AS triggerPrice, trailing_percent AS trailingPercent
        FROM trading_orders WHERE market = ? AND status IN ('open', 'trailing_active')
          AND (trigger_mode = 'price' OR status = 'trailing_active' OR order_type = 'limit')`,
      market.symbol,
    );
    for (const order of orders) tryFillOrder(order, market.markPrice);

    const bots = queryAll<{
      id: string; accountId: string; market: string; side: OrderSide; botType: string; status: string;
      entryMode: string; entryPrice: number | null; size: number; leverage: number; stepPercent: number;
      sizeMultiplier: number; openPositionId: string | null; stopLossMode: string; stopLossPrice: number | null;
      gridLower: number | null; gridUpper: number | null; gridLevels: number | null;
    }>(
      `SELECT id, account_id AS accountId, market, side, bot_type AS botType, status, entry_mode AS entryMode,
        entry_price AS entryPrice, size, leverage, step_percent AS stepPercent, size_multiplier AS sizeMultiplier,
        open_position_id AS openPositionId, stop_loss_mode AS stopLossMode, stop_loss_price AS stopLossPrice,
        grid_lower AS gridLower, grid_upper AS gridUpper, grid_levels AS gridLevels
        FROM trading_bots WHERE market = ?`,
      market.symbol,
    );
    for (const bot of bots) {
      if (bot.botType === "dca" && bot.status === "waiting_entry" && bot.entryMode === "price" && bot.entryPrice != null) {
        const entryHit = bot.side === "long" ? market.markPrice <= bot.entryPrice : market.markPrice >= bot.entryPrice;
        if (entryHit) executeWebhookAction({ ownerType: "bot", ownerId: bot.id }, "dca_entry", null);
      }
      if (bot.status !== "in_position" || !bot.openPositionId) {
        if (bot.botType === "grid" && bot.status === "waiting_entry") {
          run("UPDATE trading_bots SET status = 'active', updated_at = ? WHERE id = ?", tradingNow(), bot.id);
        }
        if (bot.botType === "grid" && ["active", "waiting_entry"].includes(bot.status)) {
          const spacing = bot.gridLevels && bot.gridLower != null && bot.gridUpper != null
            ? (bot.gridUpper - bot.gridLower) / Math.max(1, bot.gridLevels - 1)
            : 0;
          const priorPrice = previousPrices?.get(market.symbol) ?? market.markPrice;
          const legs = queryAll<{ id: string; triggerPrice: number; size: number; status: string; positionId: string | null; takeProfitPrice: number | null }>(
            `SELECT id, trigger_price AS triggerPrice, size, status, position_id AS positionId,
              take_profit_price AS takeProfitPrice FROM trading_bot_legs
              WHERE bot_id = ? AND kind = 'grid' AND status IN ('waiting', 'open')`,
            bot.id,
          );
          for (const leg of legs) {
            if (leg.status === "open" && leg.positionId && leg.takeProfitPrice != null) {
              const targetReached = bot.side === "long"
                ? market.markPrice >= leg.takeProfitPrice
                : market.markPrice <= leg.takeProfitPrice;
              if (targetReached) {
                closePosition(leg.positionId, market.markPrice, "grid_take_profit");
                run("UPDATE trading_bot_legs SET status = 'waiting', position_id = NULL, take_profit_price = NULL WHERE id = ?", leg.id);
                writeTradingEvent("bot.grid_cycle", "bot", bot.id, "Grid level completed and is ready for another crossing", { price: market.markPrice });
              }
              continue;
            }
            const crossed = bot.side === "long"
              ? priorPrice > leg.triggerPrice && market.markPrice <= leg.triggerPrice
              : priorPrice < leg.triggerPrice && market.markPrice >= leg.triggerPrice;
            if (!crossed || spacing <= 0) continue;
            const takeProfitPrice = bot.side === "long"
              ? Math.min(leg.triggerPrice + spacing, bot.gridUpper!)
              : Math.max(leg.triggerPrice - spacing, bot.gridLower!);
            if (bot.side === "long" ? takeProfitPrice <= leg.triggerPrice : takeProfitPrice >= leg.triggerPrice) continue;
            const positionId = createPosition({
              accountId: bot.accountId, market: bot.market, side: bot.side, size: leg.size,
              leverage: bot.leverage, price: market.markPrice, sourceType: "grid", sourceId: bot.id, botId: bot.id,
            });
            run("UPDATE trading_bot_legs SET status = 'open', position_id = ?, take_profit_price = ? WHERE id = ?", positionId, takeProfitPrice, leg.id);
            writeTradingEvent("bot.grid_leg_filled", "bot", bot.id, "Grid entry filled in paper mode", { positionId, price: market.markPrice, takeProfitPrice });
          }
        }
        continue;
      }

      const position = queryOne<{ side: OrderSide; avgEntryPrice: number; size: number; accountId: string; realizedPnl: number }>(
        "SELECT side, avg_entry_price AS avgEntryPrice, size, account_id AS accountId, realized_pnl AS realizedPnl FROM trading_positions WHERE id = ? AND status = 'open'",
        bot.openPositionId,
      );
      if (!position) continue;
      const legs = queryAll<{ id: string; sequence: number; triggerPrice: number; size: number }>(
        "SELECT id, sequence, trigger_price AS triggerPrice, size FROM trading_bot_legs WHERE bot_id = ? AND kind = 'averaging' AND status = 'waiting'",
        bot.id,
      );
      let currentSize = position.size;
      let currentAvgEntry = position.avgEntryPrice;
      for (const leg of legs) {
        if (bot.side === "long" ? market.markPrice > leg.triggerPrice : market.markPrice < leg.triggerPrice) continue;
        const newSize = currentSize + leg.size;
        const avgEntry = ((currentAvgEntry * currentSize) + (market.markPrice * leg.size)) / newSize;
        run(
          "UPDATE trading_positions SET size = ?, original_size = ?, avg_entry_price = ?, mark_price = ?, unrealized_pnl = ? WHERE id = ?",
          newSize, newSize, avgEntry, market.markPrice, positionPnl(position.side, avgEntry, market.markPrice, newSize), bot.openPositionId,
        );
        currentSize = newSize;
        currentAvgEntry = avgEntry;
        insertExecution({ accountId: position.accountId, botId: bot.id, positionId: bot.openPositionId, market: bot.market, action: "dca_add", side: bot.side, size: leg.size, price: market.markPrice });
        run("UPDATE trading_bot_legs SET status = 'filled' WHERE id = ?", leg.id);
        writeTradingEvent("bot.averaging_filled", "bot", bot.id, `DCA averaging leg ${leg.sequence} filled in paper mode`, { price: market.markPrice, size: leg.size });
      }

      const targets = queryAll<{ id: string; kind: string; triggerPrice: number; sequence: number }>(
        `SELECT id, kind, trigger_price AS triggerPrice, sequence FROM trading_bot_targets
          WHERE bot_id = ? AND trigger_mode = 'price' AND status = 'waiting' ORDER BY sequence`,
        bot.id,
      );
      for (const target of targets) {
        if (target.triggerPrice != null && isPriceTrigger(position.side, target.kind, market.markPrice, target.triggerPrice)) {
          fillTarget("bot", bot.id, target.id, market.markPrice);
          break;
        }
      }
      if (bot.stopLossMode === "price" && bot.stopLossPrice != null && isPriceTrigger(position.side, "stop-loss", market.markPrice, bot.stopLossPrice)) {
        closePosition(bot.openPositionId, market.markPrice, "stop_loss");
      }
    }

    const positions = queryAll<{ id: string; side: OrderSide; avgEntryPrice: number; size: number; sourceType: string; sourceId: string | null }>(
      "SELECT id, side, avg_entry_price AS avgEntryPrice, size, source_type AS sourceType, source_id AS sourceId FROM trading_positions WHERE market = ? AND status = 'open'",
      market.symbol,
    );
    for (const position of positions) {
      run(
        "UPDATE trading_positions SET mark_price = ?, unrealized_pnl = ? WHERE id = ?",
        market.markPrice, positionPnl(position.side, position.avgEntryPrice, market.markPrice, position.size), position.id,
      );
      if (position.sourceType === "order" && position.sourceId) {
        const targets = queryAll<{ id: string; kind: string; triggerPrice: number; sequence: number }>(
          `SELECT id, kind, trigger_price AS triggerPrice, sequence FROM trading_order_targets
            WHERE order_id = ? AND trigger_mode = 'price' AND status = 'waiting' ORDER BY sequence`,
          position.sourceId,
        );
        for (const target of targets) {
          if (target.triggerPrice != null && isPriceTrigger(position.side, target.kind, market.markPrice, target.triggerPrice)) {
            fillTarget("order", position.sourceId, target.id, market.markPrice);
            break;
          }
        }
      }
    }
  }
}

export function cancelOrderOrBot(ownerType: "order" | "bot", ownerId: string) {
  return executeWebhookAction({ ownerType, ownerId }, "cancel", null);
}

export function closeTradingPosition(positionId: string) {
  initializeTradingDatabase();
  const position = queryOne<{ market: string; status: string }>(
    "SELECT market, status FROM trading_positions WHERE id = ?",
    positionId,
  );
  if (!position || position.status !== "open") return { accepted: false, message: "Position is no longer open" };
  return closePosition(positionId, getMarketPrice(position.market), "manual_close");
}

export function tradingSnapshot() {
  initializeTradingDatabase();
  const account = queryOne<{ id: string; label: string; mode: string; status: string }>(
    "SELECT id, label, mode, status FROM trading_accounts WHERE id = 'paper-default'",
  );
  return {
    account,
    markets: queryAll("SELECT symbol, name, max_leverage AS maxLeverage, mark_price AS markPrice, index_price AS indexPrice, funding_rate AS fundingRate, day_change_pct AS dayChangePct, volume_24h AS volume24h, source, updated_at AS updatedAt FROM trading_markets ORDER BY symbol"),
    orders: queryAll("SELECT id, market, side, order_type AS orderType, status, size, leverage, limit_price AS limitPrice, trigger_price AS triggerPrice, trigger_mode AS triggerMode, created_at AS createdAt FROM trading_orders ORDER BY created_at DESC LIMIT 100"),
    positions: queryAll("SELECT id, market, side, size, avg_entry_price AS avgEntryPrice, mark_price AS markPrice, leverage, unrealized_pnl AS unrealizedPnl, realized_pnl AS realizedPnl, status, opened_at AS openedAt FROM trading_positions ORDER BY opened_at DESC LIMIT 100"),
    bots: queryAll("SELECT id, market, bot_type AS type, side, status, entry_mode AS entryMode, size, leverage, averaging_count AS averagingCount, repeat_on_close AS repeatOnClose, created_at AS createdAt FROM trading_bots ORDER BY created_at DESC LIMIT 100"),
    webhooks: queryAll("SELECT id, owner_type AS ownerType, owner_id AS ownerId, action, '/api/trading/webhooks/' || token AS url, active FROM trading_webhook_endpoints ORDER BY created_at DESC LIMIT 200"),
    executions: queryAll("SELECT id, market, action, side, size, price, pnl, created_at AS createdAt FROM trading_executions ORDER BY created_at DESC LIMIT 100"),
    events: queryAll("SELECT id, event_type AS eventType, message, created_at AS createdAt FROM trading_event_log ORDER BY created_at DESC LIMIT 100"),
  };
}

export function processWebhookToken(token: string, idempotencyKey: string) {
  initializeTradingDatabase();
  const endpoint = queryOne<{ id: string; ownerType: "order" | "bot"; ownerId: string; action: string; targetId: string | null; active: number }>(
    "SELECT id, owner_type AS ownerType, owner_id AS ownerId, action, target_id AS targetId, active FROM trading_webhook_endpoints WHERE token = ?",
    token,
  );
  if (!endpoint || !endpoint.active) return { found: false as const, status: 404, message: "Webhook endpoint is unavailable" };
  const duplicate = queryOne<{ status: string; resultJson: string }>(
    "SELECT status, result_json AS resultJson FROM trading_webhook_events WHERE endpoint_id = ? AND idempotency_key = ?",
    endpoint.id, idempotencyKey,
  );
  if (duplicate) return { found: true as const, duplicate: true, status: 200, result: JSON.parse(duplicate.resultJson) as unknown };
  const eventId = tradingId("wh-event");
  const receivedAt = tradingNow();
  run(
    `INSERT INTO trading_webhook_events
      (id, endpoint_id, idempotency_key, status, result_json, received_at)
      VALUES (?, ?, ?, 'processing', '{}', ?)`,
    eventId, endpoint.id, idempotencyKey, receivedAt,
  );
  try {
    const result = executeWebhookAction(
      { ownerType: endpoint.ownerType, ownerId: endpoint.ownerId },
      endpoint.action,
      endpoint.targetId,
    );
    run("UPDATE trading_webhook_events SET status = ?, result_json = ?, processed_at = ? WHERE id = ?", result.accepted ? "processed" : "ignored", json(result), tradingNow(), eventId);
    writeTradingEvent("webhook.processed", endpoint.ownerType, endpoint.ownerId, `Webhook action ${endpoint.action} ${result.accepted ? "processed" : "ignored"}`, { action: endpoint.action, idempotencyKey, result });
    return { found: true as const, duplicate: false, status: 200, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook processing failed";
    run("UPDATE trading_webhook_events SET status = 'failed', error = ?, processed_at = ? WHERE id = ?", message, tradingNow(), eventId);
    writeTradingEvent("webhook.failed", endpoint.ownerType, endpoint.ownerId, "Webhook action failed", { action: endpoint.action, message });
    return { found: true as const, duplicate: false, status: 500, result: { error: message } };
  }
}
