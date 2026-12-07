import { and, eq } from "drizzle-orm";
import {
  activityEventsTable,
  btc15LedgerEventsTable,
  btc15MarketSettlementsTable,
  btc15TradesTable,
  db,
} from "@workspace/db";
import {
  applyBtc15SettlementOnce,
  type Btc15DecisionSide,
  type Btc15PositionSide,
  type Btc15SettlementOutcome,
  type SettlementTrade,
} from "./btc15-ledger";

export type RecordBtc15SettlementInput = {
  userId: string;
  settlementId: string;
  marketTicker: string;
  outcome: Btc15SettlementOutcome;
  payoutCents: number;
  source: string;
  sourceReference?: string | null;
  occurredAt: Date;
  rawPayload?: Record<string, unknown>;
};

export type RecordBtc15SettlementResult =
  | { status: "applied"; updatedTrades: number }
  | { status: "duplicate"; updatedTrades: 0 }
  | { status: "conflict"; updatedTrades: 0 }
  | { status: "missing"; updatedTrades: 0 };

function settlementTrade(
  trade: typeof btc15TradesTable.$inferSelect,
): SettlementTrade {
  return {
    tradeId: trade.tradeId,
    marketTicker: trade.marketTicker,
    decisionSide: trade.decisionSide as Btc15DecisionSide,
    positionSide: trade.positionSide as Btc15PositionSide | null,
    quantity: trade.quantity,
    entryPriceCents: trade.entryPriceCents,
    feesCents: trade.feesCents,
    maxAdverseCents: trade.maxAdverseCents,
    settlementId: trade.settlementId,
    settlementOutcome: trade.settlementOutcome as Btc15SettlementOutcome | null,
    payoutCents: trade.payoutCents,
    decisionHit: trade.decisionHit,
    realizedPnlCents: trade.realizedPnlCents,
    settledAt: trade.settledAt,
    decisionOccurredAt: trade.decisionOccurredAt,
  };
}

export async function recordBtc15Settlement(
  input: RecordBtc15SettlementInput,
): Promise<RecordBtc15SettlementResult> {
  return db.transaction(async (tx) => {
    const trades = await tx
      .select()
      .from(btc15TradesTable)
      .where(
        and(
          eq(btc15TradesTable.userId, input.userId),
          eq(btc15TradesTable.marketTicker, input.marketTicker),
        ),
      )
      .for("update");
    if (trades.length === 0) return { status: "missing", updatedTrades: 0 };

    const [existingMarketSettlement] = await tx
      .select()
      .from(btc15MarketSettlementsTable)
      .where(
        and(
          eq(btc15MarketSettlementsTable.userId, input.userId),
          eq(btc15MarketSettlementsTable.marketTicker, input.marketTicker),
        ),
      )
      .limit(1);
    if (existingMarketSettlement) {
      return {
        status:
          existingMarketSettlement.settlementId === input.settlementId &&
          existingMarketSettlement.outcome === input.outcome &&
          existingMarketSettlement.payoutCents === input.payoutCents
            ? "duplicate"
            : "conflict",
        updatedTrades: 0,
      };
    }

    const transitioned = applyBtc15SettlementOnce(
      trades.map(settlementTrade),
      {
        settlementId: input.settlementId,
        marketTicker: input.marketTicker,
        outcome: input.outcome,
        payoutCents: input.payoutCents,
        settledAt: input.occurredAt,
      },
    );
    if (transitioned.status !== "applied") {
      return {
        status:
          transitioned.status === "duplicate"
            ? "duplicate"
            : transitioned.status === "conflict"
              ? "conflict"
              : "missing",
        updatedTrades: 0,
      };
    }

    const [savedSettlement] = await tx
      .insert(btc15MarketSettlementsTable)
      .values({
        userId: input.userId,
        marketTicker: input.marketTicker,
        settlementId: input.settlementId,
        outcome: input.outcome,
        payoutCents: input.payoutCents,
        source: input.source,
        sourceReference: input.sourceReference ?? null,
        providerOccurredAt: input.occurredAt,
        rawPayload: input.rawPayload,
      })
      .onConflictDoNothing()
      .returning();
    if (!savedSettlement) {
      const [byMarket] = await tx
        .select()
        .from(btc15MarketSettlementsTable)
        .where(
          and(
            eq(btc15MarketSettlementsTable.userId, input.userId),
            eq(btc15MarketSettlementsTable.marketTicker, input.marketTicker),
          ),
        )
        .limit(1);
      return {
        status:
          byMarket?.settlementId === input.settlementId &&
          byMarket.outcome === input.outcome &&
          byMarket.payoutCents === input.payoutCents
            ? "duplicate"
            : "conflict",
        updatedTrades: 0,
      };
    }

    const updatedAt = new Date();
    for (const original of trades) {
      const settlement = transitioned.trades.find(
        (trade) => trade.tradeId === original.tradeId,
      );
      if (!settlement) continue;

      await tx
        .update(btc15TradesTable)
        .set({
          state: "settled",
          settlementId: input.settlementId,
          settlementOutcome: input.outcome,
          payoutCents: input.payoutCents,
          decisionHit: settlement.decisionHit,
          realizedPnlCents: settlement.realizedPnlCents,
          settledAt: input.occurredAt,
          updatedAt,
        })
        .where(
          and(
            eq(btc15TradesTable.id, original.id),
            eq(btc15TradesTable.userId, input.userId),
          ),
        );

      const eventKey = `settlement:${input.settlementId}:${original.tradeId}`;
      await tx.insert(btc15LedgerEventsTable).values({
        userId: input.userId,
        tradeId: original.tradeId,
        marketTicker: input.marketTicker,
        eventType: "settlement",
        eventKey,
        source: input.source,
        sourceReference: input.sourceReference ?? null,
        payload: {
          settlementId: input.settlementId,
          outcome: input.outcome,
          payoutCents: input.payoutCents,
          realizedPnlCents: settlement.realizedPnlCents,
          decisionHit: settlement.decisionHit,
          providerPayload: input.rawPayload ?? {},
        },
        occurredAt: input.occurredAt,
      });
      await tx.insert(activityEventsTable).values({
        userId: input.userId,
        eventType: "btc15.settled",
        entityType: "btc15-trade",
        entityId: original.tradeId,
        summary: `Settled ${input.marketTicker}`,
        details: {
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          settlementId: input.settlementId,
          outcome: input.outcome,
          realizedPnlCents: settlement.realizedPnlCents,
        },
      });
    }

    return { status: "applied", updatedTrades: trades.length };
  });
}
