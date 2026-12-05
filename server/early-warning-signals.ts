/**
 * Crash / recovery early-warning signals: pure functions only (no I/O).
 *
 * Every score here is a HEURISTIC POINT SCORE (0–100), not a probability. It has not been
 * calibrated; the backtest sample is far too small for calibration. Missing or stale inputs are
 * reported as "unavailable" and never counted as zero evidence of safety.
 *
 * The same `evaluate` runs live and in the backtest. The backtest only passes data that was
 * observable at the evaluation time (see early-warning-backtest.ts).
 */

export const RECOVERY_TARGET_USD = 65_000;
export const WATCH_THRESHOLD = 30;
export const WARNING_THRESHOLD = 60;
/** A crash warning only clears once the score falls below this (hysteresis). */
export const WARNING_EXIT_THRESHOLD = 45;
/** Once in a crash state, keep crash-risk watch while the score is at least this... */
export const WATCH_EXIT_THRESHOLD = 20;
/** ...or until this long has passed since the score was last at watch level. Stops watch/recovery flicker. */
export const CRASH_COOLDOWN_MS = 3 * 3600_000;
/** Recovery watch stays available this long after the last crash-side alert. */
export const RECOVERY_WINDOW_MS = 7 * 24 * 3600_000;

const HOUR = 3600_000;

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
export type Point = { t: number; v: number };

export type Headline = {
  id: string;
  outlet: string;
  kind: "media" | "primary";
  title: string;
  link: string;
  publishedAt: string | null;
  firstSeenAt: string;
};

export type EwInputs = {
  /** Evaluation time (ms). */
  at: number;
  /** Hourly BTC-USD candles, ascending. Live may include the forming hour; backtest is closed bars only. */
  candles: Candle[] | null;
  candleSource: string | null;
  /** Independent spot quotes for a cross-check. */
  spot: Array<{ source: string; price: number }>;
  /** Deribit BTC volatility index (DVOL), hourly closes stamped at bar close. */
  dvol: Point[] | null;
  /** OKX BTC-USDT-SWAP open interest in USD, hourly. */
  openInterest: Point[] | null;
  /** OKX funding (realized rate per 8h), stamped at funding time. */
  funding: Point[] | null;
  /** OKX published liquidation orders, last 60 minutes. Single venue only. */
  liquidations: { longUsd: number; shortUsd: number; orders: number; truncated: boolean } | null;
  /** Live order book: Coinbase L1 spread and Kraken depth within 1% of mid. */
  book: { spreadBps: number | null; depthUsd1pct: number | null } | null;
  /** Median depth from this monitor's own snapshots in the past 24h (null while baseline builds). */
  depthBaselineUsd: number | null;
  news: { headlines: Headline[]; feedsOk: number; feedsTotal: number } | null;
  etf: { date: string; totalUsdMillions: number } | null;
  fearGreed: { value: number; date: string } | null;
  /** Ids of inputs that are not available for this run, with the reason shown to the user. */
  unavailable: Record<string, string>;
};

export type ComponentStatus = "triggered" | "clear" | "unavailable";

export type Component = {
  id: string;
  label: string;
  side: "crash" | "recovery";
  status: ComponentStatus;
  points: number;
  maxPoints: number;
  value: string | null;
  rule: string;
  evidence?: string;
};

export type EwState = "unknown" | "normal" | "crash-risk-watch" | "crash-warning" | "recovery-watch";

export type MonitorMemory = {
  state: EwState;
  /** Last time a crash-side state (watch or warning) was active. */
  lastCrashAlertAt: number | null;
  /** Last time the crash score itself was at or above the watch threshold. */
  lastHighScoreAt: number | null;
  /** First time the current crash episode was flagged. */
  episodeStartAt: number | null;
  /** Lowest low of the 72h before the episode started: the level that broke. */
  breakdownLevel: number | null;
  /** Lowest low since the episode started. */
  crashLow: number | null;
  crashLowAt: number | null;
  /** Highest DVOL seen during the episode. */
  dvolPeak: number | null;
  /** Highest price seen since the crash low (for the $65k tracker). */
  highSinceLow: number | null;
  targetReachedAt: number | null;
};

export const EMPTY_MEMORY: MonitorMemory = {
  state: "normal",
  lastCrashAlertAt: null,
  lastHighScoreAt: null,
  episodeStartAt: null,
  breakdownLevel: null,
  crashLow: null,
  crashLowAt: null,
  dvolPeak: null,
  highSinceLow: null,
  targetReachedAt: null,
};

export type Swing = { t: number; price: number };

