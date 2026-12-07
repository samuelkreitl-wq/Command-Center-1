import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  activityEventsTable,
  btc15LedgerEventsTable,
  btc15MarketSettlementsTable,
  btc15TradesTable,
  db,
} from "@workspace/db";
import {
  CreateBtc15DecisionBody,
  CreateBtc15DecisionResponse,
  GetBtc15LedgerResponse,
  IngestBtc15SettlementBody,
  IngestBtc15SettlementResponse,
  RecordBtc15ExecutionBody,
  RecordBtc15ExecutionParams,
  RecordBtc15ExecutionResponse,
  RecordBtc15HardStopBody,
  RecordBtc15HardStopParams,
  RecordBtc15HardStopResponse,
  RecordBtc15RiskBody,
  RecordBtc15RiskParams,
  RecordBtc15RiskResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import {
  applyBtc15SettlementOnce,
  deriveBtc15Evidence,
  deriveBtc15HardStop,
  evaluateBtc15Decision,
  type Btc15DecisionSide,
  type Btc15PositionSide,
  type Btc15SettlementOutcome,
  type SettlementTrade,
} from "../lib/btc15-ledger";
import { recordBtc15Settlement } from "../lib/btc15-settlement";

const router: IRouter = Router();

function isBtc15Ticker(ticker: string): boolean {
  return ticker.startsWith("KXBTC15M-");
}

function getTradeId(req: {
  params: { tradeId?: string | string[] };
}): string {
  const raw = req.params.tradeId;
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

function toSettlementTrade(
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

function publicTrade(trade: typeof btc15TradesTable.$inferSelect) {
  return {
    ...trade,
    decisionOccurredAt: trade.decisionOccurredAt.toISOString(),
    hardStopAt: trade.hardStopAt?.toISOString() ?? null,
    settledAt: trade.settledAt?.toISOString() ?? null,
    createdAt: trade.createdAt.toISOString(),
    updatedAt: trade.updatedAt.toISOString(),
  };
}

function publicEvent(event: typeof btc15LedgerEventsTable.$inferSelect) {
  return {
    ...event,
    occurredAt: event.occurredAt.toISOString(),
    createdAt: event.createdAt.toISOString(),
  };
}

async function ledgerSnapshot(userId: string) {
  const allTrades = await db
    .select()
    .from(btc15TradesTable)
    .where(eq(btc15TradesTable.userId, userId))
    .orderBy(desc(btc15TradesTable.createdAt));
  const events = await db
    .select()
    .from(btc15LedgerEventsTable)
    .where(eq(btc15LedgerEventsTable.userId, userId))
    .orderBy(desc(btc15LedgerEventsTable.createdAt))
    .limit(300);

  return {
    trades: allTrades.slice(0, 200).map(publicTrade),
    events: events.map(publicEvent),
    evidence: deriveBtc15Evidence(allTrades.map(toSettlementTrade)),
    hardStop: {
      ...deriveBtc15HardStop(allTrades.map(toSettlementTrade)),
      until: deriveBtc15HardStop(allTrades.map(toSettlementTrade)).until?.toISOString() ?? null,
    },
  };
}

function eventOccurredAt(date?: Date): Date {
  return date && Number.isFinite(date.getTime()) ? date : new Date();
}

router.use(requireAuth);

router.get("/btc15/ledger", async (req, res): Promise<void> => {
  const snapshot = await ledgerSnapshot(req.userId!);
  res.json(GetBtc15LedgerResponse.parse(snapshot));
});

router.post("/btc15/decisions", async (req, res): Promise<void> => {
  const parsed = CreateBtc15DecisionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (
    !isBtc15Ticker(parsed.data.marketTicker) ||
    !Number.isFinite(parsed.data.activeStrike) ||
    parsed.data.activeStrike <= 0 ||
    !Number.isFinite(parsed.data.btcLast) ||
    parsed.data.btcLast <= 0 ||
    parsed.data.closes.some((close) => !Number.isFinite(close))
  ) {
    res.status(400).json({ error: "Provide a KXBTC15M ticker and finite positive prices." });
    return;
  }

  const input = parsed.data;
  const decision = evaluateBtc15Decision({
    dataStatus: input.dataStatus,
    btcLast: input.btcLast,
    activeStrike: input.activeStrike,
    closes: input.closes,
    momentumThreshold: input.momentumThreshold,
  });
  const occurredAt = eventOccurredAt(input.occurredAt);
  const decisionInputs = {
    dataStatus: input.dataStatus,
    btcLast: input.btcLast,
    activeStrike: input.activeStrike,
    closes: input.closes,
    momentumThreshold: input.momentumThreshold ?? 0.5,
  };
  const created = await db.transaction(async (tx) => {
    const [trade] = await tx
      .insert(btc15TradesTable)
      .values({
        userId: req.userId!,
        tradeId: input.tradeId,
        marketTicker: input.marketTicker,
        windowId: input.windowId,
        state: "decision",
        decisionSide: decision.side,
        decisionReason: decision.reason,
        decisionEvidence: decision.evidence,
        decisionInputs,
        decisionSource: input.source,
        decisionSourceReference: input.sourceReference ?? null,
        decisionOccurredAt: occurredAt,
        mode: "paper",
      })
      .onConflictDoNothing({
        target: [btc15TradesTable.userId, btc15TradesTable.tradeId],
      })
      .returning();
    if (!trade) return false;

    const eventKey = `decision:${input.tradeId}`;
    await tx.insert(btc15LedgerEventsTable).values({
      userId: req.userId!,
      tradeId: input.tradeId,
      marketTicker: input.marketTicker,
      eventType: "decision",
      eventKey,
      source: input.source,
      sourceReference: input.sourceReference ?? null,
      payload: {
        ...decisionInputs,
        decisionSide: decision.side,
        reason: decision.reason,
        evidence: decision.evidence,
        strategy: "btc15-price-vs-strike-momentum-evidence",
      },
      occurredAt,
    });
    await tx.insert(activityEventsTable).values({
      userId: req.userId!,
      eventType: "btc15.decision-recorded",
      entityType: "btc15-trade",
      entityId: input.tradeId,
      summary: `Recorded ${decision.side} for ${input.marketTicker}`,
      details: {
        source: input.source,
        sourceReference: input.sourceReference ?? null,
        reason: decision.reason,
      },
    });
    return true;
  });

  if (!created) {
    const [existing] = await db
      .select()
      .from(btc15TradesTable)
      .where(
        and(
          eq(btc15TradesTable.userId, req.userId!),
          eq(btc15TradesTable.tradeId, input.tradeId),
        ),
      )
      .limit(1);
    if (
      !existing ||
      existing.marketTicker !== input.marketTicker ||
      existing.windowId !== input.windowId ||
      JSON.stringify(existing.decisionInputs) !== JSON.stringify(decisionInputs)
    ) {
      res.status(409).json({ error: "Trade identity already exists with different decision data." });
      return;
    }
    const snapshot = await ledgerSnapshot(req.userId!);
    res.json(CreateBtc15DecisionResponse.parse(snapshot));
    return;
  }

  const snapshot = await ledgerSnapshot(req.userId!);
  res.status(201).json(CreateBtc15DecisionResponse.parse(snapshot));
});

router.post(
  "/btc15/trades/:tradeId/execution",
  async (req, res): Promise<void> => {
    const params = RecordBtc15ExecutionParams.safeParse({
      tradeId: getTradeId(req),
    });
    const parsed = RecordBtc15ExecutionBody.safeParse(req.body);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const input = parsed.data;
    if (
      !Number.isSafeInteger(input.quantity) ||
      !Number.isSafeInteger(input.entryPriceCents) ||
      (input.feesCents != null && !Number.isSafeInteger(input.feesCents))
    ) {
      res.status(400).json({ error: "Quantity, entry price, and fees must be whole cents/contracts." });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [trade] = await tx
        .select()
        .from(btc15TradesTable)
        .where(
          and(
            eq(btc15TradesTable.userId, req.userId!),
            eq(btc15TradesTable.tradeId, params.data.tradeId),
          ),
        )
        .limit(1)
        .for("update");
      if (!trade) return "missing" as const;

      const [existingEvent] = await tx
        .insert(btc15LedgerEventsTable)
        .values({
          userId: req.userId!,
          tradeId: trade.tradeId,
          marketTicker: trade.marketTicker,
          eventType: "execution",
          eventKey: `execution:${trade.tradeId}:${input.eventId}`,
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          payload: {
            mode: "paper",
            side: input.side,
            quantity: input.quantity,
            entryPriceCents: input.entryPriceCents,
            feesCents: input.feesCents ?? 0,
          },
          occurredAt: eventOccurredAt(input.occurredAt),
        })
        .onConflictDoNothing()
        .returning();
      if (!existingEvent) return "duplicate" as const;
      if (
        trade.settledAt ||
        trade.positionSide ||
        trade.decisionSide === "NO_DECISION" ||
        trade.decisionSide === "AT_STRIKE"
      ) {
        throw new Error("BTC15_EXECUTION_NOT_ALLOWED");
      }

      const otherTrades = await tx
        .select()
        .from(btc15TradesTable)
        .where(eq(btc15TradesTable.userId, req.userId!));
      const hardStop = deriveBtc15HardStop(
        otherTrades.map(toSettlementTrade),
      );
      if (hardStop.active) throw new Error("BTC15_HARD_STOP_ACTIVE");

      await tx
        .update(btc15TradesTable)
        .set({
          state: "executed",
          mode: "paper",
          positionSide: input.side,
          quantity: input.quantity,
          entryPriceCents: input.entryPriceCents,
          feesCents: input.feesCents ?? 0,
          updatedAt: new Date(),
        })
        .where(eq(btc15TradesTable.id, trade.id));
      await tx.insert(activityEventsTable).values({
        userId: req.userId!,
        eventType: "btc15.execution-recorded",
        entityType: "btc15-trade",
        entityId: trade.tradeId,
        summary: `Recorded paper execution for ${trade.marketTicker}`,
        details: {
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          side: input.side,
          quantity: input.quantity,
          entryPriceCents: input.entryPriceCents,
          feesCents: input.feesCents ?? 0,
        },
      });
      return "saved" as const;
    }).catch((error: unknown) => {
      if (error instanceof Error && error.message === "BTC15_HARD_STOP_ACTIVE") {
        return "hard-stop" as const;
      }
      if (error instanceof Error && error.message === "BTC15_EXECUTION_NOT_ALLOWED") {
        return "not-allowed" as const;
      }
      throw error;
    });

    if (result === "missing") {
      res.status(404).json({ error: "Trade identity not found." });
      return;
    }
    if (result === "hard-stop") {
      res.status(409).json({ error: "Paper execution is blocked by the active hard-stop." });
      return;
    }
    if (result === "not-allowed") {
      res.status(409).json({ error: "This trade is settled, already executed, or has no directional decision." });
      return;
    }
    const snapshot = await ledgerSnapshot(req.userId!);
    res.json(RecordBtc15ExecutionResponse.parse(snapshot));
  },
);

router.post(
  "/btc15/trades/:tradeId/hard-stop",
  async (req, res): Promise<void> => {
    const params = RecordBtc15HardStopParams.safeParse({
      tradeId: getTradeId(req),
    });
    const parsed = RecordBtc15HardStopBody.safeParse(req.body);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    if (
      parsed.data.maxAdverseCents != null &&
      !Number.isSafeInteger(parsed.data.maxAdverseCents)
    ) {
      res.status(400).json({ error: "Max adverse value must be whole cents." });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [trade] = await tx
        .select()
        .from(btc15TradesTable)
        .where(
          and(
            eq(btc15TradesTable.userId, req.userId!),
            eq(btc15TradesTable.tradeId, params.data.tradeId),
          ),
        )
        .limit(1)
        .for("update");
      if (!trade) return "missing" as const;
      if (trade.settledAt) return "settled" as const;

      const input = parsed.data;
      const [event] = await tx
        .insert(btc15LedgerEventsTable)
        .values({
          userId: req.userId!,
          tradeId: trade.tradeId,
          marketTicker: trade.marketTicker,
          eventType: "hard-stop",
          eventKey: `hard-stop:${trade.tradeId}:${input.eventId}`,
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          payload: {
            reason: input.reason,
            maxAdverseCents: input.maxAdverseCents ?? null,
          },
          occurredAt: eventOccurredAt(input.occurredAt),
        })
        .onConflictDoNothing()
        .returning();
      if (!event) return "duplicate" as const;

      await tx
        .update(btc15TradesTable)
        .set({
          state: "hard-stopped",
          hardStopAt: trade.hardStopAt ?? event.occurredAt,
          maxAdverseCents:
            input.maxAdverseCents == null
              ? trade.maxAdverseCents
              : sql<number>`GREATEST(COALESCE(${btc15TradesTable.maxAdverseCents}, 0), ${input.maxAdverseCents})`,
          updatedAt: new Date(),
        })
        .where(eq(btc15TradesTable.id, trade.id));
      await tx.insert(activityEventsTable).values({
        userId: req.userId!,
        eventType: "btc15.hard-stop-recorded",
        entityType: "btc15-trade",
        entityId: trade.tradeId,
        summary: `Hard-stop recorded for ${trade.marketTicker}`,
        details: {
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          reason: input.reason,
          maxAdverseCents: input.maxAdverseCents ?? null,
        },
      });
      return "saved" as const;
    });

    if (result === "missing") {
      res.status(404).json({ error: "Trade identity not found." });
      return;
    }
    if (result === "settled") {
      res.status(409).json({ error: "A settled trade cannot receive a hard-stop event." });
      return;
    }
    const snapshot = await ledgerSnapshot(req.userId!);
    res.json(RecordBtc15HardStopResponse.parse(snapshot));
  },
);

router.post(
  "/btc15/trades/:tradeId/risk",
  async (req, res): Promise<void> => {
    const params = RecordBtc15RiskParams.safeParse({
      tradeId: getTradeId(req),
    });
    const parsed = RecordBtc15RiskBody.safeParse(req.body);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    if (!Number.isSafeInteger(parsed.data.maxAdverseCents)) {
      res.status(400).json({ error: "Max adverse value must be whole cents." });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [trade] = await tx
        .select()
        .from(btc15TradesTable)
        .where(
          and(
            eq(btc15TradesTable.userId, req.userId!),
            eq(btc15TradesTable.tradeId, params.data.tradeId),
          ),
        )
        .limit(1)
        .for("update");
      if (!trade) return "missing" as const;
      if (trade.settledAt) return "settled" as const;

      const input = parsed.data;
      const [event] = await tx
        .insert(btc15LedgerEventsTable)
        .values({
          userId: req.userId!,
          tradeId: trade.tradeId,
          marketTicker: trade.marketTicker,
          eventType: "max-adverse",
          eventKey: `max-adverse:${trade.tradeId}:${input.eventId}`,
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          payload: { maxAdverseCents: input.maxAdverseCents },
          occurredAt: eventOccurredAt(input.occurredAt),
        })
        .onConflictDoNothing()
        .returning();
      if (!event) return "duplicate" as const;

      await tx
        .update(btc15TradesTable)
        .set({
          maxAdverseCents: sql<number>`GREATEST(COALESCE(${btc15TradesTable.maxAdverseCents}, 0), ${input.maxAdverseCents})`,
          updatedAt: new Date(),
        })
        .where(eq(btc15TradesTable.id, trade.id));
      await tx.insert(activityEventsTable).values({
        userId: req.userId!,
        eventType: "btc15.max-adverse-recorded",
        entityType: "btc15-trade",
        entityId: trade.tradeId,
        summary: `Updated max adverse for ${trade.marketTicker}`,
        details: {
          source: input.source,
          sourceReference: input.sourceReference ?? null,
          maxAdverseCents: input.maxAdverseCents,
        },
      });
      return "saved" as const;
    });

    if (result === "missing") {
      res.status(404).json({ error: "Trade identity not found." });
      return;
    }
    if (result === "settled") {
      res.status(409).json({ error: "A settled trade cannot receive risk updates." });
      return;
    }
    const snapshot = await ledgerSnapshot(req.userId!);
    res.json(RecordBtc15RiskResponse.parse(snapshot));
  },
);

