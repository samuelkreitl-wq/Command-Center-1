import { tradingDb } from "./trading-db";
import { logger } from "./logger";

const SOURCE_REPO = "samuelkreitl-wq/crypto-hourly-forecaster";
const SOURCE_URL = `https://raw.githubusercontent.com/${SOURCE_REPO}/main/data/dashboard.json`;
const REFRESH_MS = 5 * 60_000;
const STALE_MS = 90 * 60_000;

type Metric = {
  n: number | null;
  directionalAccuracy: number | null;
  maeUsd: number | null;
  maePct: number | null;
  rangeHitRate: number | null;
};

type ExternalForecast = {
  asset: string;
  forecastId: string;
  modelVersion: string;
  sourceRepo: string;
  sourceUrl: string;
  generatedAt: string;
  createdAt: string | null;
  forecastHour: string | null;
  targetTime: string | null;
  startPrice: number;
  predictedPrice: number;
  predictedLow: number;
  predictedHigh: number;
  direction: string;
  confidence: number | null;
  dataSource: string;
  metrics: Record<string, Metric>;
  fetchedAt: string;
};

type StoredForecast = { payload_json: string };

let initialized = false;
let lastAttemptAt = 0;
let lastFetchedAt: string | null = null;
let lastError: string | null = null;
let refreshPending: Promise<void> | null = null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function metricSnapshot(value: unknown): Metric {
  const item = asRecord(value) ?? {};
  return {
    n: asNumber(item.n),
    directionalAccuracy: asNumber(item.directional_accuracy),
    maeUsd: asNumber(item.mae_usd),
    maePct: asNumber(item.mae_pct),
    rangeHitRate: asNumber(item.range_hit_rate),
  };
}

function normalizeDashboard(payload: unknown, fetchedAt: string): ExternalForecast[] {
  const root = asRecord(payload);
  const assets = asRecord(root?.assets);
  const generatedAt = asText(root?.generated_at_et);
  const modelVersion = asText(root?.model_version);
  if (!root || !assets || !generatedAt || !modelVersion || !Number.isFinite(Date.parse(generatedAt))) {
    throw new Error("The external forecast dashboard did not match its published schema.");
  }

  const normalized: ExternalForecast[] = [];
  for (const [asset, value] of Object.entries(assets)) {
    const item = asRecord(value);
    const forecast = asRecord(item?.latest_forecast);
    if (!forecast) continue;
    const forecastId = asText(forecast.forecast_id);
    const startPrice = asNumber(forecast.start_price);
    const predictedPrice = asNumber(forecast.predicted_price);
    const predictedLow = asNumber(forecast.predicted_low);
    const predictedHigh = asNumber(forecast.predicted_high);
    const direction = asText(forecast.direction);
    if (!forecastId || startPrice === null || predictedPrice === null || predictedLow === null || predictedHigh === null || !direction) {
      throw new Error(`The ${asset} forecast is missing required numeric values.`);
    }
    const rawMetrics = asRecord(item?.metrics) ?? {};
    const metrics = Object.fromEntries(
      ["24h", "7d", "30d"].flatMap((horizon) => rawMetrics[horizon] ? [[horizon, metricSnapshot(rawMetrics[horizon])]] : []),
    );
    normalized.push({
      asset,
      forecastId,
      modelVersion,
      sourceRepo: SOURCE_REPO,
      sourceUrl: `https://github.com/${SOURCE_REPO}`,
      generatedAt,
      createdAt: asText(forecast.created_at_et),
      forecastHour: asText(forecast.forecast_hour_et),
      targetTime: asText(forecast.target_time_et),
      startPrice,
      predictedPrice,
      predictedLow,
      predictedHigh,
      direction,
      confidence: asNumber(forecast.confidence),
      dataSource: asText(forecast.data_source) ?? "Not reported",
      metrics,
      fetchedAt,
    });
  }
  const expectedAssets = ["BTC", "ETH", "SOL", "HYPE"];
  if (!expectedAssets.every((asset) => normalized.some((forecast) => forecast.asset === asset))) {
    throw new Error("The external forecast dashboard did not include valid forecasts for all expected assets.");
  }
  return normalized;
}

