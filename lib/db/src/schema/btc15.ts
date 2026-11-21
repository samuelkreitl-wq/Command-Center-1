import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const btc15TradesTable = pgTable(
  "btc15_trades",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    tradeId: text("trade_id").notNull(),
    marketTicker: text("market_ticker").notNull(),
    windowId: text("window_id").notNull(),
    state: text("state").notNull().default("decision"),
    decisionSide: text("decision_side").notNull(),
    decisionReason: text("decision_reason").notNull(),
    decisionEvidence: jsonb("decision_evidence").$type<Record<string, unknown>>(),
    decisionInputs: jsonb("decision_inputs").$type<Record<string, unknown>>(),
    decisionSource: text("decision_source").notNull(),
    decisionSourceReference: text("decision_source_reference"),
    decisionOccurredAt: timestamp("decision_occurred_at", {
      withTimezone: true,
    }).notNull(),
    mode: text("mode").notNull().default("paper"),
    positionSide: text("position_side"),
    quantity: integer("quantity"),
    entryPriceCents: integer("entry_price_cents"),
    feesCents: integer("fees_cents").notNull().default(0),
    hardStopAt: timestamp("hard_stop_at", { withTimezone: true }),
    maxAdverseCents: integer("max_adverse_cents"),
    settlementId: text("settlement_id"),
    settlementOutcome: text("settlement_outcome"),
    payoutCents: integer("payout_cents"),
    decisionHit: boolean("decision_hit"),
    realizedPnlCents: integer("realized_pnl_cents"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    ownerTradeIdentity: uniqueIndex("btc15_trades_owner_trade_identity").on(
      table.userId,
      table.tradeId,
    ),
    ownerTicker: index("btc15_trades_owner_ticker").on(
      table.userId,
      table.marketTicker,
    ),
    ownerState: index("btc15_trades_owner_state").on(
      table.userId,
      table.state,
    ),
  }),
);

export const btc15MarketSettlementsTable = pgTable(
  "btc15_market_settlements",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    marketTicker: text("market_ticker").notNull(),
    settlementId: text("settlement_id").notNull(),
    outcome: text("outcome").notNull(),
    payoutCents: integer("payout_cents").notNull(),
    source: text("source").notNull(),
    sourceReference: text("source_reference"),
    providerOccurredAt: timestamp("provider_occurred_at", {
      withTimezone: true,
    }).notNull(),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    ownerMarketSettlement: uniqueIndex(
      "btc15_market_settlements_owner_market",
    ).on(table.userId, table.marketTicker),
    ownerSettlementIdentity: uniqueIndex(
      "btc15_market_settlements_owner_settlement",
    ).on(table.userId, table.settlementId),
  }),
);

export const btc15LedgerEventsTable = pgTable(
  "btc15_ledger_events",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    tradeId: text("trade_id").notNull(),
    marketTicker: text("market_ticker").notNull(),
    eventType: text("event_type").notNull(),
    eventKey: text("event_key").notNull(),
    source: text("source").notNull(),
    sourceReference: text("source_reference"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    ownerEventIdentity: uniqueIndex("btc15_ledger_events_owner_event").on(
      table.userId,
      table.eventKey,
    ),
    ownerTradeTimeline: index("btc15_ledger_events_owner_trade_timeline").on(
      table.userId,
      table.tradeId,
      table.createdAt,
    ),
  }),
);

export type Btc15Trade = typeof btc15TradesTable.$inferSelect;
export type Btc15LedgerEvent = typeof btc15LedgerEventsTable.$inferSelect;
export type Btc15MarketSettlement =
  typeof btc15MarketSettlementsTable.$inferSelect;