router.post("/btc15/settlements", async (req, res): Promise<void> => {
  const parsed = IngestBtc15SettlementBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!isBtc15Ticker(parsed.data.marketTicker)) {
    res.status(400).json({ error: "Settlement ticker must belong to KXBTC15M." });
    return;
  }
  const payoutCents =
    parsed.data.payoutCents ??
    (parsed.data.outcome === "YES" ? 100 : parsed.data.outcome === "NO" ? 0 : 50);
  if (
    !Number.isSafeInteger(payoutCents) ||
    (parsed.data.outcome === "YES" && payoutCents !== 100) ||
    (parsed.data.outcome === "NO" && payoutCents !== 0)
  ) {
    res.status(400).json({ error: "Settlement payout must match the binary outcome." });
    return;
  }

  const input = parsed.data;
  const result = await recordBtc15Settlement({
    userId: req.userId!,
    settlementId: input.settlementId,
    marketTicker: input.marketTicker,
    outcome: input.outcome,
    payoutCents,
    source: input.source,
    sourceReference: input.sourceReference ?? null,
    occurredAt: eventOccurredAt(input.occurredAt),
    rawPayload: {
      settlementId: input.settlementId,
      marketTicker: input.marketTicker,
      outcome: input.outcome,
      payoutCents,
    },
  });
  if (result.status === "missing") {
    res.status(404).json({ error: "No BTC15 trade or decision exists for this market." });
    return;
  }
  if (result.status === "conflict") {
    res.status(409).json({ error: "This market already has a different settlement result." });
    return;
  }
  const snapshot = await ledgerSnapshot(req.userId!);
  res.json(IngestBtc15SettlementResponse.parse(snapshot));
});

export default router;