export type Structure = {
  basis: string;
  swingLows: Swing[];
  swingHighs: Swing[];
  higherLow: boolean | null;
  higherHigh: boolean | null;
  lowerLow: boolean | null;
  lowerHigh: boolean | null;
  higherLowSinceCrashLow: boolean | null;
  summary: string;
};

export type Level = {
  kind: "reclaim" | "retest" | "breakdown";
  price: number;
  label: string;
  status: "above" | "below" | "reclaimed" | "testing";
};

export type TargetTracker = {
  label: string;
  target: number;
  price: number | null;
  remainingPct: number | null;
  highSinceLow: number | null;
  progressPct: number | null;
  reached: boolean;
  reachedAt: string | null;
  levelsBetween: number[];
  note: string;
};

export type Assessment = {
  at: string;
  state: EwState;
  stateLabel: string;
  crashScore: number | null;
  recoveryScore: number | null;
  scoreKind: "heuristic points (0–100), not a probability";
  price: number | null;
  priceSource: string | null;
  priceCrossCheck: string | null;
  metrics: {
    r1: number | null;
    r4: number | null;
    r24: number | null;
    z4: number | null;
    relVolume4h: number | null;
    drawdownFrom7dHigh: number | null;
    high7d: number | null;
  };
  coverage: { available: number; total: number; missing: Array<{ id: string; reason: string }> };
  components: Component[];
  /** Crash-side evidence that scored points. */
  triggers: string[];
  /** Recovery-side evidence that scored points. */
  recoveryTriggers: string[];
  structure: Structure;
  levels: Level[];
  target: TargetTracker;
  memory: MonitorMemory;
};

const STATE_LABEL: Record<EwState, string> = {
  unknown: "Unknown — price data unavailable",
  normal: "Normal",
  "crash-risk-watch": "Crash-risk watch",
  "crash-warning": "Crash warning",
  "recovery-watch": "Recovery watch",
};

