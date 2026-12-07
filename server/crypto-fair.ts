/**
 * Fair value for Kalshi hourly crypto markets (KXBTCD, KXETHD, KXSOLD) from the hourly forecaster.
 * The forecast's predicted close and ~1-sigma range price the market. There is no flat fallback: when no
 * forecast covers the market's close, the market is not priced. 15-minute markets keep the flat model in fair.ts.
 */
import { normalCdf } from "../money-os-desk/src/lib/pricing.js";
import type { AssetSnap, CryptoFair, Quote } from "./fair.js";
import { ASSET_LIST, MODEL_VERSION, forecasterRoot, loadRows, runForecast, type Asset, type Env, type Fetcher, type ForecastRecord } from "./forecaster.js";
import { formatEt } from "../money-os-desk/src/lib/window-name.js";

export type Forecasts = Partial<Record<string, ForecastRecord>>;
const CLOSE_TOLERANCE_MS = 90_000;
const SIGMA_FACTORS = [0.8, 1, 1.25];

/** Make sure this ET hour's forecast exists (idempotent), then return the newest forecast per asset. */
export async function loadForecasts(env: Env, fetcher: Fetcher, nowMs: number, root?: string): Promise<Forecasts> {
  const scoped: Env = { ...env, FORECASTER_DATA_DIR: env.FORECASTER_DATA_DIR ?? root };
  await runForecast({ env: scoped, fetcher, now: () => nowMs, trigger: "scan", tries: 1 });
  return readCurrentForecasts(scoped, nowMs);
}

export function readCurrentForecasts(env: Env, nowMs: number): Forecasts {
  const dir = forecasterRoot(env);
  const out: Forecasts = {};
  for (const asset of ASSET_LIST) {
    const rows = loadRows<ForecastRecord>(dir, "forecasts", asset);
    const last = rows[rows.length - 1];
    if (last && Date.parse(last.created_at_et) <= nowMs && nowMs < Date.parse(last.target_time_et)) out[asset] = last;
  }
  return out;
}

export type Coverage = "ok" | "no_forecast" | "beyond_horizon";

export function forecastCoverage(forecast: ForecastRecord | undefined, closeTime: string | undefined): Coverage {
  if (!forecast) return "no_forecast";
  const close = closeTime ? Date.parse(closeTime) : Number.NaN;
  if (!Number.isFinite(close)) return "no_forecast";
  return Math.abs(close - Date.parse(forecast.target_time_et)) <= CLOSE_TOLERANCE_MS ? "ok" : "beyond_horizon";
}

/**
 * P(close above strike) from the forecast. The forecast was made at created_at for the :00 target. The part of
 * the hour already traded is replaced by the live Kraken spot, and the forecast's expected return and 1-sigma
 * width are scaled to the share of the horizon still left.
 */
export function forecastFairYes(input: { forecast: ForecastRecord; snap: AssetSnap; strike: number; closeTime: string; nowMs: number }): CryptoFair | null {
  const { forecast, snap, strike, nowMs } = input;
  if (forecastCoverage(forecast, input.closeTime) !== "ok" || !(strike > 0)) return null;
  const spots = [snap.kraken, snap.coinbase].filter((q): q is Quote => !!q && q.price > 0);
  if (!snap.kraken || !(snap.kraken.price > 0)) return null;
  const created = Date.parse(forecast.created_at_et);
  const target = Date.parse(forecast.target_time_et);
  const horizon = target - created;
  const left = Date.parse(input.closeTime) - nowMs;
  if (!(horizon > 0) || !(left > 0)) return null;
  const frac = Math.min(1, Math.max(60_000 / horizon, left / horizon));
  const sigmaPct = (forecast.predicted_high - forecast.predicted_low) / 2 / forecast.start_price;
  const drift = (forecast.expected_return_pct / 100) * frac;
  if (!(sigmaPct > 0)) return null;
  const prob = (spot: number, factor: number) => {
    const sigma = sigmaPct * Math.sqrt(frac) * factor;
    return Math.min(0.999, Math.max(0.001, normalCdf((Math.log(spot / strike) + drift) / sigma)));
  };
  const headline = prob(snap.kraken.price, 1);
  const variants = spots.flatMap((spot) => SIGMA_FACTORS.map((factor) => prob(spot.price, factor)));
  // Worst case across the variants, as the flat model does. A live backtest found the forecast's "1-sigma" band covers
  // about 82% of closes, so it is wider than 1 sigma; the 0.8 factor is that calibration and must still clear the edge.
  const fairYes = Math.min(...variants);
  const freshMs = 5 * 60_000;
  const stale = spots.some((spot) => nowMs - Date.parse(spot.ts) > freshMs);
  return {
    fairYes,
    range: [Math.min(...variants), Math.max(...variants)],
    variants,
    spotsUsed: spots,
    stale,
    proxy: snap.proxy,
    source: `forecast-backed (${MODEL_VERSION} ${forecast.asset} made ${formatEt(forecast.created_at_et)}): predicted close $${forecast.predicted_price} for ${formatEt(forecast.target_time_et)}, ~1-sigma $${forecast.predicted_low} to $${forecast.predicted_high}; forecast P(above strike) ${(headline * 100).toFixed(1)}%, worst case over spot and sigma 0.8-1.25x used; ${(frac * 100).toFixed(0)}% of the horizon left, live ${snap.kraken.source} $${snap.kraken.price}. ${snap.proxy}`,
  };
}

export function assetOf(symbol: string): Asset | null {
  return (ASSET_LIST as string[]).includes(symbol) ? (symbol as Asset) : null;
}
