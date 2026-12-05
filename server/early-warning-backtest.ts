/**
 * Early-warning backtest: replays the same `evaluate()` the live monitor uses, hour by hour,
 * passing only data that was observable at each evaluation time (no lookahead).
 *
 * Observability rules:
 *  - Hourly candles are used only once closed: candle.t + 1h <= at.
 *  - DVOL points are stamped at their bar close (parseDvol) and used when t <= at.
 *  - OKX open interest is stamped at ts + 1h (parseOkxOiHistory) and used when t <= at.
 *  - Funding is used from its funding time.
 *  - Fear & Greed (daily) is used only after its UTC day has ended.
 *  - Liquidations, order book, headlines and ETF flows have no free history here, so they are
 *    marked unavailable in every replayed hour. Scores are therefore lower-bounded by design.
 *
 * Outcome labels look forward by construction (that is what an outcome is); decisions never do.
 * Scores are heuristic points, not calibrated probabilities. The sample is far too small to calibrate.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fetchJson } from "./net.js";
import { EMPTY_MEMORY, evaluate, type Candle, type EwInputs, type EwState, type MonitorMemory, type Point } from "./early-warning-signals.js";
import { parseCoinbaseCandles, parseDvol, parseOkxFunding, parseOkxOiHistory } from "./early-warning-sources.js";
import { alertFor, evaluateOutcome, OUTCOME_HORIZONS } from "./early-warning.js";
import type { AlertEvent, OutcomeRecord } from "./early-warning-store.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type RawData = {
  candles: Candle[];
  dvol: Point[];
  openInterest: Point[];
  funding: Point[];
  /** Daily index, t = UTC day start. */
  fearGreed: Point[];
  provenance: Array<{ source: string; url: string; fetchedAt: string; points: number; first: string | null; last: string | null }>;
};

export const LIVE_ONLY_REASON = "No free historical record for this source; live monitoring only. Not counted.";

/** Build the inputs that were observable at `at`. Exported so tests can check there is no lookahead. */
export function observableInputs(raw: RawData, at: number): EwInputs {
  const candles = raw.candles.filter((candle) => candle.t + HOUR <= at && candle.t >= at - 15 * DAY);
  const dvol = raw.dvol.filter((point) => point.t <= at && point.t >= at - 72 * HOUR);
  const openInterest = raw.openInterest.filter((point) => point.t <= at && point.t >= at - 48 * HOUR);
  const funding = raw.funding.filter((point) => point.t <= at && point.t >= at - 4 * DAY);
  const fg = raw.fearGreed.filter((point) => point.t + DAY <= at).at(-1) ?? null;
  const unavailable: Record<string, string> = {
    liquidations: LIVE_ONLY_REASON,
    liquidity: LIVE_ONLY_REASON,
    "news-burst": LIVE_ONLY_REASON,
    "primary-announcement": LIVE_ONLY_REASON,
    "etf-flows": LIVE_ONLY_REASON,
  };
  if (!dvol.length) unavailable["volatility-jump"] = "No Deribit DVOL history for this hour.";
  if (!openInterest.length) unavailable["oi-unwind"] = "OKX open-interest history does not reach this date (about one month kept).";
  if (!funding.length) unavailable["leverage-buildup"] = "OKX funding history does not reach this date (about three months kept).";
  if (!fg) unavailable["sentiment-complacency"] = "No Fear & Greed value for a completed day.";
  return {
    at,
    candles: candles.length ? candles : null,
    candleSource: candles.length ? "Coinbase BTC-USD hourly (closed bars, replay)" : null,
    spot: [],
    dvol: dvol.length ? dvol : null,
    openInterest: openInterest.length ? openInterest : null,
    funding: funding.length ? funding : null,
    liquidations: null,
    book: null,
    depthBaselineUsd: null,
    news: null,
    etf: null,
    fearGreed: fg ? { value: fg.v, date: new Date(fg.t).toISOString().slice(0, 10) } : null,
    unavailable,
  };
}

export type ReplayStep = { at: string; state: EwState; crashScore: number | null; recoveryScore: number | null; price: number | null; available: number; total: number };

export type ReplayResult = {
  steps: ReplayStep[];
  alerts: AlertEvent[];
  outcomes: OutcomeRecord[];
  componentAvailability: Record<string, number>;
  finalMemory: MonitorMemory;
};