function initialize() {
  if (initialized) return;
  tradingDb.exec(`
    CREATE TABLE IF NOT EXISTS external_forecast_snapshots (
      source_repo TEXT NOT NULL,
      asset TEXT NOT NULL,
      forecast_id TEXT NOT NULL,
      generated_at TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      PRIMARY KEY (source_repo, asset, forecast_id)
    );
    CREATE INDEX IF NOT EXISTS external_forecast_latest_idx
      ON external_forecast_snapshots(source_repo, asset, generated_at DESC);
  `);
  initialized = true;
}

async function refresh() {
  const fetchedAt = new Date().toISOString();
  const response = await fetch(SOURCE_URL, {
    signal: AbortSignal.timeout(8_000),
    headers: { "User-Agent": "CommandCenter/1.0", Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Hourly forecaster returned HTTP ${response.status}.`);
  const normalized = normalizeDashboard(await response.json() as unknown, fetchedAt);
  const insert = tradingDb.prepare(`
    INSERT OR IGNORE INTO external_forecast_snapshots
      (source_repo, asset, forecast_id, generated_at, fetched_at, payload_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const save = tradingDb.transaction((records: ExternalForecast[]) => {
    for (const record of records) {
      insert.run(record.sourceRepo, record.asset, record.forecastId, record.generatedAt, record.fetchedAt, JSON.stringify(record));
    }
  });
  save(normalized);
  lastFetchedAt = fetchedAt;
  lastError = null;
}

async function maybeRefresh() {
  if (Date.now() - lastAttemptAt < REFRESH_MS) return;
  if (!refreshPending) {
    lastAttemptAt = Date.now();
    refreshPending = refresh().catch((error) => {
      lastError = error instanceof Error ? error.message : "External forecast refresh failed.";
      logger.warn({ err: error }, "External hourly forecast refresh failed");
    }).finally(() => {
      refreshPending = null;
    });
  }
  await refreshPending;
}

export async function getExternalForecastSnapshot() {
  initialize();
  await maybeRefresh();
  const rows = tradingDb.prepare(`
    SELECT payload_json FROM external_forecast_snapshots
    WHERE source_repo = ?
    ORDER BY generated_at DESC
  `).all(SOURCE_REPO) as StoredForecast[];
  const latestByAsset = new Map<string, ExternalForecast>();
  for (const row of rows) {
    try {
      const forecast = JSON.parse(row.payload_json) as ExternalForecast;
      if (!latestByAsset.has(forecast.asset)) latestByAsset.set(forecast.asset, forecast);
    } catch {
      // Skip malformed stored rows; the source refresh will report the current status separately.
    }
  }
  const assets = [...latestByAsset.values()].sort((a, b) => a.asset.localeCompare(b.asset));
  const generated = assets.reduce<string | null>((latest, forecast) => {
    if (!latest || Date.parse(forecast.generatedAt) > Date.parse(latest)) return forecast.generatedAt;
    return latest;
  }, null);
  const ageMs = generated ? Math.max(0, Date.now() - Date.parse(generated)) : null;
  const state = !assets.length ? "unavailable" : !lastError && ageMs !== null && ageMs <= STALE_MS ? "live" : "stale";
  const error = lastError ?? (state === "stale" ? "The latest forecast is older than 90 minutes." : null);
  return {
    provider: "Hourly Crypto Forecaster",
    sourceRepo: SOURCE_REPO,
    sourceUrl: `https://github.com/${SOURCE_REPO}`,
    state,
    modelVersion: assets[0]?.modelVersion ?? null,
    generatedAt: generated,
    fetchedAt: lastFetchedAt ?? assets[0]?.fetchedAt ?? null,
    ageSeconds: ageMs === null ? null : Math.floor(ageMs / 1000),
    error,
    assets,
  };
}