const pct = (value: number) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(2)}%`;
const usd = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/** Last point at or before `t`. */
function valueAtOrBefore(points: Point[], t: number): Point | null {
  let found: Point | null = null;
  for (const point of points) {
    if (point.t <= t) found = point;
    else break;
  }
  return found;
}

/** Aggregate hourly candles into UTC-aligned 4h bars. A bar is complete when all 4 hours are present. */
export function toFourHour(candles: Candle[]): Array<Candle & { complete: boolean }> {
  const buckets = new Map<number, Candle[]>();
  for (const candle of candles) {
    const key = Math.floor(candle.t / (4 * HOUR)) * 4 * HOUR;
    const list = buckets.get(key) ?? [];
    list.push(candle);
    buckets.set(key, list);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([t, list]) => ({
    t,
    o: list[0].o,
    h: Math.max(...list.map((c) => c.h)),
    l: Math.min(...list.map((c) => c.l)),
    c: list[list.length - 1].c,
    v: list.reduce((sum, c) => sum + c.v, 0),
    complete: list.length === 4,
  }));
}

/** Swing points on complete 4h bars: a bar whose low (high) is below (above) both neighbours. */
export function analyzeStructure(candles: Candle[], crashLowAt: number | null): Structure {
  const bars = toFourHour(candles.slice(-14 * 24)).filter((bar) => bar.complete);
  const swingLows: Swing[] = [];
  const swingHighs: Swing[] = [];
  for (let i = 1; i < bars.length - 1; i++) {
    if (bars[i].l < bars[i - 1].l && bars[i].l < bars[i + 1].l) swingLows.push({ t: bars[i].t, price: bars[i].l });
    if (bars[i].h > bars[i - 1].h && bars[i].h > bars[i + 1].h) swingHighs.push({ t: bars[i].t, price: bars[i].h });
  }
  const lastTwo = (list: Swing[]) => list.length >= 2 ? [list[list.length - 2], list[list.length - 1]] as const : null;
  const lows = lastTwo(swingLows);
  const highs = lastTwo(swingHighs);
  const higherLow = lows ? lows[1].price > lows[0].price : null;
  const higherHigh = highs ? highs[1].price > highs[0].price : null;
  const afterLow = crashLowAt === null ? [] : swingLows.filter((swing) => swing.t > crashLowAt);
  const crashLowBar = crashLowAt === null ? null : swingLows.find((swing) => swing.t <= crashLowAt && swing.t + 4 * HOUR > crashLowAt);
  const higherLowSinceCrashLow = crashLowAt === null ? null : afterLow.length > 0 && afterLow.every((swing) => swing.price > (crashLowBar?.price ?? -Infinity));
  const parts: string[] = [];
  if (higherLow === null) parts.push("not enough 4h swing lows yet");
  else parts.push(higherLow ? "higher low" : "lower low");
  if (higherHigh === null) parts.push("not enough 4h swing highs yet");
  else parts.push(higherHigh ? "higher high" : "lower high");
  return {
    basis: "Complete UTC 4-hour bars, last 14 days; a swing needs one bar on each side.",
    swingLows: swingLows.slice(-4),
    swingHighs: swingHighs.slice(-4),
    higherLow,
    higherHigh,
    lowerLow: higherLow === null ? null : !higherLow,
    lowerHigh: higherHigh === null ? null : !higherHigh,
    higherLowSinceCrashLow,
    summary: parts.join(" · "),
  };
}

type Ctx = { push: (component: Component) => void; unavailable: (id: string) => string | undefined };

function component(
  ctx: Ctx,
  base: Omit<Component, "status" | "points" | "value"> & { value: string | null },
  available: boolean,
  points: number,
  evidence?: string,
) {
  const missing = ctx.unavailable(base.id);
  if (!available || missing) {
    ctx.push({ ...base, status: "unavailable", points: 0, value: null, evidence: missing ?? "Input not available for this check." });
    return;
  }
  ctx.push({ ...base, status: points > 0 ? "triggered" : "clear", points, evidence: points > 0 ? evidence : undefined });
}

export function evaluate(inputs: EwInputs, previous: MonitorMemory = EMPTY_MEMORY): Assessment {
  const at = inputs.at;
  const components: Component[] = [];
  const unavailableMap = { ...inputs.unavailable };
  const ctx: Ctx = {
    push: (item) => components.push(item),
    unavailable: (id) => unavailableMap[id],
  };
  const candles = inputs.candles && inputs.candles.length ? inputs.candles : null;
  const n = candles?.length ?? 0;

  // ---- price features --------------------------------------------------------------------
  const last = candles ? candles[n - 1] : null;
  const krakenSpot = inputs.spot.find((quote) => /kraken/i.test(quote.source));
  const price = last ? last.c : null;
  const priceSource = last ? inputs.candleSource : null;
  let priceCrossCheck: string | null = null;
  if (price !== null && inputs.spot.length) {
    const diffs = inputs.spot.map((quote) => `${quote.source} ${usd(quote.price)} (${pct(quote.price / price - 1)})`);
    priceCrossCheck = diffs.join(" · ");
  }
  const closeAgo = (hours: number) => (candles && n > hours ? candles[n - 1 - hours].c : null);
  const ret = (hours: number) => {
    const past = closeAgo(hours);
    return price !== null && past ? price / past - 1 : null;
  };
  const r1 = ret(1);
  const r4 = ret(4);
  const r24 = ret(24);
  let z4: number | null = null;
  let relVolume4h: number | null = null;
  let high7d: number | null = null;
  if (candles && n >= 52) {
    const history = candles.slice(Math.max(0, n - 4 - 168), n - 4);
    const logReturns = history.slice(1).map((candle, i) => Math.log(candle.c / history[i].c));
    const sigma = stdev(logReturns);
    if (sigma && r4 !== null) z4 = Math.log(1 + r4) / (sigma * 2);
    const blocks: number[] = [];
    for (let end = history.length; end - 4 >= 0; end -= 4) {
      blocks.push(history.slice(end - 4, end).reduce((sum, c) => sum + c.v, 0));
    }
    const baseline = median(blocks);
    const recent = candles.slice(-4).reduce((sum, c) => sum + c.v, 0);
    if (baseline && baseline > 0) relVolume4h = recent / baseline;
    high7d = Math.max(...candles.slice(-168).map((c) => c.h));
  }
  const drawdownFrom7dHigh = high7d && price !== null ? price / high7d - 1 : null;
  const priceReady = price !== null && z4 !== null;
  if (!candles) unavailableMap["price-shock-4h"] ??= "No hourly price candles from any source.";
  else if (n < 52) unavailableMap["price-shock-4h"] ??= `Only ${n} hourly candles; at least 52 are needed for a volatility baseline.`;

  // ---- crash-side components -------------------------------------------------------------
  const shockPoints = !priceReady || r4 === null || z4 === null ? 0 : r4 <= -0.06 ? 35 : r4 <= -0.03 && z4 <= -2.5 ? 25 : 0;
  component(ctx, {
    id: "price-shock-4h", label: "4-hour price shock", side: "crash", maxPoints: 35,
    value: r4 !== null && z4 !== null ? `${pct(r4)} (z ${z4.toFixed(1)})` : null,
    rule: "−3% in 4h and at least 2.5 standard deviations below normal → 25; −6% or worse → 35.",
  }, priceReady, shockPoints, r4 !== null ? `BTC moved ${pct(r4)} over 4 hours, ${Math.abs(z4 ?? 0).toFixed(1)}× its usual 4-hour move.` : undefined);

  component(ctx, {
    id: "price-shock-1h", label: "1-hour drop", side: "crash", maxPoints: 10,
    value: r1 !== null ? pct(r1) : null, rule: "−2% or worse in the last hour → 10.",
  }, r1 !== null, r1 !== null && r1 <= -0.02 ? 10 : 0, r1 !== null ? `Last hour ${pct(r1)}.` : undefined);

  component(ctx, {
    id: "drawdown-24h", label: "24-hour drop", side: "crash", maxPoints: 10,
    value: r24 !== null ? pct(r24) : null, rule: "−7% or worse over 24h → 10.",
  }, r24 !== null, r24 !== null && r24 <= -0.07 ? 10 : 0, r24 !== null ? `24-hour change ${pct(r24)}.` : undefined);

  const volPoints = relVolume4h === null || r4 === null || r4 >= 0 ? 0 : relVolume4h >= 5 ? 15 : relVolume4h >= 3 ? 10 : 0;
  component(ctx, {
    id: "relative-volume", label: "Selling volume vs normal", side: "crash", maxPoints: 15,
    value: relVolume4h !== null ? `${relVolume4h.toFixed(1)}× normal` : null,
    rule: "Price falling with 4h volume ≥3× the 7-day median → 10; ≥5× → 15.",
  }, relVolume4h !== null, volPoints, relVolume4h !== null ? `4-hour volume ${relVolume4h.toFixed(1)}× the 7-day median while price fell.` : undefined);

  // Volatility index
  const dvolNow = inputs.dvol?.length ? inputs.dvol[inputs.dvol.length - 1] : null;
  const dvolDayAgo = inputs.dvol && dvolNow ? valueAtOrBefore(inputs.dvol, dvolNow.t - 24 * HOUR) : null;
  const dvolJump = dvolNow && dvolDayAgo ? dvolNow.v - dvolDayAgo.v : null;
  component(ctx, {
    id: "volatility-jump", label: "Options volatility jump (DVOL)", side: "crash", maxPoints: 15,
    value: dvolNow ? `${dvolNow.v.toFixed(1)}${dvolJump !== null ? ` (${dvolJump >= 0 ? "+" : ""}${dvolJump.toFixed(1)} in 24h)` : ""}` : null,
    rule: "Deribit DVOL up ≥8 points in 24h → 10; ≥15 → 15.",
  }, dvolJump !== null, dvolJump === null ? 0 : dvolJump >= 15 ? 15 : dvolJump >= 8 ? 10 : 0, dvolJump !== null ? `DVOL rose ${dvolJump.toFixed(1)} points in 24h to ${dvolNow!.v.toFixed(1)}.` : undefined);

  // Open interest and funding
  const oiNow = inputs.openInterest?.length ? inputs.openInterest[inputs.openInterest.length - 1] : null;
  const oi4 = inputs.openInterest && oiNow ? valueAtOrBefore(inputs.openInterest, oiNow.t - 4 * HOUR) : null;
  const oi24 = inputs.openInterest && oiNow ? valueAtOrBefore(inputs.openInterest, oiNow.t - 24 * HOUR) : null;
  const oiChange4 = oiNow && oi4 && oi4.v > 0 ? oiNow.v / oi4.v - 1 : null;
  const oiChange24 = oiNow && oi24 && oi24.v > 0 ? oiNow.v / oi24.v - 1 : null;
  component(ctx, {
    id: "oi-unwind", label: "Leverage unwind (open interest)", side: "crash", maxPoints: 10,
    value: oiChange4 !== null ? `${pct(oiChange4)} in 4h` : null,
    rule: "OKX open interest down ≥3% in 4h while price falls → 10.",
  }, oiChange4 !== null && r4 !== null, oiChange4 !== null && r4 !== null && oiChange4 <= -0.03 && r4 < 0 ? 10 : 0,
  oiChange4 !== null ? `Open interest ${pct(oiChange4)} in 4h as price fell: positions being forced or closed.` : undefined);

  const fundingNow = inputs.funding?.length ? inputs.funding[inputs.funding.length - 1] : null;
  const buildup = (oiChange24 !== null && fundingNow && oiChange24 >= 0.08 && fundingNow.v >= 0.0003)
    || (fundingNow && fundingNow.v >= 0.0005);
  component(ctx, {
    id: "leverage-buildup", label: "Leverage build-up (funding + OI)", side: "crash", maxPoints: 10,
    value: fundingNow ? `funding ${(fundingNow.v * 100).toFixed(4)}%/8h${oiChange24 !== null ? `, OI ${pct(oiChange24)} 24h` : ""}` : null,
    rule: "Funding ≥0.05%/8h, or ≥0.03% with OI up ≥8% in 24h → 10 (crowded longs).",
  }, fundingNow !== null, buildup ? 10 : 0, fundingNow ? `Funding ${(fundingNow.v * 100).toFixed(4)}% per 8h with OI ${oiChange24 !== null ? pct(oiChange24) : "n/a"} in 24h.` : undefined);

  const liq = inputs.liquidations;
  component(ctx, {
    id: "liquidations", label: "Long liquidations (OKX only)", side: "crash", maxPoints: 10,
    value: liq ? `${usd(liq.longUsd)} longs / ${usd(liq.shortUsd)} shorts, 60 min${liq.truncated ? " (partial list)" : ""}` : null,
    rule: "OKX-published long liquidations ≥$5M in 60 minutes → 10. One venue; not market-wide.",
  }, liq !== null, liq && liq.longUsd >= 5_000_000 ? 10 : 0, liq ? `${usd(liq.longUsd)} of long positions liquidated on OKX in the last hour.` : undefined);

  const book = inputs.book;
  const depthRatio = book?.depthUsd1pct != null && inputs.depthBaselineUsd ? book.depthUsd1pct / inputs.depthBaselineUsd : null;
  const bookAvailable = book !== null && (book.spreadBps !== null || depthRatio !== null);
  if (book && depthRatio === null && !unavailableMap.liquidity && book.spreadBps === null) unavailableMap.liquidity = "Order book unavailable.";
  const liquidityPoints = (book?.spreadBps != null && book.spreadBps >= 3) || (depthRatio !== null && depthRatio < 0.5) ? 10 : 0;
  component(ctx, {
    id: "liquidity", label: "Liquidity / spread", side: "crash", maxPoints: 10,
    value: book ? `spread ${book.spreadBps !== null ? `${book.spreadBps.toFixed(2)} bps` : "n/a"} · depth ±1% ${book.depthUsd1pct !== null ? usd(book.depthUsd1pct) : "n/a"}${depthRatio !== null ? ` (${(depthRatio * 100).toFixed(0)}% of 24h median)` : " (baseline building)"}` : null,
    rule: "Coinbase spread ≥3 bps, or Kraken depth within 1% under half its 24h median → 10.",
  }, bookAvailable, liquidityPoints, "Order book thinned or spread widened.");

  // News
  const news = inputs.news;
  const recent = news ? news.headlines.filter((item) => at - Date.parse(item.publishedAt ?? item.firstSeenAt) <= 6 * HOUR && Date.parse(item.publishedAt ?? item.firstSeenAt) <= at) : [];
  const riskMedia = recent.filter((item) => item.kind === "media" && RISK_TERMS.test(item.title));
  const outlets = new Set(riskMedia.map((item) => item.outlet));
  const primary = recent.filter((item) => item.kind === "primary" && CRYPTO_TERMS.test(item.title));
  component(ctx, {
    id: "news-burst", label: "Risk headlines (trusted media)", side: "crash", maxPoints: 10,
    value: news ? `${riskMedia.length} risk headlines from ${outlets.size} outlets, 6h (${news.feedsOk}/${news.feedsTotal} feeds read)` : null,
    rule: "≥3 distinct risk headlines from ≥2 outlets in 6h → 10. Keyword match, not verified facts.",
  }, news !== null && news.feedsOk > 0, riskMedia.length >= 3 && outlets.size >= 2 ? 10 : 0,
  riskMedia.slice(0, 3).map((item) => `${item.outlet}: “${item.title}”`).join(" · "));
  component(ctx, {
    id: "primary-announcement", label: "Primary announcements (Fed, SEC)", side: "crash", maxPoints: 5,
    value: news ? `${primary.length} crypto-related in 6h` : null,
    rule: "A Federal Reserve or SEC press release mentioning crypto / digital assets in 6h → 5 (needs reading).",
  }, news !== null && news.feedsOk > 0, primary.length ? 5 : 0, primary.slice(0, 2).map((item) => `${item.outlet}: “${item.title}”`).join(" · "));

  const etf = inputs.etf;
  component(ctx, {
    id: "etf-flows", label: "US spot ETF net flows", side: "crash", maxPoints: 5,
    value: etf ? `${etf.totalUsdMillions >= 0 ? "+" : ""}${etf.totalUsdMillions.toFixed(1)}M on ${etf.date}` : null,
    rule: "Latest day net outflow ≤ −$500M → 5.",
  }, etf !== null, etf && etf.totalUsdMillions <= -500 ? 5 : 0, etf ? `ETF net flow ${etf.totalUsdMillions.toFixed(1)}M on ${etf.date}.` : undefined);

  const fg = inputs.fearGreed;
  component(ctx, {
    id: "sentiment-complacency", label: "Sentiment complacency (Fear & Greed)", side: "crash", maxPoints: 5,
    value: fg ? `${fg.value} on ${fg.date}` : null,
    rule: "Fear & Greed ≥75 (extreme greed) → 5. Extreme fear adds nothing here.",
  }, fg !== null, fg && fg.value >= 75 ? 5 : 0, fg ? `Fear & Greed ${fg.value}.` : undefined);

  const crashComponents = components.filter((item) => item.side === "crash");
  const crashScore = price === null ? null : Math.min(100, crashComponents.reduce((sum, item) => sum + item.points, 0));

  // ---- state machine ---------------------------------------------------------------------
  const memory: MonitorMemory = { ...previous };
  let state: EwState;
  if (crashScore === null || price === null || !candles) {
    state = "unknown";
  } else if (crashScore >= WARNING_THRESHOLD || (previous.state === "crash-warning" && crashScore >= WARNING_EXIT_THRESHOLD)) {
    state = "crash-warning";
  } else if (crashScore >= WATCH_THRESHOLD) {
    state = "crash-risk-watch";
  } else if ((previous.state === "crash-risk-watch" || previous.state === "crash-warning")
    && (crashScore >= WATCH_EXIT_THRESHOLD || (previous.lastHighScoreAt !== null && at - previous.lastHighScoreAt < CRASH_COOLDOWN_MS))) {
    // Cooling down: the score dipped, but not for long enough (or not far enough) to call it recovery.
    state = "crash-risk-watch";
  } else if (previous.lastCrashAlertAt !== null && at - previous.lastCrashAlertAt <= RECOVERY_WINDOW_MS) {
    state = "recovery-watch";
  } else {
    state = "normal";
  }

  if (state === "crash-risk-watch" || state === "crash-warning") {
    if (memory.episodeStartAt === null || (memory.lastCrashAlertAt !== null && at - memory.lastCrashAlertAt > RECOVERY_WINDOW_MS)) {
      memory.episodeStartAt = at;
      const before = candles!.filter((c) => c.t >= at - 72 * HOUR && c.t < at - 4 * HOUR);
      memory.breakdownLevel = before.length ? Math.min(...before.map((c) => c.l)) : null;
      memory.crashLow = null;
      memory.crashLowAt = null;
      memory.dvolPeak = null;
      memory.highSinceLow = null;
      memory.targetReachedAt = null;
    }
    memory.lastCrashAlertAt = at;
  }
  if (crashScore !== null && crashScore >= WATCH_THRESHOLD) memory.lastHighScoreAt = at;
  if (state === "normal") {
    memory.episodeStartAt = null;
    memory.breakdownLevel = null;
    memory.crashLow = null;
    memory.crashLowAt = null;
    memory.dvolPeak = null;
    memory.highSinceLow = null;
  }
  if (memory.episodeStartAt !== null && candles) {
    for (const candle of candles) {
      if (candle.t + HOUR <= memory.episodeStartAt - 4 * HOUR) continue;
      if (memory.crashLow === null || candle.l < memory.crashLow) {
        memory.crashLow = candle.l;
        memory.crashLowAt = candle.t;
        memory.highSinceLow = null;
      }
    }
    for (const candle of candles) {
      if (memory.crashLowAt !== null && candle.t > memory.crashLowAt) memory.highSinceLow = Math.max(memory.highSinceLow ?? 0, candle.h);
    }
    if (dvolNow) memory.dvolPeak = Math.max(memory.dvolPeak ?? 0, dvolNow.v);
  }
  memory.state = state;

  const structure = candles ? analyzeStructure(candles, memory.crashLowAt) : {
    basis: "No price data.", swingLows: [], swingHighs: [], higherLow: null, higherHigh: null, lowerLow: null, lowerHigh: null, higherLowSinceCrashLow: null, summary: "unavailable",
  };

  // ---- levels ----------------------------------------------------------------------------
  const levels: Level[] = [];
  const fourHour = candles ? toFourHour(candles).filter((bar) => bar.complete) : [];
  const last4hClose = fourHour.length ? fourHour[fourHour.length - 1].c : null;
  const lastBarAt = fourHour.length ? fourHour[fourHour.length - 1].t : null;
  const levelStatus = (level: number): Level["status"] => {
    if (price === null) return "below";
    if (Math.abs(price / level - 1) <= 0.01) return "testing";
    // "Reclaimed" means price traded below the level during this episode and a later complete 4h bar closed back above it.
    if (last4hClose !== null && last4hClose >= level && memory.crashLow !== null && memory.crashLow < level && lastBarAt !== null && memory.crashLowAt !== null && lastBarAt > memory.crashLowAt) return "reclaimed";
    return price >= level ? "above" : "below";
  };
  if (price !== null) {
    const highsAbove = structure.swingHighs.map((swing) => swing.price).filter((value) => value > price).sort((a, b) => a - b);
    for (const value of highsAbove.slice(0, 2)) levels.push({ kind: "reclaim", price: value, label: "4h swing high to reclaim", status: levelStatus(value) });
    if (memory.episodeStartAt !== null && memory.crashLow !== null) {
      // 4h swing lows that held before the episode and were broken during it: old support to reclaim.
      const broken = structure.swingLows.filter((swing) => swing.t < memory.episodeStartAt! && swing.price > memory.crashLow! && swing.price !== memory.breakdownLevel)
        .map((swing) => swing.price).sort((a, b) => Math.abs(a - price) - Math.abs(b - price)).slice(0, 2);
      for (const value of broken) levels.push({ kind: "reclaim", price: value, label: "Broken 4h swing low (old support to reclaim)", status: levelStatus(value) });
    }
    if (memory.breakdownLevel !== null) levels.push({ kind: "breakdown", price: memory.breakdownLevel, label: "Breakdown level (72h low before the first alert)", status: levelStatus(memory.breakdownLevel) });
    const lowsBelow = structure.swingLows.map((swing) => swing.price).filter((value) => value < price).sort((a, b) => b - a);
    if (lowsBelow.length) levels.push({ kind: "retest", price: lowsBelow[0], label: "Nearest 4h swing low (support to hold)", status: levelStatus(lowsBelow[0]) });
    if (memory.crashLow !== null) levels.push({ kind: "retest", price: memory.crashLow, label: "Crash low (a break below = new low)", status: levelStatus(memory.crashLow) });
  }
  levels.sort((a, b) => b.price - a.price);

  // ---- recovery-side components ----------------------------------------------------------
  let recoveryScore: number | null = null;
  if (state === "recovery-watch" || ((state === "crash-risk-watch" || state === "crash-warning") && memory.crashLow !== null)) {
    const recoveryParts: Component[] = [];
    const rctx: Ctx = { push: (item) => recoveryParts.push(item), unavailable: () => undefined };
    component(rctx, { id: "higher-low", label: "Higher low after the crash low", side: "recovery", maxPoints: 25, value: structure.higherLowSinceCrashLow === null ? null : structure.higherLowSinceCrashLow ? "yes" : "no", rule: "A 4h swing low formed above the crash low → 25." },
      structure.higherLowSinceCrashLow !== null, structure.higherLowSinceCrashLow ? 25 : 0, "A higher 4h swing low has formed since the crash low.");
    component(rctx, { id: "higher-high", label: "Higher high", side: "recovery", maxPoints: 20, value: structure.higherHigh === null ? null : structure.higherHigh ? "yes" : "no", rule: "Latest 4h swing high above the previous one → 20." },
      structure.higherHigh !== null, structure.higherHigh ? 20 : 0, "Latest 4h swing high is above the previous one.");
    const reclaimed = levels.filter((level) => (level.kind === "reclaim" || level.kind === "breakdown") && level.status === "reclaimed");
    component(rctx, { id: "reclaim", label: "Level reclaimed on a 4h close", side: "recovery", maxPoints: 20, value: reclaimed.length ? reclaimed.map((level) => usd(level.price)).join(", ") : "none", rule: "After trading below it in this episode, a later complete 4h bar closed back above a reclaim or breakdown level → 20." },
      true, reclaimed.length ? 20 : 0, "Price closed a 4h bar above a reclaim level.");
    const dvolOff = dvolNow && memory.dvolPeak ? 1 - dvolNow.v / memory.dvolPeak : null;
    component(rctx, { id: "volatility-easing", label: "Volatility easing", side: "recovery", maxPoints: 10, value: dvolOff !== null ? `${(dvolOff * 100).toFixed(0)}% below episode peak` : null, rule: "DVOL ≥15% below its episode peak → 10." },
      dvolOff !== null, dvolOff !== null && dvolOff >= 0.15 ? 10 : 0, "DVOL has eased from its peak.");
    component(rctx, { id: "leverage-reset", label: "Leverage reset", side: "recovery", maxPoints: 10, value: fundingNow ? `funding ${(fundingNow.v * 100).toFixed(4)}%${oiChange24 !== null ? `, OI ${pct(oiChange24)} 24h` : ""}` : null, rule: "Funding ≥0 and OI no longer falling over 24h → 10." },
      fundingNow !== null && oiChange24 !== null, fundingNow && oiChange24 !== null && fundingNow.v >= 0 && oiChange24 >= 0 ? 10 : 0, "Funding positive and open interest rebuilding.");
    component(rctx, { id: "selling-exhaustion", label: "Selling volume back to normal", side: "recovery", maxPoints: 5, value: relVolume4h !== null ? `${relVolume4h.toFixed(1)}×` : null, rule: "4h volume under 2× normal → 5." },
      relVolume4h !== null, relVolume4h !== null && relVolume4h < 2 ? 5 : 0, "Volume has normalized.");
    const recoveryNews = recent.filter((item) => RECOVERY_TERMS.test(item.title));
    component(rctx, { id: "recovery-news", label: "Recovery headlines", side: "recovery", maxPoints: 5, value: news ? `${recoveryNews.length} in 6h` : null, rule: "≥2 recovery headlines in 6h → 5." },
      news !== null && news.feedsOk > 0, recoveryNews.length >= 2 ? 5 : 0, recoveryNews.slice(0, 2).map((item) => `${item.outlet}: “${item.title}”`).join(" · "));
    component(rctx, { id: "fear-extreme", label: "Extreme fear (contrarian context)", side: "recovery", maxPoints: 5, value: fg ? `${fg.value}` : null, rule: "Fear & Greed ≤20 → 5. Context only; extreme fear can persist." },
      fg !== null, fg && fg.value <= 20 ? 5 : 0, "Sentiment at extreme fear.");
    recoveryScore = Math.min(100, recoveryParts.reduce((sum, item) => sum + item.points, 0));
    components.push(...recoveryParts);
  }

  // ---- $65k tracker ----------------------------------------------------------------------
  if (price !== null && price >= RECOVERY_TARGET_USD && memory.crashLow !== null && memory.targetReachedAt === null) memory.targetReachedAt = at;
  const base = memory.crashLow;
  const target: TargetTracker = {
    label: "$65,000 recovery target (user-set)",
    target: RECOVERY_TARGET_USD,
    price,
    remainingPct: price !== null ? RECOVERY_TARGET_USD / price - 1 : null,
    highSinceLow: memory.highSinceLow,
    progressPct: price !== null && base !== null && RECOVERY_TARGET_USD > base ? Math.max(0, Math.min(1, (price - base) / (RECOVERY_TARGET_USD - base))) : null,
    reached: price !== null && price >= RECOVERY_TARGET_USD,
    reachedAt: memory.targetReachedAt !== null ? new Date(memory.targetReachedAt).toISOString() : null,
    levelsBetween: price !== null ? levels.filter((level) => level.price > price && level.price < RECOVERY_TARGET_USD).map((level) => level.price) : [],
    note: "A tracking line you set. Not a forecast, price target or probability.",
  };

  const triggers = components.filter((item) => item.status === "triggered" && item.side === "crash").map((item) => `${item.label}: ${item.evidence ?? item.value ?? ""}`.trim());
  const coverageItems = components.filter((item) => item.side === "crash");
  return {
    at: new Date(at).toISOString(),
    state,
    stateLabel: STATE_LABEL[state],
    crashScore,
    recoveryScore,
    scoreKind: "heuristic points (0–100), not a probability",
    price,
    priceSource,
    priceCrossCheck: krakenSpot || inputs.spot.length ? priceCrossCheck : null,
    metrics: { r1, r4, r24, z4, relVolume4h, drawdownFrom7dHigh, high7d },
    coverage: {
      available: coverageItems.filter((item) => item.status !== "unavailable").length,
      total: coverageItems.length,
      missing: coverageItems.filter((item) => item.status === "unavailable").map((item) => ({ id: item.id, reason: item.evidence ?? "unavailable" })),
    },
    components,
    triggers,
    recoveryTriggers: components.filter((item) => item.status === "triggered" && item.side === "recovery").map((item) => `${item.label}: ${item.evidence ?? item.value ?? ""}`.trim()),
    structure,
    levels,
    target,
    memory,
  };
}

export const RISK_TERMS = /\b(crash|crashes|plunge|plunges|plummet|tumble|sell-?off|liquidat\w*|capitulat\w*|outflows?|margin call|hack(ed)?|exploit|insolven\w*|bankrupt\w*|halt(s|ed)?|freez\w*|depeg\w*|sues|charges|ban(s|ned)?|default|collapse\w*|panic|bear market|two-year low|lowest since)\b/i;
export const RECOVERY_TERMS = /\b(rebound\w*|recover\w*|rall(y|ies)|bounce\w*|inflows?|reclaim\w*|surge\w*|short squeeze|bottom(ed)?)\b/i;
export const CRYPTO_TERMS = /\b(crypto\w*|bitcoin|digital asset\w*|stablecoin\w*|blockchain|tokeni[sz]\w*)\b/i;
