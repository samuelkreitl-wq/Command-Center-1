import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq } from "drizzle-orm";
import {
  activityEventsTable,
  btc15LedgerEventsTable,
  btc15MarketSettlementsTable,
  btc15TradesTable,
  db,
  pool,
} from "@workspace/db";
import { recordBtc15Settlement } from "../src/lib/btc15-settlement";

test("database settlement updates matching trades exactly once", async () => {
  const userId = `btc15-ledger-test-${randomUUID()}`;
  const marketTicker = "KXBTC15M-TEST-PERSISTENCE";
  const tradeId = `test-trade-${randomUUID()}`;
  const occurredAt = new Date("2026-11-17T12:01:00.000Z");

  try {
    await db.insert(btc15TradesTable).values({
      userId,
      tradeId,
      marketTicker,
      windowId: `${marketTicker}::2026-11-17T12:15:00.000Z`,
      state: "executed",
      decisionSide: "UP",
      decisionReason: "test decision",
      decisionEvidence: { tag: "CONFIRM" },
      decisionInputs: { dataStatus: "LIVE" },
      decisionSource: "integration-test",
      decisionOccurredAt: new Date("2026-11-17T12:00:00.000Z"),
      mode: "paper",
      positionSide: "YES",
      quantity: 2,
      entryPriceCents: 50,
      feesCents: 4,
      maxAdverseCents: 10,
    });

    const settlement = {
      userId,
      settlementId: `kalshi:${marketTicker}`,
      marketTicker,
      outcome: "YES" as const,
      payoutCents: 100,
      source: "integration-test",
      sourceReference: "test://settlement",
      occurredAt,
      rawPayload: { result: "yes" },
    };
    const first = await recordBtc15Settlement(settlement);
    const replay = await recordBtc15Settlement(settlement);
    const missing = await recordBtc15Settlement({
      ...settlement,
      settlementId: "kalshi:KXBTC15M-MISSING",
      marketTicker: "KXBTC15M-MISSING",
    });

    const [savedTrade] = await db
      .select()
      .from(btc15TradesTable)
      .where(
        and(
          eq(btc15TradesTable.userId, userId),
          eq(btc15TradesTable.tradeId, tradeId),
        ),
      );
    const events = await db
      .select()
      .from(btc15LedgerEventsTable)
      .where(eq(btc15LedgerEventsTable.userId, userId));
    const settlements = await db
      .select()
      .from(btc15MarketSettlementsTable)
      .where(eq(btc15MarketSettlementsTable.userId, userId));

    assert.equal(first.status, "applied");
    assert.equal(first.updatedTrades, 1);
    assert.equal(replay.status, "duplicate");
    assert.equal(missing.status, "missing");
    assert.equal(savedTrade.state, "settled");
    assert.equal(savedTrade.decisionHit, true);
    assert.equal(savedTrade.realizedPnlCents, 96);
    assert.equal(savedTrade.maxAdverseCents, 10);
    assert.equal(events.length, 1);
    assert.equal(settlements.length, 1);
  } finally {
    await db
      .delete(btc15LedgerEventsTable)
      .where(eq(btc15LedgerEventsTable.userId, userId));
    await db
      .delete(btc15MarketSettlementsTable)
      .where(eq(btc15MarketSettlementsTable.userId, userId));
    await db
      .delete(btc15TradesTable)
      .where(eq(btc15TradesTable.userId, userId));
    await db
      .delete(activityEventsTable)
      .where(eq(activityEventsTable.userId, userId));
    await pool.end();
  }
});
