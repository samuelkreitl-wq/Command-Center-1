/**
 * Crash / recovery early-warning monitor inside Money Bot.
 *
 * Read-only: it fetches free public data, scores it, and writes append-only records. It cannot
 * place, modify or cancel orders and has no access to order code or trading keys.
 * It runs every 5 minutes only while this server process is up; it is not a 24/7 service.
 */
import { evaluate, type Assessment, type Candle, type EwInputs, type EwState, type Headline } from "./early-warning-signals.js";
import { liveSources, SourceCache, type SourceRecord } from "./early-warning-sources.js";
import {
  appendAlert,
  appendOutcome,
  appendRun,
  appendSnapshot,
  computeGaps,
  ewRoot,
  latestSnapshot,
  readAlerts,
  readBacktest,
  readMemory,
  readOutcomes,
  readRuns,
  readSnapshots,
  recordHeadlines,
  writeMemory,
  type AlertEvent,
  type OutcomeRecord,
  type Snapshot,
} from "./early-warning-store.js";

export const CHECK_INTERVAL_MINUTES = 5;
const HOUR = 3_600_000;
const MIN = 60_000;

// ---------------------------------------------------------------------------------------------
// Pure helpers shared with the backtest
// ---------------------------------------------------------------------------------------------

const RANK: Record<EwState, number> = { unknown: -1, normal: 0, "recovery-watch": 0, "crash-risk-watch": 1, "crash-warning": 2 };

/** An alert is issued when the state escalates, or when a crash episode turns into recovery watch. */
export function alertFor(previous: EwState, assessment: Assessment, id: string): AlertEvent | null {
  const next = assessment.state;
  if (next === "unknown" || next === "normal" || assessment.price === null) return null;
  const escalated = (next === "crash-risk-watch" || next === "crash-warning") && RANK[next] > RANK[previous];
  const recovering = next === "recovery-watch" && (previous === "crash-risk-watch" || previous === "crash-warning");
  if (!escalated && !recovering) return null;
  return {
    id,
    at: assessment.at,
    kind: next,
    fromState: previous,
    price: assessment.price,
    crashScore: assessment.crashScore,
    recoveryScore: assessment.recoveryScore,
    triggers: next === "recovery-watch" ? assessment.recoveryTriggers : assessment.triggers,
    crashLow: assessment.memory.crashLow,
  };
}

export const OUTCOME_HORIZONS: Record<AlertEvent["kind"], number[]> = {
  "crash-risk-watch": [24, 72],
  "crash-warning": [24, 72],
  "recovery-watch": [72],
};

/**
 * Outcome of an alert over a horizon, using only candles after the alert. Crash alerts:
 * confirmed = a further fall of ≥5% below the alert price; partial = 3–5%; else false alarm.
 * Recovery alerts: failed = a new low under the crash low; held = no new low and ≥3% gain; else inconclusive.
 */
