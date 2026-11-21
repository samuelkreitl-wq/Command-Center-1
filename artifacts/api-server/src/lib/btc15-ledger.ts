export type Btc15DataStatus = "LIVE" | "STALE" | "NO_DATA";
export type Btc15DecisionSide = "UP" | "DOWN" | "AT_STRIKE" | "NO_DECISION";
export type Btc15SettlementOutcome = "YES" | "NO" | "VOID";
export type Btc15PositionSide = "YES" | "NO";

export type Btc15Decision = {
  side: Btc15DecisionSide;
  reason: string;
  evidence: {
    oneMinRoc: number;
    averageVolatility: number;
    ratio: number;
    energy: boolean;
    direction: "UP" | "DOWN" | "FLAT";
    tag: "CONFIRM" | "CONFLICT" | "NEUTRAL";
  } | null;
};

export function evaluateBtc15Decision(input: {
  dataStatus: Btc15DataStatus;
  btcLast: number;
  activeStrike: number;
  closes: number[];
  momentumThreshold?: number;
}): Btc15Decision {
  if (input.dataStatus !== "LIVE") {
    return {
      side: "NO_DECISION",
      reason: `data_status=${input.dataStatus}, no call`,
      evidence: null,
    };
  }

  const side: Btc15DecisionSide =
    input.btcLast > input.activeStrike
      ? "UP"
      : input.btcLast < input.activeStrike
        ? "DOWN"
        : "AT_STRIKE";
  const window = input.closes.slice(-15);
  const oneMinRoc =
    window.length < 2 ? 0 : window[window.length - 1] - window[window.length - 2];
  const moves = window.slice(1).map((close, index) => Math.abs(close - window[index]));
  const averageVolatility = moves.length
    ? moves.reduce((sum, move) => sum + move, 0) / moves.length
    : 0;
  const ratio = averageVolatility > 0 ? Math.abs(oneMinRoc) / averageVolatility : 0;
  const energy = ratio > (input.momentumThreshold ?? 0.5);
  const direction = oneMinRoc > 0 ? "UP" : oneMinRoc < 0 ? "DOWN" : "FLAT";
  const tag =
    side === "AT_STRIKE" || direction === "FLAT" || !energy
      ? "NEUTRAL"
      : direction === side
        ? "CONFIRM"
        : "CONFLICT";

  return {
    side,
    reason: `btc_last=${input.btcLast} vs strike=${input.activeStrike} -> ${side}; momentum ${direction} ratio=${ratio.toFixed(2)} -> ${tag}`,
    evidence: {
      oneMinRoc,
      averageVolatility,
      ratio,
      energy,
      direction,
      tag,
    },
  };
}

export function calculateBtc15RealizedPnlCents(input: {
  side: Btc15PositionSide;
  quantity: number;
  entryPriceCents: number;
  payoutCents: number;
  feesCents?: number;
}): number {
  const grossPayout =
    input.side === "YES" ? input.payoutCents : 100 - input.payoutCents;
  return (
    (grossPayout - input.entryPriceCents) * input.quantity -
    (input.feesCents ?? 0)
  );
}

export type SettlementTrade = {
  tradeId: string;
  marketTicker: string;
  decisionSide: Btc15DecisionSide;
  positionSide: Btc15PositionSide | null;
  quantity: number | null;
  entryPriceCents: number | null;
  feesCents: number;
  maxAdverseCents: number | null;
  settlementId: string | null;
  settlementOutcome: Btc15SettlementOutcome | null;
  payoutCents: number | null;
  decisionHit: boolean | null;
  realizedPnlCents: number | null;
  settledAt: Date | null;
  decisionOccurredAt: Date;
};

export function decisionHitForOutcome(
  side: Btc15DecisionSide,
  outcome: Btc15SettlementOutcome,
): boolean | null {
  if (outcome === "VOID") return null;
  if (side === "UP") return outcome === "YES";
  if (side === "DOWN") return outcome === "NO";
  return null;
}

