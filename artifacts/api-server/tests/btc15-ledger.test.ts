import assert from "node:assert/strict";
import test from "node:test";
import {
  applyBtc15SettlementOnce,
  calculateBtc15RealizedPnlCents,
  deriveBtc15Evidence,
  deriveBtc15HardStop,
  evaluateBtc15Decision,
  type SettlementTrade,
} from "../src/lib/btc15-ledger";

const decisionTime = new Date("2026-11-17T12:00:00.000Z");

function makeTrade(overrides: Partial<SettlementTrade> = {}): SettlementTrade {
  return {
    tradeId: "trade-1",
    marketTicker: "KXBTC15M-TEST",
    decisionSide: "UP",
    positionSide: null,
    quantity: null,
    entryPriceCents: null,
    feesCents: 0,
    maxAdverseCents: null,
    settlementId: null,
    settlementOutcome: null,
    payoutCents: null,
    decisionHit: null,
    realizedPnlCents: null,
    settledAt: null,
    decisionOccurredAt: decisionTime,
    ...overrides,
  };
}

test("deterministic decision matches source: price side leads and momentum tags only", () => {
  const decision = evaluateBtc15Decision({
    dataStatus: "LIVE",
    btcLast: 101,
    activeStrike: 100,
    closes: [110, 109, 108, 107, 106, 105, 104, 103, 102, 101],
  });
  assert.equal(decision.side, "UP");
  assert.equal(decision.evidence?.direction, "DOWN");
  assert.equal(decision.evidence?.tag, "CONFLICT");

  const stale = evaluateBtc15Decision({
    dataStatus: "STALE",
    btcLast: 101,
    activeStrike: 100,
    closes: [99, 100, 101],
  });
  assert.equal(stale.side, "NO_DECISION");
  assert.equal(stale.evidence, null);
});

test("decision, execution, hard-stop and settlement produce durable evidence and PnL inputs", () => {
  const execution = makeTrade({
    positionSide: "YES",
    quantity: 3,
    entryPriceCents: 40,
    feesCents: 2,
    maxAdverseCents: 15,
    decisionSide: "UP",
  });
  assert.equal(
    calculateBtc15RealizedPnlCents({
      side: "YES",
      quantity: 3,
      entryPriceCents: 40,
      payoutCents: 100,
      feesCents: 2,
    }),
    178,
  );
  const settledAt = new Date("2026-11-17T12:01:00.000Z");
  const lifecycle = applyBtc15SettlementOnce([execution], {
    settlementId: "kalshi:KXBTC15M-TEST",
    marketTicker: "KXBTC15M-TEST",
    outcome: "YES",
    payoutCents: 100,
    settledAt,
  });
  assert.equal(lifecycle.status, "applied");
  assert.equal(lifecycle.trades[0].decisionHit, true);
  assert.equal(lifecycle.trades[0].realizedPnlCents, 178);
  assert.equal(lifecycle.trades[0].maxAdverseCents, 15);
  assert.equal(deriveBtc15Evidence(lifecycle.trades).settledMarkets, 1);
  assert.equal(
    deriveBtc15HardStop(lifecycle.trades, new Date("2026-11-17T12:02:00Z")).active,
    false,
  );
});

test("replayed settlements are idempotent and conflicting settlements are rejected", () => {
  const trade = makeTrade();
  const settlement = {
    settlementId: "kalshi:KXBTC15M-TEST",
    marketTicker: trade.marketTicker,
    outcome: "NO" as const,
    payoutCents: 0,
    settledAt: new Date("2026-11-17T12:01:00.000Z"),
  };
  const first = applyBtc15SettlementOnce([trade], settlement);
  const replay = applyBtc15SettlementOnce(first.trades, settlement);
  const conflicting = applyBtc15SettlementOnce(first.trades, {
    ...settlement,
    settlementId: "kalshi-revised:KXBTC15M-TEST",
    outcome: "YES",
    payoutCents: 100,
  });
  assert.equal(first.status, "applied");
  assert.equal(replay.status, "duplicate");
  assert.equal(conflicting.status, "conflict");
  assert.equal(deriveBtc15Evidence(replay.trades).settledMarkets, 1);
  assert.equal(
    deriveBtc15HardStop(
      first.trades,
      new Date("2026-11-17T12:02:00.000Z"),
    ).active,
    true,
  );
});

test("missing settlements keep evidence at zero and explain what is incomplete", () => {
  const trades = [makeTrade()];
  const missing = applyBtc15SettlementOnce(trades, {
    settlementId: "kalshi:other",
    marketTicker: "KXBTC15M-OTHER",
    outcome: "YES",
    payoutCents: 100,
    settledAt: new Date("2026-11-17T12:01:00.000Z"),
  });
  const evidence = deriveBtc15Evidence(trades);
  assert.equal(missing.status, "missing");
  assert.equal(evidence.settledMarkets, 0);
  assert.equal(evidence.pendingMarkets, 1);
  assert.match(evidence.reason, /still need settlement/);
});

test("non-directional records do not hide the first settled directional signal", () => {
  const stale = makeTrade({
    tradeId: "stale",
    decisionSide: "NO_DECISION",
    decisionOccurredAt: new Date("2026-11-17T11:59:00.000Z"),
  });
  const settled = makeTrade({
    tradeId: "live",
    decisionSide: "UP",
    settlementId: "kalshi:KXBTC15M-TEST",
    settlementOutcome: "YES",
    payoutCents: 100,
    decisionHit: true,
    settledAt: new Date("2026-11-17T12:01:00.000Z"),
  });
  const evidence = deriveBtc15Evidence([stale, settled]);
  assert.equal(evidence.settledMarkets, 1);
  assert.equal(evidence.wins, 1);
});