/** Hourly replay from `start` to `end` (ms, inclusive, hour-aligned). `dataEnd` bounds outcome scoring. */
export function replay(raw: RawData, start: number, end: number, dataEnd: number): ReplayResult {
  let memory: MonitorMemory = { ...EMPTY_MEMORY };
  const steps: ReplayStep[] = [];
  const alerts: AlertEvent[] = [];
  const availability: Record<string, number> = {};
  for (let at = start; at <= end; at += HOUR) {
    const assessment = evaluate(observableInputs(raw, at), memory);
    const alert = alertFor(memory.state, assessment, `bt-${at}`);
    if (alert) alerts.push(alert);
    memory = assessment.memory;
    for (const component of assessment.components) {
      if (component.side !== "crash") continue;
      availability[component.id] = (availability[component.id] ?? 0) + (component.status === "unavailable" ? 0 : 1);
    }
    steps.push({ at: assessment.at, state: assessment.state, crashScore: assessment.crashScore, recoveryScore: assessment.recoveryScore, price: assessment.price, available: assessment.coverage.available, total: assessment.coverage.total });
  }
  const outcomeCandles = raw.candles.filter((candle) => candle.t + HOUR <= dataEnd);
  const outcomes = alerts.flatMap((alert) => OUTCOME_HORIZONS[alert.kind].map((horizon) => evaluateOutcome(alert, horizon, outcomeCandles, dataEnd)).filter((item): item is OutcomeRecord => item !== null)
    .concat(OUTCOME_HORIZONS[alert.kind].filter((horizon) => Date.parse(alert.at) + horizon * HOUR > dataEnd).map((horizon) => ({
      alertId: alert.id, horizonHours: horizon, evaluatedAt: new Date(dataEnd).toISOString(), label: "insufficient data" as const,
      minLow: null, maxHigh: null, maxDrawdownPct: null, maxGainPct: null, coverageHours: 0, rule: "Horizon extends past the available data.",
    }))));
  const hours = steps.length || 1;
  const componentAvailability = Object.fromEntries(Object.entries(availability).map(([id, count]) => [id, count / hours]));
  return { steps, alerts, outcomes, componentAvailability, finalMemory: memory };
}

// ---------------------------------------------------------------------------------------------
// Period summary
// ---------------------------------------------------------------------------------------------

export type PeriodSpec = { id: string; label: string; kind: "target" | "reference-crash" | "comparison"; start: string; end: string };

export const PERIODS: PeriodSpec[] = [
  { id: "2026-12-crash", label: "Dec 1–5 2026 (the crash being studied)", kind: "target", start: "2026-12-01T00:00:00Z", end: "2026-12-05T23:00:00Z" },
  { id: "2024-08-carry-unwind", label: "Aug 2–7 2024 (yen carry unwind)", kind: "reference-crash", start: "2024-08-02T00:00:00Z", end: "2024-08-07T23:00:00Z" },
  { id: "2025-04-tariffs", label: "Apr 4–10 2025 (tariff shock)", kind: "reference-crash", start: "2025-04-04T00:00:00Z", end: "2025-04-10T23:00:00Z" },
  { id: "2025-10-liquidation", label: "Oct 9–13 2025 (Oct 10 liquidation cascade)", kind: "reference-crash", start: "2025-10-09T00:00:00Z", end: "2025-10-13T23:00:00Z" },
  { id: "2025-07-month", label: "July 2025 (false-alarm check)", kind: "comparison", start: "2025-07-01T00:00:00Z", end: "2025-07-31T23:00:00Z" },
  { id: "2026-11-month", label: "Nov 2026 (month before; not calm — see largest decline)", kind: "comparison", start: "2026-11-01T00:00:00Z", end: "2026-11-30T23:00:00Z" },
];