export function evaluateOutcome(alert: AlertEvent, horizonHours: number, candles: Candle[], now: number): OutcomeRecord | null {
  const start = Date.parse(alert.at);
  const end = start + horizonHours * HOUR;
  if (now < end) return null;
  const window = candles.filter((candle) => candle.t >= start && candle.t + HOUR <= end);
  const coverageHours = window.length;
  const base = { alertId: alert.id, horizonHours, evaluatedAt: new Date(now).toISOString(), coverageHours };
  if (coverageHours < horizonHours * 0.9) {
    return { ...base, label: "insufficient data", minLow: null, maxHigh: null, maxDrawdownPct: null, maxGainPct: null, rule: `Needs ≥${Math.ceil(horizonHours * 0.9)} hourly candles after the alert; had ${coverageHours}.` };
  }
  const minLow = Math.min(...window.map((candle) => candle.l));
  const maxHigh = Math.max(...window.map((candle) => candle.h));
  const maxDrawdownPct = minLow / alert.price - 1;
  const maxGainPct = maxHigh / alert.price - 1;
  if (alert.kind === "recovery-watch") {
    const failed = alert.crashLow !== null && minLow < alert.crashLow;
    const label = failed ? "failed" : maxGainPct >= 0.03 ? "held" : "inconclusive";
    return { ...base, label, minLow, maxHigh, maxDrawdownPct, maxGainPct, rule: "failed = new low below the crash low; held = no new low and ≥3% gain; else inconclusive." };
  }
  const label = maxDrawdownPct <= -0.05 ? "confirmed" : maxDrawdownPct <= -0.03 ? "partial" : "false alarm";
  return { ...base, label, minLow, maxHigh, maxDrawdownPct, maxGainPct, rule: "confirmed = fell ≥5% further; partial = 3–5%; false alarm = less than 3%." };
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// ---------------------------------------------------------------------------------------------
// Live check
// ---------------------------------------------------------------------------------------------

const COMPONENT_SOURCES: Record<string, string[]> = {
  "price-shock-4h": ["coinbase-candles", "kraken-candles"],
  "price-shock-1h": ["coinbase-candles", "kraken-candles"],
  "drawdown-24h": ["coinbase-candles", "kraken-candles"],
  "relative-volume": ["coinbase-candles", "kraken-candles"],
  "volatility-jump": ["deribit-dvol"],
  "oi-unwind": ["okx-open-interest"],
  "leverage-buildup": ["okx-funding"],
  liquidations: ["okx-liquidations"],
  liquidity: ["coinbase-book", "kraken-depth"],
  "news-burst": ["rss-cointelegraph", "rss-theblock", "rss-decrypt", "rss-coindesk"],
  "primary-announcement": ["rss-fed", "rss-sec"],
  "etf-flows": ["farside-etf"],
  "sentiment-complacency": ["fear-greed"],
};

export type CheckDeps = {
  env?: Record<string, string | undefined>;
  now?: () => number;
  cache?: SourceCache;
  root?: string;
  sources?: ReturnType<typeof liveSources>;
};

const sharedCache = new SourceCache();

export async function runEarlyWarningCheck(trigger: "boot" | "schedule" | "manual", deps: CheckDeps = {}): Promise<Snapshot> {
  const now = deps.now ? deps.now() : Date.now();
  const root = deps.root ?? ewRoot(deps.env);
  const cache = deps.cache ?? sharedCache;
  const src = deps.sources ?? liveSources();
  const started = Date.now();
  try {
    const [coinbase, krakenSpot, book, depth, dvol, liquidationsRes, fearGreed, etf] = await Promise.all([
      cache.get(src.coinbaseCandles, now),
      cache.get(src.krakenSpot, now),
      cache.get(src.coinbaseBook, now),
      cache.get(src.krakenDepth, now),
      cache.get(src.dvol, now),
      cache.get(src.liquidations, now),
      cache.get(src.fearGreed, now),
      cache.get(src.etf, now),
    ]);
    // Sequential: same host (OKX) and the Kraken fallback only when Coinbase failed.
    const oi = await cache.get(src.oi, now);
    const funding = await cache.get(src.funding, now);
    const kraken = coinbase.value ? null : await cache.get(src.krakenCandles, now);
    const feeds = await Promise.all(src.feeds.map((feed) => cache.get(feed, now)));

    const records: SourceRecord[] = [coinbase.record, ...(kraken ? [kraken.record] : []), krakenSpot.record, book.record, depth.record, dvol.record, oi.record, funding.record, liquidationsRes.record, fearGreed.record, etf.record, ...feeds.map((feed) => feed.record)];
    const byId = new Map(records.map((record) => [record.id, record]));

    const candles = coinbase.value ?? kraken?.value ?? null;
    const candleSource = coinbase.value ? "Coinbase BTC-USD hourly" : kraken?.value ? "Kraken XBT/USD hourly (Coinbase unavailable)" : null;

    const recentSnapshots = readSnapshots(root, 2).filter((snap) => now - Date.parse(snap.assessment.at) <= 24 * HOUR);
    const depthHistory = recentSnapshots.map((snap) => snap.depthUsd1pct).filter((value): value is number => typeof value === "number" && value > 0);
    const depthBaselineUsd = depthHistory.length >= 12 ? median(depthHistory) : null;

    const feedHeadlines = feeds.flatMap((feed) => feed.value ?? []);
    const feedsOk = feeds.filter((feed) => feed.value !== null).length;
    const headlines: Headline[] = feedsOk ? recordHeadlines(root, feedHeadlines, now) : [];

    const unavailable: Record<string, string> = {};
    for (const [componentId, sourceIds] of Object.entries(COMPONENT_SOURCES)) {
      const relevant = sourceIds.map((id) => byId.get(id)).filter((record): record is SourceRecord => Boolean(record));
      const anyOk = relevant.some((record) => record.status === "ok");
      if (!anyOk) unavailable[componentId] = relevant.map((record) => `${record.name}: ${record.status} — ${record.detail}`).join(" | ") || "Source not checked.";
    }
    if (book.value !== null && depth.value !== null && depthBaselineUsd === null) {
      // Spread can still score; depth needs its own baseline first (handled in evaluate).
    }

    const inputs: EwInputs = {
      at: now,
      candles,
      candleSource,
      spot: krakenSpot.value !== null ? [{ source: "Kraken last", price: krakenSpot.value }] : [],
      dvol: dvol.value,
      openInterest: oi.value,
      funding: funding.value,
      liquidations: liquidationsRes.value ? { longUsd: liquidationsRes.value.longUsd, shortUsd: liquidationsRes.value.shortUsd, orders: liquidationsRes.value.orders, truncated: liquidationsRes.value.truncated } : null,
      book: book.value !== null || depth.value !== null ? { spreadBps: book.value, depthUsd1pct: depth.value } : null,
      depthBaselineUsd,
      news: feedsOk ? { headlines, feedsOk, feedsTotal: feeds.length } : null,
      etf: etf.value,
      fearGreed: fearGreed.value,
      unavailable,
    };

    const memory = readMemory(root);
    const assessment = evaluate(inputs, memory);
    const snapshot: Snapshot = { schema: "ew-snapshot/1", assessment, sources: records, depthUsd1pct: depth.value };
    appendSnapshot(root, snapshot);
    writeMemory(root, assessment.memory);

    const alert = alertFor(memory.state, assessment, `ew-${now}`);
    if (alert) appendAlert(root, alert);

    if (candles) {
      const done = new Set(readOutcomes(root).map((item) => `${item.alertId}:${item.horizonHours}`));
      for (const past of readAlerts(root)) {
        for (const horizon of OUTCOME_HORIZONS[past.kind]) {
          if (done.has(`${past.id}:${horizon}`)) continue;
          const outcome = evaluateOutcome(past, horizon, candles, now);
          if (outcome) appendOutcome(root, outcome);
        }
      }
    }

    appendRun(root, { at: new Date(now).toISOString(), ok: true, durationMs: Date.now() - started, trigger, state: assessment.state, crashScore: assessment.crashScore });
    heartbeat.lastSuccessAt = now;
    heartbeat.consecutiveFailures = 0;
    heartbeat.lastError = null;
    return snapshot;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    appendRun(root, { at: new Date(now).toISOString(), ok: false, durationMs: Date.now() - started, trigger, error: message });
    heartbeat.consecutiveFailures++;
    heartbeat.lastError = message;
    throw error;
  } finally {
    heartbeat.lastAttemptAt = now;
  }
}

// ---------------------------------------------------------------------------------------------
// Monitor (in-process scheduler)
// ---------------------------------------------------------------------------------------------

const heartbeat = {
  processStartedAt: null as number | null,
  monitorStartedAt: null as number | null,
  lastAttemptAt: null as number | null,
  lastSuccessAt: null as number | null,
  consecutiveFailures: 0,
  lastError: null as string | null,
  running: false,
};

export function msUntilNextSlot(now: number, minutes = CHECK_INTERVAL_MINUTES): number {
  const slot = minutes * MIN;
  const wait = slot - (now % slot);
  return wait < 1_000 ? wait + slot : wait;
}

export function startEarlyWarningMonitor(env: Record<string, string | undefined> = process.env): () => void {
  heartbeat.processStartedAt ??= Date.now();
  heartbeat.monitorStartedAt = Date.now();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = async (trigger: "boot" | "schedule") => {
    if (heartbeat.running) return;
    heartbeat.running = true;
    try {
      await runEarlyWarningCheck(trigger, { env });
    } catch (error) {
      console.error("early-warning check failed", error instanceof Error ? error.message : error);
    } finally {
      heartbeat.running = false;
    }
  };
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      void run("schedule").finally(schedule);
    }, msUntilNextSlot(Date.now()));
  };
  setTimeout(() => {
    if (!stopped) void run("boot");
  }, 5_000);
  schedule();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

