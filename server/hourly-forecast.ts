export const HOURLY_FORECAST_REPOSITORY =
  "https://github.com/samuelkreitl-wq/crypto-hourly-forecaster";
export const HOURLY_FORECAST_DASHBOARD =
  "https://samuelkreitl-wq.github.io/crypto-hourly-forecaster/";
const DASHBOARD_JSON =
  "https://raw.githubusercontent.com/samuelkreitl-wq/crypto-hourly-forecaster/main/data/dashboard.json";
export const HOURLY_FORECAST_STALE_AFTER_MINUTES = 90;

export type ForecastMetric = {
  n: number;
  directionalAccuracy: number;
  meanAbsoluteErrorPercent: number;
  rangeHitRate: number;
};

export type HourlyAssetForecast = {
  asset: string;
  forecast: {
    direction: string;
    startPrice: number;
    predictedPrice: number;
    predictedLow: number;
    predictedHigh: number;
    targetTime: string;
    createdAt: string;
    mainFactors: string[];
    dataSource: string;
  } | null;
  metrics: {
    last24Hours: ForecastMetric | null;
    last7Days: ForecastMetric | null;
  };
};

export type HourlyForecastSnapshot = {
  status: "fresh" | "stale" | "unavailable";
  sourceUrl: string;
  dashboardUrl: string;
  checkedAt: string;
  generatedAt?: string;
  ageMinutes?: number;
  staleAfterMinutes: number;
  modelVersion?: string;
  assets?: HourlyAssetForecast[];
  message?: string;
};

type FetchLike = typeof fetch;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function metric(value: unknown): ForecastMetric | null {
  const item = record(value);
  if (
    !item ||
    !finite(item.n) ||
    !finite(item.directional_accuracy) ||
    !finite(item.mae_pct) ||
    !finite(item.range_hit_rate) ||
    item.n < 0 ||
    item.directional_accuracy < 0 ||
    item.directional_accuracy > 1 ||
    item.range_hit_rate < 0 ||
    item.range_hit_rate > 1
  ) return null;
  return {
    n: item.n,
    directionalAccuracy: item.directional_accuracy,
    meanAbsoluteErrorPercent: item.mae_pct,
    rangeHitRate: item.range_hit_rate,
  };
}

function assetForecast(asset: string, value: unknown): HourlyAssetForecast {
  const item = record(value);
  const latest = record(item?.latest_forecast);
  const candidateForecast = latest &&
    typeof latest.direction === "string" &&
    finite(latest.start_price) &&
    finite(latest.predicted_price) &&
    finite(latest.predicted_low) &&
    finite(latest.predicted_high) &&
    typeof latest.target_time_et === "string" &&
    typeof latest.created_at_et === "string" &&
    Array.isArray(latest.main_factors) &&
    latest.main_factors.every((factor) => typeof factor === "string") &&
    typeof latest.data_source === "string"
    ? {
        direction: latest.direction,
        startPrice: latest.start_price,
        predictedPrice: latest.predicted_price,
        predictedLow: latest.predicted_low,
        predictedHigh: latest.predicted_high,
        targetTime: latest.target_time_et,
        createdAt: latest.created_at_et,
        mainFactors: latest.main_factors,
        dataSource: latest.data_source,
      }
    : null;
  const metrics = record(item?.metrics);
  return {
    asset,
    forecast: candidateForecast,
    metrics: {
      last24Hours: metric(metrics?.["24h"]),
      last7Days: metric(metrics?.["7d"]),
    },
  };
}

export function parseHourlyForecastDashboard(
  value: unknown,
  nowMs = Date.now(),
): HourlyForecastSnapshot {
  const checkedAt = new Date(nowMs).toISOString();
  const dashboard = record(value);
  const generatedAt = dashboard?.generated_at_et;
  const generatedTime = typeof generatedAt === "string" ? Date.parse(generatedAt) : Number.NaN;
  const assets = record(dashboard?.assets);
  const btc = record(assets?.BTC);
  if (!dashboard || !Number.isFinite(generatedTime) || !btc) {
    throw new Error("The published forecast dashboard is missing valid BTC forecast data.");
  }

  const ageMinutes = Math.round((nowMs - generatedTime) / 60_000);
  const forecasts = ["BTC", "ETH", "SOL", "HYPE"]
    .filter((asset) => assets?.[asset] !== undefined)
    .map((asset) => assetForecast(asset, assets?.[asset]));
  const btcForecast = forecasts.find((item) => item.asset === "BTC")?.forecast;
  if (!btcForecast) {
    throw new Error("The published forecast dashboard has no valid BTC forecast.");
  }
  const ageIsStale = ageMinutes < -5 || ageMinutes > HOURLY_FORECAST_STALE_AFTER_MINUTES;
  const targetTime = Date.parse(btcForecast.targetTime);
  const targetHasPassed = Number.isFinite(targetTime) && targetTime <= nowMs;
  const stale = ageIsStale || targetHasPassed;
  const message = ageMinutes < -5
    ? "The source timestamp is ahead of this app's clock; the forecast is treated as stale."
    : targetHasPassed
      ? "The BTC forecast target time has passed; waiting for the next hourly forecast."
      : ageIsStale
        ? `The published dashboard is ${Math.max(0, ageMinutes)} minutes old; the freshness limit is ${HOURLY_FORECAST_STALE_AFTER_MINUTES} minutes.`
        : undefined;

  return {
    status: stale ? "stale" : "fresh",
    sourceUrl: HOURLY_FORECAST_REPOSITORY,
    dashboardUrl: HOURLY_FORECAST_DASHBOARD,
    checkedAt,
    generatedAt: generatedAt as string,
    ageMinutes: Math.max(0, ageMinutes),
    staleAfterMinutes: HOURLY_FORECAST_STALE_AFTER_MINUTES,
    modelVersion: typeof dashboard.model_version === "string" ? dashboard.model_version : "unreported",
    assets: forecasts,
    ...(message ? { message } : {}),
  };
}

export async function loadHourlyForecast(
  fetcher: FetchLike = fetch,
  nowMs = Date.now(),
): Promise<HourlyForecastSnapshot> {
  try {
    const response = await fetcher(DASHBOARD_JSON, {
      headers: { accept: "application/json", "cache-control": "no-cache" },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`Forecast source returned HTTP ${response.status}.`);
    return parseHourlyForecastDashboard(await response.json(), nowMs);
  } catch (error) {
    return {
      status: "unavailable",
      sourceUrl: HOURLY_FORECAST_REPOSITORY,
      dashboardUrl: HOURLY_FORECAST_DASHBOARD,
      checkedAt: new Date(nowMs).toISOString(),
      staleAfterMinutes: HOURLY_FORECAST_STALE_AFTER_MINUTES,
      message: error instanceof Error
        ? `Hourly forecast could not be loaded: ${error.message}`
        : "Hourly forecast could not be loaded.",
    };
  }
}
