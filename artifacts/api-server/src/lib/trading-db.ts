import { randomUUID } from "node:crypto";
import { initializePlatformDatabase, platformSqlite } from "./platform-db";

export const tradingDb = platformSqlite;
export const tradingId = (prefix: string) => `${prefix}_${randomUUID()}`;
export const tradingNow = () => new Date().toISOString();

let initialized = false;

export function initializeTradingDatabase() {
  if (initialized) return;
  initializePlatformDatabase();
  tradingDb.exec(`
    CREATE TABLE IF NOT EXISTS trading_markets (
      symbol TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      max_leverage REAL NOT NULL DEFAULT 1,
      mark_price REAL NOT NULL,
      index_price REAL NOT NULL,
      funding_rate REAL NOT NULL DEFAULT 0,
      day_change_pct REAL NOT NULL DEFAULT 0,
      volume_24h REAL NOT NULL DEFAULT 0,
      best_bid REAL,
      best_ask REAL,
      bid_size REAL,
      ask_size REAL,
      source TEXT NOT NULL DEFAULT 'unavailable',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trading_accounts (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      label TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('paper', 'live')),
      status TEXT NOT NULL,
      connection_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trading_orders (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES trading_accounts(id),
      market TEXT NOT NULL REFERENCES trading_markets(symbol),
      side TEXT NOT NULL CHECK (side IN ('long', 'short')),
      order_type TEXT NOT NULL CHECK (order_type IN ('market', 'limit', 'stop', 'trailing')),
      status TEXT NOT NULL,
      size REAL NOT NULL,
      leverage REAL NOT NULL DEFAULT 1,
      limit_price REAL,
      trigger_price REAL,
      trailing_percent REAL,
      trigger_mode TEXT NOT NULL DEFAULT 'price',
      stop_loss_mode TEXT NOT NULL DEFAULT 'disabled',
      stop_loss_price REAL,
      position_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trading_positions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES trading_accounts(id),
      market TEXT NOT NULL REFERENCES trading_markets(symbol),
      side TEXT NOT NULL CHECK (side IN ('long', 'short')),
      size REAL NOT NULL,
      original_size REAL NOT NULL,
      avg_entry_price REAL NOT NULL,
      mark_price REAL NOT NULL,
      leverage REAL NOT NULL DEFAULT 1,
      unrealized_pnl REAL NOT NULL DEFAULT 0,
      realized_pnl REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      source_type TEXT NOT NULL,
      source_id TEXT,
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS trading_positions_active_idx ON trading_positions(status, market);
    CREATE TABLE IF NOT EXISTS trading_bots (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES trading_accounts(id),
      market TEXT NOT NULL REFERENCES trading_markets(symbol),
      bot_type TEXT NOT NULL CHECK (bot_type IN ('dca', 'grid')),
      side TEXT NOT NULL CHECK (side IN ('long', 'short')),
      status TEXT NOT NULL,
      entry_mode TEXT NOT NULL,
      entry_price REAL,
      size REAL NOT NULL,
      leverage REAL NOT NULL DEFAULT 1,
      averaging_count INTEGER NOT NULL DEFAULT 0,
      step_percent REAL NOT NULL DEFAULT 1,
      size_multiplier REAL NOT NULL DEFAULT 1,
      repeat_on_close INTEGER NOT NULL DEFAULT 0,
      take_profit_mode TEXT NOT NULL DEFAULT 'webhook',
      stop_loss_mode TEXT NOT NULL DEFAULT 'disabled',
      stop_loss_price REAL,
      grid_lower REAL,
      grid_upper REAL,
      grid_levels INTEGER,
      config_json TEXT NOT NULL DEFAULT '{}',
      open_position_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trading_bot_legs (
      id TEXT PRIMARY KEY,
      bot_id TEXT NOT NULL REFERENCES trading_bots(id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      kind TEXT NOT NULL,
      trigger_price REAL,
      size REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      position_id TEXT,
      take_profit_price REAL
    );
    CREATE TABLE IF NOT EXISTS trading_bot_targets (
      id TEXT PRIMARY KEY,
      bot_id TEXT NOT NULL REFERENCES trading_bots(id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('take-profit', 'stop-loss')),
      trigger_mode TEXT NOT NULL,
      trigger_price REAL,
      quantity_percent REAL NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'waiting'
    );
    CREATE TABLE IF NOT EXISTS trading_order_targets (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES trading_orders(id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('take-profit', 'stop-loss')),
      trigger_mode TEXT NOT NULL,
      trigger_price REAL,
      quantity_percent REAL NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'waiting'
    );
    CREATE TABLE IF NOT EXISTS trading_webhook_endpoints (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      owner_type TEXT NOT NULL CHECK (owner_type IN ('order', 'bot')),
      owner_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS trading_webhook_owner_idx ON trading_webhook_endpoints(owner_type, owner_id);
    CREATE TABLE IF NOT EXISTS trading_webhook_events (
      id TEXT PRIMARY KEY,
      endpoint_id TEXT NOT NULL REFERENCES trading_webhook_endpoints(id),
      idempotency_key TEXT NOT NULL,
      status TEXT NOT NULL,
      result_json TEXT NOT NULL DEFAULT '{}',
      error TEXT,
      received_at TEXT NOT NULL,
      processed_at TEXT,
      UNIQUE(endpoint_id, idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS trading_executions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES trading_accounts(id),
      order_id TEXT,
      bot_id TEXT,
      position_id TEXT,
      market TEXT NOT NULL REFERENCES trading_markets(symbol),
      action TEXT NOT NULL,
      side TEXT NOT NULL,
      size REAL NOT NULL,
      price REAL NOT NULL,
      pnl REAL NOT NULL DEFAULT 0,
      mode TEXT NOT NULL DEFAULT 'paper',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trading_event_log (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      owner_type TEXT,
      owner_id TEXT,
      message TEXT NOT NULL,
      data_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trading_market_ticks (
      id TEXT PRIMARY KEY,
      market TEXT NOT NULL REFERENCES trading_markets(symbol),
      price REAL NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS trading_market_ticks_market_idx ON trading_market_ticks(market, created_at);
  `);

  const marketColumns = tradingDb.prepare("PRAGMA table_info(trading_markets)").all() as Array<{ name: string }>;
  for (const [name, type] of [
    ["best_bid", "REAL"],
    ["best_ask", "REAL"],
    ["bid_size", "REAL"],
    ["ask_size", "REAL"],
  ]) {
    if (!marketColumns.some((column) => column.name === name)) {
      tradingDb.exec(`ALTER TABLE trading_markets ADD COLUMN ${name} ${type}`);
    }
  }

  const legColumns = tradingDb.prepare("PRAGMA table_info(trading_bot_legs)").all() as Array<{ name: string }>;
  if (!legColumns.some((column) => column.name === "position_id")) {
    tradingDb.exec("ALTER TABLE trading_bot_legs ADD COLUMN position_id TEXT");
  }
  if (!legColumns.some((column) => column.name === "take_profit_price")) {
    tradingDb.exec("ALTER TABLE trading_bot_legs ADD COLUMN take_profit_price REAL");
  }
  const positionColumns = tradingDb.prepare("PRAGMA table_info(trading_positions)").all() as Array<{ name: string }>;
  if (!positionColumns.some((column) => column.name === "original_size")) {
    tradingDb.exec("ALTER TABLE trading_positions ADD COLUMN original_size REAL NOT NULL DEFAULT 0");
    tradingDb.exec("UPDATE trading_positions SET original_size = size WHERE original_size = 0");
  }

  const timestamp = tradingNow();
  tradingDb.prepare(`
    INSERT OR IGNORE INTO trading_accounts
      (id, provider, label, mode, status, created_at, updated_at)
    VALUES ('paper-default', 'paper', 'Paper account', 'paper', 'ready', ?, ?)
  `).run(timestamp, timestamp);
  initialized = true;
}