export function applyBtc15SettlementOnce<T extends SettlementTrade>(
  trades: T[],
  settlement: {
    settlementId: string;
    marketTicker: string;
    outcome: Btc15SettlementOutcome;
    payoutCents: number;
    settledAt: Date;
  },
): { status: "applied" | "duplicate" | "conflict" | "missing"; trades: T[] } {
  const matching = trades.filter(
    (trade) => trade.marketTicker === settlement.marketTicker,
  );
  if (matching.length === 0) return { status: "missing", trades };

  const previous = matching.find((trade) => trade.settledAt !== null);
  if (previous) {
    return {
      status:
        previous.settlementId === settlement.settlementId &&
        previous.settlementOutcome === settlement.outcome &&
        previous.payoutCents === settlement.payoutCents
          ? "duplicate"
          : "conflict",
      trades,
    };
  }

  const updated = trades.map((trade) => {
    if (trade.marketTicker !== settlement.marketTicker) return trade;
    const realizedPnlCents =
      trade.positionSide && trade.quantity != null && trade.entryPriceCents != null
        ? calculateBtc15RealizedPnlCents({
            side: trade.positionSide,
            quantity: trade.quantity,
            entryPriceCents: trade.entryPriceCents,
            payoutCents: settlement.payoutCents,
            feesCents: trade.feesCents,
          })
        : null;
    return {
      ...trade,
      settlementId: settlement.settlementId,
      settlementOutcome: settlement.outcome,
      payoutCents: settlement.payoutCents,
      decisionHit: decisionHitForOutcome(
        trade.decisionSide,
        settlement.outcome,
      ),
      realizedPnlCents,
      settledAt: settlement.settledAt,
    };
  });
  return { status: "applied", trades: updated };
}

export function deriveBtc15Evidence(
  trades: SettlementTrade[],
  target = 20,
) {
  const firstDecisionByMarket = new Map<string, SettlementTrade>();
  for (const trade of [...trades].sort(
    (left, right) =>
      left.decisionOccurredAt.getTime() - right.decisionOccurredAt.getTime(),
  )) {
    if (trade.decisionSide !== "UP" && trade.decisionSide !== "DOWN") continue;
    if (!firstDecisionByMarket.has(trade.marketTicker)) {
      firstDecisionByMarket.set(trade.marketTicker, trade);
    }
  }

  const decisions = [...firstDecisionByMarket.values()];
  const settled = decisions.filter(
    (trade) => trade.settledAt && trade.decisionHit != null,
  );
  const pendingMarkets = decisions.filter(
    (trade) =>
      !trade.settledAt &&
      (trade.decisionSide === "UP" || trade.decisionSide === "DOWN"),
  ).length;
  const settledMarkets = settled.length;
  const wins = settled.filter((trade) => trade.decisionHit).length;
  let reason: string;
  if (settledMarkets === 0 && decisions.length === 0) {
    reason =
      "No directional decisions are recorded yet; stale, missing, and at-strike calls do not count.";
  } else if (settledMarkets === 0) {
    reason = `Evidence is zero: ${pendingMarkets} decision market${pendingMarkets === 1 ? "" : "s"} still need settlement.`;
  } else if (settledMarkets < target) {
    reason = `${settledMarkets} of ${target} settled decision markets recorded; ${pendingMarkets} still need settlement.`;
  } else {
    reason = `Evidence target reached: ${settledMarkets} settled decision markets.`;
  }

  return {
    settledMarkets,
    target,
    pendingMarkets,
    wins,
    complete: settledMarkets >= target,
    winRate:
      settledMarkets === 0
        ? "—"
        : `${((wins / settledMarkets) * 100).toFixed(1)}%`,
    reason,
  };
}

export function deriveBtc15HardStop(
  trades: Array<Pick<SettlementTrade, "settledAt" | "decisionHit" | "marketTicker">>,
  now = new Date(),
  cooldownMs = 15 * 60 * 1000,
) {
  const settled = trades
    .filter((trade) => trade.settledAt && trade.decisionHit != null)
    .sort(
      (left, right) =>
        right.settledAt!.getTime() - left.settledAt!.getTime(),
    );
  const last = settled[0];
  if (!last) return { active: false, until: null, reason: "No settled decisions" };
  if (last.decisionHit) {
    return { active: false, until: null, reason: "Last settle was a hit" };
  }

  const until = new Date(last.settledAt!.getTime() + cooldownMs);
  return now < until
    ? {
        active: true,
        until,
        reason: `Hard-stop after miss on ${last.marketTicker}`,
      }
    : {
        active: false,
        until: null,
        reason: "Cooldown elapsed after miss",
      };
}