// ---------------------------------------------------------------------------------------------
// Read-only payload for the UI and GET /api/desk/early-warning
// ---------------------------------------------------------------------------------------------

export type MonitorAlert = { level: "critical" | "warning" | "info"; message: string };

export function buildEarlyWarningPayload(env: Record<string, string | undefined> = process.env, now = Date.now(), monitorActive = heartbeat.monitorStartedAt !== null) {
  const root = ewRoot(env);
  const latest = latestSnapshot(root);
  const runs = readRuns(root);
  const lastRun = runs.length ? runs[runs.length - 1] : null;
  const lastSuccess = [...runs].reverse().find((run) => run.ok) ?? null;
  const consecutiveFailures = (() => {
    let count = 0;
    for (let i = runs.length - 1; i >= 0 && !runs[i].ok; i--) count++;
    return count;
  })();
  const minutesSinceSuccess = lastSuccess ? Math.round((now - Date.parse(lastSuccess.at)) / MIN) : null;
  const gaps = computeGaps(runs, now);
  const alerts = readAlerts(root);
  const outcomes = readOutcomes(root);
  const monitorAlerts: MonitorAlert[] = [];
  if (!monitorActive) monitorAlerts.push({ level: "critical", message: "The 5-minute monitor is not running in this server process." });
  if (!lastSuccess) monitorAlerts.push({ level: "critical", message: "No successful early-warning check has been recorded yet." });
  else if (minutesSinceSuccess !== null && minutesSinceSuccess > 15) monitorAlerts.push({ level: "critical", message: `Heartbeat missed: last successful check ${minutesSinceSuccess} minutes ago.` });
  if (consecutiveFailures >= 2) monitorAlerts.push({ level: "critical", message: `${consecutiveFailures} checks in a row failed. Last error: ${lastRun?.error ?? "unknown"}.` });
  const openGap = gaps.find((gap) => gap.open);
  if (openGap) monitorAlerts.push({ level: "warning", message: `No check for ${openGap.minutes} minutes (since ${openGap.from}).` });
  if (latest) {
    if (latest.assessment.price === null) monitorAlerts.push({ level: "critical", message: "Price data unavailable from every source; the state is Unknown, not Normal." });
    for (const source of latest.sources) {
      if (source.status !== "ok") monitorAlerts.push({ level: source.kind === "price" ? "critical" : "info", message: `${source.name}: ${source.status}. ${source.detail}` });
    }
    if (latest.assessment.state === "crash-warning") monitorAlerts.unshift({ level: "critical", message: `Crash warning since this check (heuristic score ${latest.assessment.crashScore}/100).` });
    else if (latest.assessment.state === "crash-risk-watch") monitorAlerts.unshift({ level: "warning", message: `Crash-risk watch (heuristic score ${latest.assessment.crashScore}/100).` });
  }

  const history = readSnapshots(root, 3)
    .filter((snap) => now - Date.parse(snap.assessment.at) <= 48 * HOUR)
    .filter((_, index, list) => index === list.length - 1 || index % 3 === 0)
    .map((snap) => ({ at: snap.assessment.at, state: snap.assessment.state, crashScore: snap.assessment.crashScore, recoveryScore: snap.assessment.recoveryScore, price: snap.assessment.price }));

  const backtest = readBacktest(root) as { generatedAt?: string; summary?: unknown; periods?: unknown[] } | null;
  return {
    checkedAt: new Date(now).toISOString(),
    readOnly: true,
    tradingEffect: "None. This monitor cannot place, change or cancel orders.",
    scoreKind: "Heuristic points (0–100). Not a calibrated probability.",
    schedule: {
      intervalMinutes: CHECK_INTERVAL_MINUTES,
      runsInThisProcess: monitorActive,
      availability: "Runs only while this server is up. The free Replit development preview stops after about 10 idle minutes, so checks pause then. Not a 24/7 service.",
    },
    heartbeat: {
      processStartedAt: heartbeat.processStartedAt ? new Date(heartbeat.processStartedAt).toISOString() : null,
      lastAttemptAt: lastRun?.at ?? null,
      lastAttemptOk: lastRun?.ok ?? null,
      lastSuccessAt: lastSuccess?.at ?? null,
      minutesSinceSuccess,
      consecutiveFailures,
      lastError: lastRun && !lastRun.ok ? lastRun.error ?? null : null,
      totalChecks: runs.length,
    },
    alerts: monitorAlerts,
    latest,
    gaps: gaps.slice(0, 20),
    warnings: alerts.slice(-30).reverse().map((alert) => ({ ...alert, outcomes: outcomes.filter((item) => item.alertId === alert.id) })),
    history,
    backtest: backtest ? { generatedAt: backtest.generatedAt ?? null, summary: backtest.summary ?? null, periods: backtest.periods ?? [] } : null,
  };
}