export function summarizePeriod(spec: PeriodSpec, raw: RawData, result: ReplayResult, start: number, end: number) {
  const window = raw.candles.filter((candle) => candle.t >= start && candle.t + HOUR <= end + HOUR);
  let peak = window[0];
  let worst = { drawdown: 0, high: window[0]?.h ?? 0, highAt: window[0]?.t ?? start, low: window[0]?.l ?? 0, lowAt: window[0]?.t ?? start };
  for (const candle of window) {
    if (candle.h > peak.h) peak = candle;
    const drawdown = candle.l / peak.h - 1;
    if (drawdown < worst.drawdown) worst = { drawdown, high: peak.h, highAt: peak.t, low: candle.l, lowAt: candle.t };
  }
  const hoursIn = (state: EwState) => result.steps.filter((step) => step.state === state).length;
  const first = (kind: AlertEvent["kind"]) => result.alerts.find((alert) => alert.kind === kind) ?? null;
  const describeAlert = (alert: AlertEvent | null) => {
    if (!alert) return null;
    const t = Date.parse(alert.at);
    const inDecline = t >= worst.highAt && t <= worst.lowAt && worst.high > worst.low;
    return {
      at: alert.at,
      price: alert.price,
      crashScore: alert.crashScore,
      hoursBeforeLow: Math.round((worst.lowAt - t) / HOUR),
      declineAlreadyDonePct: inDecline ? (worst.high - alert.price) / (worst.high - worst.low) : null,
      triggers: alert.triggers,
    };
  };
  const count = (kind: "crash" | "recovery", label: OutcomeRecord["label"], horizon: number) => result.outcomes.filter((outcome) => {
    const alert = result.alerts.find((item) => item.id === outcome.alertId);
    const isCrash = alert?.kind !== "recovery-watch";
    return (kind === "crash" ? isCrash : !isCrash) && outcome.label === label && outcome.horizonHours === horizon;
  }).length;
  const crashAlerts = result.alerts.filter((alert) => alert.kind !== "recovery-watch");
  return {
    id: spec.id,
    label: spec.label,
    kind: spec.kind,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    hoursEvaluated: result.steps.length,
    largestDecline: { pct: worst.drawdown, high: worst.high, highAt: new Date(worst.highAt).toISOString(), low: worst.low, lowAt: new Date(worst.lowAt).toISOString() },
    hoursInState: { normal: hoursIn("normal"), "crash-risk-watch": hoursIn("crash-risk-watch"), "crash-warning": hoursIn("crash-warning"), "recovery-watch": hoursIn("recovery-watch"), unknown: hoursIn("unknown") },
    alerts: { crashRiskWatch: result.alerts.filter((a) => a.kind === "crash-risk-watch").length, crashWarning: result.alerts.filter((a) => a.kind === "crash-warning").length, recoveryWatch: result.alerts.filter((a) => a.kind === "recovery-watch").length },
    firstWatch: describeAlert(first("crash-risk-watch")),
    firstWarning: describeAlert(first("crash-warning")),
    firstRecoveryWatch: first("recovery-watch") ? { at: first("recovery-watch")!.at, price: first("recovery-watch")!.price } : null,
    crashOutcomes24h: { confirmed: count("crash", "confirmed", 24), partial: count("crash", "partial", 24), falseAlarm: count("crash", "false alarm", 24), insufficient: count("crash", "insufficient data", 24) },
    crashOutcomes72h: { confirmed: count("crash", "confirmed", 72), partial: count("crash", "partial", 72), falseAlarm: count("crash", "false alarm", 72), insufficient: count("crash", "insufficient data", 72) },
    recoveryOutcomes72h: { held: count("recovery", "held", 72), failed: count("recovery", "failed", 72), inconclusive: count("recovery", "inconclusive", 72), insufficient: count("recovery", "insufficient data", 72) },
    maxCrashScore: Math.max(0, ...result.steps.map((step) => step.crashScore ?? 0)),
    componentAvailability: result.componentAvailability,
    alertLog: [...crashAlerts, ...result.alerts.filter((a) => a.kind === "recovery-watch")].sort((a, b) => a.at.localeCompare(b.at)).map((alert) => ({
      at: alert.at, kind: alert.kind, price: alert.price, crashScore: alert.crashScore, recoveryScore: alert.recoveryScore, triggers: alert.triggers,
      outcomes: result.outcomes.filter((outcome) => outcome.alertId === alert.id).map((outcome) => ({ horizonHours: outcome.horizonHours, label: outcome.label, maxDrawdownPct: outcome.maxDrawdownPct, maxGainPct: outcome.maxGainPct })),
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Data download with a disk cache (generated-artifacts/early-warning/raw)
// ---------------------------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function cached<T>(dir: string, key: string, load: () => Promise<T>, refresh: boolean): Promise<T> {
  const file = path.join(dir, `${key}.json`);
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;
  const value = await load();
  writeFileSync(file, JSON.stringify(value));
  return value;
}

export async function downloadRaw(spec: PeriodSpec, cacheDir: string, now = Date.now()): Promise<{ raw: RawData; start: number; end: number; dataEnd: number }> {
  mkdirSync(cacheDir, { recursive: true });
  const start = Date.parse(spec.start);
  const end = Math.min(Date.parse(spec.end), Math.floor(now / HOUR) * HOUR);
  const from = start - 15 * DAY;
  const to = Math.min(end + 4 * DAY, Math.floor(now / HOUR) * HOUR);
  // Periods that touch the present are re-downloaded; older ones are cached.
  const refresh = to > now - 5 * DAY;
  const provenance: RawData["provenance"] = [];
  const note = (source: string, url: string, points: Point[] | Candle[]) => provenance.push({
    source, url, fetchedAt: new Date().toISOString(), points: points.length,
    first: points.length ? new Date(points[0].t).toISOString() : null, last: points.length ? new Date(points[points.length - 1].t).toISOString() : null,
  });

  const candles = await cached(cacheDir, `${spec.id}-coinbase`, async () => {
    const out = new Map<number, Candle>();
    for (let s = from; s < to; s += 300 * HOUR) {
      const e = Math.min(to, s + 300 * HOUR);
      const rows = parseCoinbaseCandles(await fetchJson(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600&start=${new Date(s).toISOString()}&end=${new Date(e).toISOString()}`));
      for (const row of rows) if (row.t >= from && row.t < to) out.set(row.t, row);
      await sleep(350);
    }
    return [...out.values()].sort((a, b) => a.t - b.t);
  }, refresh);
  note("Coinbase BTC-USD hourly candles", "https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600", candles);

  const dvol = await cached(cacheDir, `${spec.id}-dvol`, async () => {
    const out = new Map<number, Point>();
    for (let s = from; s < to; s += 30 * DAY) {
      const e = Math.min(to, s + 30 * DAY);
      for (const point of parseDvol(await fetchJson(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=3600&start_timestamp=${s}&end_timestamp=${e}`))) out.set(point.t, point);
      await sleep(300);
    }
    return [...out.values()].sort((a, b) => a.t - b.t);
  }, refresh);
  note("Deribit DVOL (hourly, stamped at bar close)", "https://www.deribit.com/api/v2/public/get_volatility_index_data", dvol);

  const openInterest = await cached(cacheDir, `${spec.id}-okx-oi`, async () => {
    const out = new Map<number, Point>();
    let cursor = to;
    for (let page = 0; page < 30 && cursor > from; page++) {
      const points = parseOkxOiHistory(await fetchJson(`https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=BTC-USDT-SWAP&period=1H&end=${cursor}&limit=100`));
      if (!points.length) break;
      for (const point of points) out.set(point.t, point);
      cursor = points[0].t - HOUR - 1;
      await sleep(250);
    }
    return [...out.values()].filter((point) => point.t >= from && point.t <= to + HOUR).sort((a, b) => a.t - b.t);
  }, refresh);
  note("OKX BTC-USDT-SWAP open interest (stamped ts+1h)", "https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history", openInterest);

  const funding = await cached(cacheDir, `${spec.id}-okx-funding`, async () => {
    const out = new Map<number, Point>();
    let after: number | null = null;
    for (let page = 0; page < 60; page++) {
      const points = parseOkxFunding(await fetchJson(`https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=100${after ? `&after=${after}` : ""}`));
      if (!points.length) break;
      for (const point of points) out.set(point.t, point);
      after = points[0].t;
      if (points[0].t < from) break;
      await sleep(250);
    }
    return [...out.values()].filter((point) => point.t >= from && point.t <= to).sort((a, b) => a.t - b.t);
  }, refresh);
  note("OKX BTC-USDT-SWAP realized funding", "https://www.okx.com/api/v5/public/funding-rate-history", funding);

  const fearGreed = await cached(cacheDir, `fear-greed-all`, async () => {
    const body = await fetchJson("https://api.alternative.me/fng/?limit=0") as { data?: Array<{ value: string; timestamp: string }> };
    return (body.data ?? []).map((row) => ({ t: Number(row.timestamp) * 1000, v: Number(row.value) })).filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v)).sort((a, b) => a.t - b.t);
  }, refresh);
  const fgWindow = fearGreed.filter((point) => point.t >= from && point.t <= to);
  note("alternative.me Fear & Greed (daily, used after day end)", "https://api.alternative.me/fng/", fgWindow);

  const dataEnd = Math.min(to, candles.length ? candles[candles.length - 1].t + HOUR : to);
  return { raw: { candles, dvol, openInterest, funding, fearGreed: fgWindow, provenance }, start, end: Math.min(end, dataEnd), dataEnd };
}

export async function runBacktest(cacheDir: string, now = Date.now()) {
  const periods = [];
  for (const spec of PERIODS) {
    const { raw, start, end, dataEnd } = await downloadRaw(spec, cacheDir, now);
    const result = replay(raw, start, end, dataEnd);
    periods.push({ ...summarizePeriod(spec, raw, result, start, end), provenance: raw.provenance });
  }
  const crashAlerts = periods.reduce((sum, period) => sum + period.alerts.crashRiskWatch + period.alerts.crashWarning, 0);
  const falseAlarms24 = periods.reduce((sum, period) => sum + period.crashOutcomes24h.falseAlarm, 0);
  const scored24 = periods.reduce((sum, period) => sum + period.crashOutcomes24h.confirmed + period.crashOutcomes24h.partial + period.crashOutcomes24h.falseAlarm, 0);
  return {
    generatedAt: new Date(now).toISOString(),
    method: "Hourly replay of the live scoring rules on closed bars only; live-only inputs (liquidations, order book, headlines, ETF flows) unavailable in every replayed hour.",
    scoreKind: "Heuristic points (0–100). Not calibrated; these counts are a small sample and are not probabilities.",
    summary: {
      periods: periods.length,
      crashAlerts,
      crashAlertsScored24h: scored24,
      falseAlarms24h: falseAlarms24,
      falseAlarmShare24h: scored24 ? falseAlarms24 / scored24 : null,
    },
    periods,
  };
}
