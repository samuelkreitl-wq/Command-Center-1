/**
 * Hourly crypto forecaster (BTC, ETH, SOL, HYPE). Forecasting and measurement only.
 * Public Kraken market data, no keys, no orders. Ported from the original
 * samuelkreitl-wq/crypto-hourly-forecaster (forecaster/run.py, model heuristic-v1).
 *
 * Storage is append-only JSONL, keyed by asset. One forecast per asset + ET forecast hour.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fetchPublicJson } from "../money-os-desk/src/lib/public-fetch.js";
import { deskRoot } from "./store.js";

export const MODEL_VERSION = "heuristic-v1";
export const ASSETS = { BTC: "XBTUSD", ETH: "ETHUSD", SOL: "SOLUSD", HYPE: "HYPEUSD" } as const;
export type Asset = keyof typeof ASSETS;
export const ASSET_LIST = Object.keys(ASSETS) as Asset[];
export const KRAKEN = "https://api.kraken.com/0/public";
export const SOURCE = "Kraken public REST (Ticker + OHLC interval=60)";
const HOUR_MS = 3_600_000;
const STALE_SPOT_SECONDS = 180 * 20; // last trade older than this means the feed is stale
const HISTORY_MIN = 60;

export type Env = Record<string, string | undefined>;
export type Fetcher = (url: string) => Promise<unknown>;
export type Candle = { t: number; o: number; h: number; l: number; c: number; vwap: number; v: number; n: number };

export type ForecastRecord = {
  forecast_id: string;
  asset: Asset;
  pair: string;
  forecast_hour_et: string;
  target_time_et: string;
  created_at_et: string;
  run_id: string;
  model_version: string;
  start_price: number;
  spot_last_trade_et: string;
  last_completed_candle: { hour_et: string; open: number; high: number; low: number; close: number; volume: number };
  data_source: string;
  predicted_price: number;
  predicted_low: number;
  predicted_high: number;
  direction: "UP" | "DOWN" | "SIDEWAYS";
  confidence: number;
  sideways_band_pct: number;
  expected_return_pct: number;
  main_factors: string[];
  indicators: Record<string, number>;
};

export type ScoreRecord = {
  asset: Asset;
  forecast_hour_et: string;
  forecast_id: string;
  start_price: number;
  predicted_price: number;
  actual_close: number;
  dollar_error: number;
  abs_dollar_error: number;
  pct_error: number;
  abs_pct_error: number;
  predicted_direction: string;
  actual_direction: string;
  actual_move_pct: number;
  direction_correct: boolean;
  close_in_predicted_range: boolean;
  scored_at_et: string;
  run_id: string;
};

export type ForecastRun = {
  run_id: string;
  trigger: string;
  started_at_et: string;
  forecast_hour_et: string;
  forecasts_created: Asset[];
  duplicates_skipped: Asset[];
  scores_created: number;
  gaps: string[];
  errors: string[];
  ended_at_et?: string;
  duration_s?: number;
  status?: "ok" | "partial" | "failed";
};

// ---------------- time (America/New_York) ----------------
const ET_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** ISO-8601 with the New York offset, e.g. 2026-12-07T12:00:00-05:00. */
export function etIso(ms: number, withSeconds = true): string {
  const whole = Math.floor(ms / 1000) * 1000;
  const p = Object.fromEntries(ET_PARTS.formatToParts(new Date(whole)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  const offMin = Math.round((local - whole) / 60_000);
  const sign = offMin < 0 ? "-" : "+";
  const abs = Math.abs(offMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  const stamp = `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  return `${stamp}${withSeconds ? `:${p.second}` : ""}${off}`;
}

/** Start of the ET hour. New York offsets are whole hours, so this is also the UTC hour. */
export function hourFloorMs(ms: number): number {
  return Math.floor(ms / HOUR_MS) * HOUR_MS;
}

const hourKey = (ms: number) => etIso(ms, false);

// ---------------- storage (append-only JSONL) ----------------
export function forecasterRoot(env: Env = process.env): string {
  return env.FORECASTER_DATA_DIR || path.join(deskRoot(env), "forecaster");
}

function tablePath(root: string, table: string, asset?: Asset): string {
  return asset ? path.join(root, table, `${asset}.jsonl`) : path.join(root, `${table}.jsonl`);
}

export function loadRows<T>(root: string, table: string, asset?: Asset): T[] {
  const p = tablePath(root, table, asset);
  if (!existsSync(p)) return [];
  const rows: T[] = [];
  for (const line of readFileSync(p, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line) as T);
    } catch {
      /* a torn last line is skipped, never rewritten */
    }
  }
  return rows;
}

export function appendRow(root: string, table: string, row: unknown, asset?: Asset): void {
  const p = tablePath(root, table, asset);
  mkdirSync(path.dirname(p), { recursive: true });
  appendFileSync(p, `${JSON.stringify(row)}\n`);
}

// ---------------- Kraken (public) ----------------
type KrakenEnvelope = { error?: string[]; result?: Record<string, unknown> };

async function getKraken(url: string, fetcher: Fetcher, tries = 3): Promise<Record<string, unknown>> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const body = (await fetcher(url)) as KrakenEnvelope;
      if (body?.error?.length) throw new Error(`Kraken error: ${body.error.join(",")}`);
      if (!body?.result) throw new Error("Kraken returned no result");
      return body.result;
    } catch (error) {
      last = error;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, Math.min(2 ** i, 4) * 500));
    }
  }
  throw new Error(`GET ${url} failed: ${last instanceof Error ? last.message : String(last)}`);
}

function firstRows(result: Record<string, unknown>): unknown[] {
  const key = Object.keys(result).find((k) => k !== "last");
  if (!key) throw new Error("Kraken result had no pair");
  return result[key] as unknown[];
}

export async function fetchOhlc(pair: string, fetcher: Fetcher, tries = 3): Promise<Candle[]> {
  const rows = firstRows(await getKraken(`${KRAKEN}/OHLC?pair=${pair}&interval=60`, fetcher, tries)) as string[][];
  return rows.map((r) => ({ t: Number(r[0]), o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), vwap: Number(r[5]), v: Number(r[6]), n: Number(r[7]) }));
}

export async function fetchSpot(pair: string, fetcher: Fetcher, tries = 3): Promise<number> {
  const result = await getKraken(`${KRAKEN}/Ticker?pair=${pair}`, fetcher, tries);
  const key = Object.keys(result)[0];
  const last = Number((result[key] as { c: string[] }).c[0]);
  if (!Number.isFinite(last) || last <= 0) throw new Error(`bad spot for ${pair}`);
  return last;
}

export async function fetchLastTradeSeconds(pair: string, fetcher: Fetcher, tries = 3): Promise<number | null> {
  const trades = firstRows(await getKraken(`${KRAKEN}/Trades?pair=${pair}&count=1`, fetcher, tries)) as unknown[][];
  return trades.length ? Number(trades[trades.length - 1][2]) : null;
}

// ---------------- indicators + model ----------------
const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const pstdev = (a: number[]) => {
  if (a.length === 0) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};

export function ema(vals: number[], n: number): number {
  const k = 2 / (n + 1);
  let e = vals[0];
  for (const v of vals.slice(1)) e = v * k + e * (1 - k);
  return e;
}

export function rsi(closes: number[], n = 14): number {
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - n; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gains += Math.max(d, 0);
    losses += Math.max(-d, 0);
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

export function atr(c: Candle[], n = 14): number {
  let sum = 0;
  for (let i = c.length - n; i < c.length; i++) {
    const prev = c[i - 1].c;
    sum += Math.max(c[i].h - c[i].l, Math.abs(c[i].h - prev), Math.abs(c[i].l - prev));
  }
  return sum / n;
}

export type ModelOutput = Pick<ForecastRecord, "predicted_price" | "predicted_low" | "predicted_high" | "direction" | "confidence" | "sideways_band_pct" | "expected_return_pct" | "main_factors" | "indicators">;

/** `completed` are finished hourly candles (oldest first, at least 60). `startPrice` is Kraken spot now. */
export function buildForecast(completed: Candle[], startPrice: number): ModelOutput {
  if (completed.length < HISTORY_MIN) throw new Error(`need ${HISTORY_MIN} completed candles, have ${completed.length}`);
  const closes = completed.map((x) => x.c);
  const rets = closes.slice(1).map((b, i) => Math.log(b / closes[i]));
  const last = completed[completed.length - 1];
  const lastClose = closes[closes.length - 1];
  const volH = pstdev(rets.slice(-24)) || 1e-4;
  const atr14 = atr(completed, 14);
  const atrPct = atr14 / lastClose;
  const recent = closes.slice(-60);
  const e9 = ema(recent, 9);
  const e21 = ema(recent, 21);
  const trend = (e9 - e21) / e21;
  const r1 = rets[rets.length - 1];
  const r3 = Math.log(lastClose / closes[closes.length - 4]);
  const r24 = Math.log(lastClose / closes[closes.length - 25]);
  const rs = rsi(closes, 14);
  const vols = completed.map((x) => x.v);
  const volRatio = vols[vols.length - 1] / (mean(vols.slice(-25, -1)) || 1e-9);
  const momW = volRatio > 1.5 ? 1.3 : 1.0;
  let expRet = momW * (0.10 * r1 + 0.04 * r3) + 0.15 * trend;
  const factors: string[] = [];
  if (rs > 70) {
    expRet -= 0.25 * volH;
    factors.push(`RSI ${rs.toFixed(0)} overbought -> mean-reversion drag`);
  } else if (rs < 30) {
    expRet += 0.25 * volH;
    factors.push(`RSI ${rs.toFixed(0)} oversold -> mean-reversion lift`);
  } else {
    factors.push(`RSI ${rs.toFixed(0)} neutral`);
  }
  const drift = Math.log(startPrice / last.c);
  expRet = Math.max(-0.5 * volH, Math.min(0.5 * volH, expRet));
  const signed = (x: number, d: number) => `${x >= 0 ? "+" : ""}${x.toFixed(d)}`;
  factors.push(`EMA9 ${trend > 0 ? "above" : "below"} EMA21 (${signed(trend * 100, 3)}%)`);
  factors.push(`last hour ${signed(r1 * 100, 2)}%, 3h ${signed(r3 * 100, 2)}%, 24h ${signed(r24 * 100, 2)}%`);
  factors.push(`last-hour volume ${volRatio.toFixed(2)}x 24h avg${volRatio > 1.5 ? " (confirms move)" : ""}`);
  factors.push(`realized hourly vol ${(volH * 100).toFixed(2)}%, ATR14 ${(atrPct * 100).toFixed(2)}%`);
  const band = 0.25 * volH;
  const direction = expRet > band ? "UP" : expRet < -band ? "DOWN" : "SIDEWAYS";
  let conf = 0.5;
  if (trend > 0 === r3 > 0) conf += 0.1;
  if (volRatio > 1.5) conf += 0.05;
  if ((rs > 70 && direction === "UP") || (rs < 30 && direction === "DOWN")) conf -= 0.1;
  if (direction === "SIDEWAYS") conf = 0.5 + (Math.abs(trend) < volH * 0.2 ? 0.1 : 0);
  conf = round(Math.max(0.3, Math.min(0.75, conf)), 2);
  const pred = startPrice * Math.exp(expRet);
  const half = Math.max(volH, atrPct * 0.8) * startPrice;
  return {
    predicted_price: round(pred, 6),
    predicted_low: round(pred - half, 6),
    predicted_high: round(pred + half, 6),
    direction,
    confidence: conf,
    sideways_band_pct: round(band * 100, 5),
    expected_return_pct: round(expRet * 100, 5),
    main_factors: factors,
    indicators: {
      ema9: e9, ema21: e21, rsi14: rs, atr14, atr_pct: atrPct * 100, realized_vol_1h_pct: volH * 100,
      ret_1h_pct: r1 * 100, ret_3h_pct: r3 * 100, ret_24h_pct: r24 * 100, volume_last_hour: last.v,
      volume_ratio: volRatio, spot_drift_since_close_pct: drift * 100,
    },
  };
}

// ---------------- run ----------------
export type RunOptions = {
  env?: Env;
  fetcher?: Fetcher;
  now?: () => number;
  trigger?: string;
  assets?: Asset[];
  /** Attempts per Kraken request. Default 3. */
  tries?: number;
};

export async function runForecast(options: RunOptions = {}): Promise<ForecastRun> {
  const env = options.env ?? process.env;
  const fetcher = options.fetcher ?? ((url: string) => fetchPublicJson(url, "Kraken"));
  const now = options.now ?? Date.now;
  const root = forecasterRoot(env);
  const assets = options.assets ?? ASSET_LIST;
  const tries = options.tries ?? 3;
  const startedMs = now();
  const H = hourFloorMs(startedMs);
  const Hkey = hourKey(H);
  const runId = `${new Date(startedMs).toISOString().replace(/[-:]/g, "").slice(0, 15)}Z-${randomBytes(3).toString("hex")}`;
  const run: ForecastRun = {
    run_id: runId, trigger: options.trigger ?? "manual", started_at_et: etIso(startedMs), forecast_hour_et: Hkey,
    forecasts_created: [], duplicates_skipped: [], scores_created: 0, gaps: [], errors: [],
  };
  const gapsSeen = new Set(loadRows<{ asset: string; hour_et: string; kind: string }>(root, "gaps").map((g) => `${g.asset}|${g.hour_et}|${g.kind}`));
  const gap = (asset: Asset, hour: string, kind: string, detail: string) => {
    run.gaps.push(`${asset}:${kind}`);
    const key = `${asset}|${hour}|${kind}`;
    if (gapsSeen.has(key)) return;
    gapsSeen.add(key);
    appendRow(root, "gaps", { asset, hour_et: hour, kind, detail, logged_at_et: etIso(now()), run_id: runId });
  };

  for (const asset of assets) {
    const pair = ASSETS[asset];
    try {
      const forecasts = loadRows<ForecastRecord>(root, "forecasts", asset);
      const have = new Map(forecasts.map((f) => [f.forecast_hour_et, f]));
      const scored = new Set(loadRows<ScoreRecord>(root, "scores", asset).map((s) => s.forecast_hour_et));
      const haveActual = new Set(loadRows<{ hour_et: string }>(root, "actuals", asset).map((x) => x.hour_et));
      const candles = await fetchOhlc(pair, fetcher, tries);
      const byT = new Map(candles.map((c) => [c.t, c]));

      // 1. score any forecast whose hour has ended (catch-up included)
      for (const [fh, f] of [...have.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        if (scored.has(fh)) continue;
        const hstart = hourFloorMs(Date.parse(fh));
        if (now() < hstart + HOUR_MS + 30_000) continue;
        const c = byT.get(hstart / 1000);
        if (!c) {
          gap(asset, fh, "actual_unavailable", "completed candle not returned by Kraken OHLC");
          continue;
        }
        if (!haveActual.has(fh)) {
          appendRow(root, "actuals", { asset, pair, hour_et: fh, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v, vwap: c.vwap, trades: c.n, data_source: `${SOURCE} pair=${pair}`, fetched_at_et: etIso(now()) }, asset);
          haveActual.add(fh);
        }
        const err = f.predicted_price - c.c;
        const movePct = ((c.c - f.start_price) / f.start_price) * 100;
        const band = f.sideways_band_pct;
        const actDir = movePct > band ? "UP" : movePct < -band ? "DOWN" : "SIDEWAYS";
        const score: ScoreRecord = {
          asset, forecast_hour_et: fh, forecast_id: f.forecast_id, start_price: f.start_price, predicted_price: f.predicted_price,
          actual_close: c.c, dollar_error: round(err, 6), abs_dollar_error: round(Math.abs(err), 6),
          pct_error: round((err / c.c) * 100, 6), abs_pct_error: round((Math.abs(err) / c.c) * 100, 6),
          predicted_direction: f.direction, actual_direction: actDir, actual_move_pct: round(movePct, 5),
          direction_correct: actDir === f.direction, close_in_predicted_range: f.predicted_low <= c.c && c.c <= f.predicted_high,
          scored_at_et: etIso(now()), run_id: runId,
        };
        appendRow(root, "scores", score, asset);
        scored.add(fh);
        run.scores_created += 1;
      }

      // 2. log missed hours (last 48h, after the first forecast)
      if (forecasts.length) {
        const first = hourFloorMs(Math.min(...[...have.keys()].map((k) => Date.parse(k))));
        for (let h = Math.max(first, H - 48 * HOUR_MS); h < H; h += HOUR_MS) {
          if (!have.has(hourKey(h))) gap(asset, hourKey(h), "missed_run", "no forecast recorded for this hour (scheduler did not run in time)");
        }
      }

      // 3. forecast the current hour (idempotent: one per asset + hour)
      if (have.has(Hkey)) {
        run.duplicates_skipped.push(asset);
        continue;
      }
      const spot = await fetchSpot(pair, fetcher, tries);
      const ltt = await fetchLastTradeSeconds(pair, fetcher, tries);
      const completed = candles.filter((c) => c.t * 1000 + HOUR_MS <= startedMs);
      const lastDone = completed[completed.length - 1];
      if (!lastDone || lastDone.t * 1000 !== H - HOUR_MS) {
        gap(asset, Hkey, "stale_candle", `latest completed candle is ${lastDone ? etIso(lastDone.t * 1000) : "none"}, expected ${etIso(H - HOUR_MS)}`);
        continue;
      }
      if (ltt === null || startedMs / 1000 - ltt > STALE_SPOT_SECONDS) {
        gap(asset, Hkey, "stale_spot", `last trade at ${ltt}`);
        continue;
      }
      if (completed.length < HISTORY_MIN) {
        gap(asset, Hkey, "insufficient_history", `${completed.length} candles`);
        continue;
      }
      const model = buildForecast(completed, spot);
      const record: ForecastRecord = {
        forecast_id: `${asset}-${Hkey}`, asset, pair, forecast_hour_et: Hkey, target_time_et: hourKey(H + HOUR_MS),
        created_at_et: etIso(now()), run_id: runId, model_version: MODEL_VERSION, start_price: spot,
        spot_last_trade_et: etIso(ltt * 1000),
        last_completed_candle: { hour_et: etIso(lastDone.t * 1000), open: lastDone.o, high: lastDone.h, low: lastDone.l, close: lastDone.c, volume: lastDone.v },
        data_source: `${SOURCE} pair=${pair}`, ...model,
      };
      appendRow(root, "forecasts", record, asset);
      run.forecasts_created.push(asset);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      run.errors.push(`${asset}: ${message}`);
      gap(asset, Hkey, "feed_unavailable", message.slice(0, 300));
    }
  }
  const endedMs = now();
  run.ended_at_et = etIso(endedMs);
  run.duration_s = round((endedMs - startedMs) / 1000, 2);
  const hard = run.gaps.filter((g) => !g.endsWith("missed_run"));
  run.status = !run.errors.length && !hard.length ? "ok" : run.errors.length < assets.length ? "partial" : "failed";
  appendRow(root, "scheduler_runs", run);
  return run;
}

// ---------------- read side ----------------
export type Metrics = { n: number; mae_usd?: number; mae_pct?: number; directional_accuracy?: number; range_hit_rate?: number };

export function metrics(scores: ScoreRecord[]): Metrics {
  if (!scores.length) return { n: 0 };
  return {
    n: scores.length,
    mae_usd: mean(scores.map((s) => s.abs_dollar_error)),
    mae_pct: mean(scores.map((s) => s.abs_pct_error)),
    directional_accuracy: scores.filter((s) => s.direction_correct).length / scores.length,
    range_hit_rate: scores.filter((s) => s.close_in_predicted_range).length / scores.length,
  };
}

export type HistoryRow = Pick<ForecastRecord, "forecast_hour_et" | "target_time_et" | "created_at_et" | "start_price" | "predicted_price" | "predicted_low" | "predicted_high" | "direction" | "confidence"> & {
  actual_close?: number;
  pct_error?: number;
  actual_direction?: string;
  direction_correct?: boolean;
  in_range?: boolean;
};

export function readHistory(root: string, asset: Asset, limit = 48): HistoryRow[] {
  const scores = new Map(loadRows<ScoreRecord>(root, "scores", asset).map((s) => [s.forecast_hour_et, s]));
  return loadRows<ForecastRecord>(root, "forecasts", asset).slice(-limit).reverse().map((f) => {
    const s = scores.get(f.forecast_hour_et);
    return {
      forecast_hour_et: f.forecast_hour_et, target_time_et: f.target_time_et, created_at_et: f.created_at_et,
      start_price: f.start_price, predicted_price: f.predicted_price, predicted_low: f.predicted_low,
      predicted_high: f.predicted_high, direction: f.direction, confidence: f.confidence,
      ...(s ? { actual_close: s.actual_close, pct_error: s.pct_error, actual_direction: s.actual_direction, direction_correct: s.direction_correct, in_range: s.close_in_predicted_range } : {}),
    };
  });
}

export function readLatest(root: string, now = Date.now()) {
  const windows = { "24h": 24, "7d": 168, "30d": 720 } as const;
  const assets: Record<string, unknown> = {};
  for (const asset of ASSET_LIST) {
    const forecasts = loadRows<ForecastRecord>(root, "forecasts", asset);
    const scores = loadRows<ScoreRecord>(root, "scores", asset);
    const m: Record<string, Metrics> = {};
    for (const [label, hrs] of Object.entries(windows)) {
      m[label] = metrics(scores.filter((s) => Date.parse(s.forecast_hour_et) >= now - hrs * HOUR_MS));
    }
    assets[asset] = { pair: ASSETS[asset], latest_forecast: forecasts[forecasts.length - 1] ?? null, latest_score: scores[scores.length - 1] ?? null, metrics: m };
  }
  const runs = loadRows<ForecastRun>(root, "scheduler_runs");
  return { generated_at_et: etIso(now), model_version: MODEL_VERSION, source: SOURCE, assets, last_run: runs[runs.length - 1] ?? null, empty: ASSET_LIST.every((a) => !(assets[a] as { latest_forecast: unknown }).latest_forecast) };
}
