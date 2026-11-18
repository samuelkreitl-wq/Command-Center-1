import { randomUUID } from "node:crypto";
import { tradingDb } from "./trading-db";
import { logger } from "./logger";
import { latestBitcoinEventMarketEvidence } from "./bitcoin-event-markets";

type Observation = { provider: string; symbol: string; price: number; observedAt: string };
type Candle = [number, string, string, string, string, string, string, number];
type ForecastRow = {
  id: string;
  horizon_hours: number;
  issued_at: string;
  benchmark_price: number;
  target_price: number;
  range_low: number;
  range_high: number;
  direction: string;
  model: string;
  resolved_at: string | null;
  actual_price: number | null;
  absolute_error: number | null;
  baseline_error: number | null;
  direction_correct: number | null;
  evidence_json: string;
};
type LiveCollection = { observations: Observation[]; candles?: Candle[]; fetchedAt: string; status: Record<string, { state: string; error?: string }> };

const db = tradingDb;
let initialized = false;
let lastCollection: LiveCollection | null = null;
let lastCollectionError: string | undefined;
let lastCollectionAttempt = 0;
let pendingCollection: Promise<LiveCollection | null> | null = null;

function initialize() {
  if (initialized) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS btc_price_observations (
      id TEXT PRIMARY KEY, provider TEXT NOT NULL, symbol TEXT NOT NULL,
      price REAL NOT NULL, observed_at TEXT NOT NULL, fetched_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS btc_observation_time_idx ON btc_price_observations(fetched_at);
    CREATE TABLE IF NOT EXISTS btc_forecasts (
      id TEXT PRIMARY KEY, horizon_hours INTEGER NOT NULL, issued_at TEXT NOT NULL,
      benchmark_price REAL NOT NULL, target_price REAL NOT NULL, range_low REAL NOT NULL,
      range_high REAL NOT NULL, direction TEXT NOT NULL, model TEXT NOT NULL,
      evidence_json TEXT NOT NULL DEFAULT '{}',
      resolved_at TEXT, actual_price REAL, absolute_error REAL, baseline_error REAL,
      direction_correct INTEGER
    );
    CREATE TRIGGER IF NOT EXISTS btc_forecast_definition_immutable
    BEFORE UPDATE OF horizon_hours, issued_at, benchmark_price, target_price, range_low, range_high, direction, model, evidence_json
    ON btc_forecasts
    BEGIN SELECT RAISE(ABORT, 'Forecast definitions are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS btc_forecast_outcome_immutable
    BEFORE UPDATE OF resolved_at, actual_price, absolute_error, baseline_error, direction_correct
    ON btc_forecasts
    WHEN OLD.resolved_at IS NOT NULL
    BEGIN SELECT RAISE(ABORT, 'Forecast outcomes are immutable'); END;
    CREATE INDEX IF NOT EXISTS btc_forecast_horizon_idx ON btc_forecasts(horizon_hours, issued_at DESC);
  `);
  const forecastColumns = db.prepare("PRAGMA table_info(btc_forecasts)").all() as Array<{ name: string }>;
  if (!forecastColumns.some((column) => column.name === "evidence_json")) {
    db.exec("ALTER TABLE btc_forecasts ADD COLUMN evidence_json TEXT NOT NULL DEFAULT '{}'");
  }
  initialized = true;
}

async function jsonFrom(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(7000), headers: { "User-Agent": "CommandCenter/1.0" } });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
  return response.json();
}

async function collectSources() {
  const fetchedAt = new Date().toISOString();
  const checks = await Promise.allSettled([
    (async () => {
      const payload = await jsonFrom("https://api.kraken.com/0/public/Ticker?pair=XBTUSD") as {
        error?: string[]; result?: Record<string, { c?: [string, string] }>;
      };
      const ticker = payload.result && Object.values(payload.result)[0];
      const price = Number(ticker?.c?.[0]);
      if (payload.error?.length || !Number.isFinite(price) || price <= 0) throw new Error("Kraken spot ticker was invalid");
      const candlesPayload = await jsonFrom("https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=60") as {
        error?: string[]; result?: Record<string, Candle[]>;
      };
      const candles = candlesPayload.result && Object.entries(candlesPayload.result).find(([key]) => key !== "last")?.[1];
      if (candlesPayload.error?.length || !Array.isArray(candles) || candles.length < 169) throw new Error("Kraken hourly history is unavailable or incomplete");
      return { observation: { provider: "Kraken", symbol: "BTC/USD", price, observedAt: fetchedAt }, candles };
    })(),
    (async () => {
      const payload = await jsonFrom("https://api.exchange.coinbase.com/products/BTC-USD/ticker") as { price?: string; time?: string };
      const price = Number(payload.price);
      if (!Number.isFinite(price) || price <= 0) throw new Error("Coinbase ticker was invalid");
      return { observation: { provider: "Coinbase", symbol: "BTC-USD", price, observedAt: payload.time ?? fetchedAt } };
    })(),
    (async () => {
      const payload = await jsonFrom("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_last_updated_at=true") as {
        bitcoin?: { usd?: number; last_updated_at?: number };
      };
      const price = Number(payload.bitcoin?.usd);
      if (!Number.isFinite(price) || price <= 0) throw new Error("CoinGecko response was invalid");
      return { observation: { provider: "CoinGecko", symbol: "BTC/USD", price, observedAt: payload.bitcoin?.last_updated_at ? new Date(payload.bitcoin.last_updated_at * 1000).toISOString() : fetchedAt } };
    })(),
  ]);

  const observations: Observation[] = [];
  const status: Record<string, { state: string; error?: string }> = {};
  let candles: Candle[] | undefined;
  checks.forEach((check, index) => {
    const names = ["Kraken", "Coinbase", "CoinGecko"];
    if (check.status === "fulfilled") {
      observations.push(check.value.observation);
      if ("candles" in check.value) candles = check.value.candles;
      status[names[index]] = { state: "live" };
    } else {
      status[names[index]] = { state: "unavailable", error: check.reason instanceof Error ? check.reason.message : "Request failed" };
    }
  });
  const insertObservation = db.prepare("INSERT INTO btc_price_observations (id, provider, symbol, price, observed_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?)");
  const transaction = db.transaction((items: Observation[]) => {
    for (const item of items) insertObservation.run(randomUUID(), item.provider, item.symbol, item.price, item.observedAt, fetchedAt);
  });
  transaction(observations);
  if (!observations.some((item) => item.provider === "Kraken") || !candles) {
    status.Kraken = status.Kraken?.state === "live"
      ? { state: "unavailable", error: "Hourly benchmark history is unavailable" }
      : status.Kraken;
  }
  return { observations, candles, fetchedAt, status };
}

function makeForecasts(price: number, candles: Candle[], issuedAt: string) {
  const candleData = candles
    .map((candle) => ({ time: candle[0] * 1000, close: Number(candle[4]) }))
    .filter((item) => Number.isFinite(item.close) && item.close > 0)
    .sort((a, b) => a.time - b.time);
  const insert = db.prepare(`INSERT INTO btc_forecasts
    (id,horizon_hours,issued_at,benchmark_price,target_price,range_low,range_high,direction,model,evidence_json)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const latest = db.prepare("SELECT issued_at FROM btc_forecasts WHERE horizon_hours=? ORDER BY issued_at DESC LIMIT 1");
  for (const horizon of [24, 168]) {
    const previous = latest.get(horizon) as { issued_at: string } | undefined;
    if (previous && Date.parse(issuedAt) - Date.parse(previous.issued_at) < 60 * 60 * 1000) continue;
    const cut = Date.parse(issuedAt) - horizon * 60 * 60 * 1000;
    const baseline = candleData.find((item) => item.time >= cut);
    const sample = candleData.filter((item) => item.time > cut);
    if (!baseline || sample.length < horizon * 0.8) continue;
    const momentum = price / baseline.close - 1;
    const returns = sample.slice(1).map((item, index) => item.close / sample[index].close - 1).filter(Number.isFinite);
    if (returns.length < horizon * 0.8) continue;
    const volatility = Math.sqrt(returns.reduce((sum, value) => sum + value * value, 0));
    const target = price * (1 + momentum);
    const band = price * volatility;
    const direction = momentum > 0.001 ? "up" : momentum < -0.001 ? "down" : "flat";
    const evidence = {
      source: "Kraken BTC/USD hourly OHLC",
      capturedAt: issuedAt,
      currentBenchmark: price,
      candles: sample.map((item) => ({ observedAt: new Date(item.time).toISOString(), close: item.close })),
      predictionMarkets: latestBitcoinEventMarketEvidence(),
      predictionMarketUse: "Recorded as separate context only; not used to change this momentum-baseline estimate unless an equivalent contract is verified.",
    };
    insert.run(randomUUID(), horizon, issuedAt, price, target, Math.max(0, target - band), target + band, direction, "Historical momentum baseline; uncalibrated", JSON.stringify(evidence));
  }
}

function resolveDueOutcomes(now: string) {
  const due = (db.prepare("SELECT * FROM btc_forecasts WHERE resolved_at IS NULL").all() as ForecastRow[])
    .filter((forecast) => Date.parse(now) >= Date.parse(forecast.issued_at) + forecast.horizon_hours * 60 * 60 * 1000);
  const observedPrice = db.prepare(`SELECT price, fetched_at FROM btc_price_observations
    WHERE provider='Kraken' AND fetched_at>=? ORDER BY fetched_at ASC LIMIT 1`);
  const update = db.prepare(`UPDATE btc_forecasts SET resolved_at=?,actual_price=?,absolute_error=?,baseline_error=?,direction_correct=?
    WHERE id=? AND resolved_at IS NULL`);
  for (const forecast of due) {
    const targetTime = Date.parse(forecast.issued_at) + forecast.horizon_hours * 60 * 60 * 1000;
    const actual = observedPrice.get(new Date(targetTime).toISOString()) as { price: number; fetched_at: string } | undefined;
    if (!actual || Date.parse(actual.fetched_at) - targetTime > 15 * 60_000) continue;
    const actualDirection = actual.price > forecast.benchmark_price ? "up" : actual.price < forecast.benchmark_price ? "down" : "flat";
    update.run(actual.fetched_at, actual.price, Math.abs(actual.price - forecast.target_price), Math.abs(actual.price - forecast.benchmark_price), Number(actualDirection === forecast.direction), forecast.id);
  }
}

export async function getBitcoinForecastingSnapshot() {
  initialize();
  let live = lastCollection;
  if (Date.now() - lastCollectionAttempt >= 4 * 60_000) {
    if (!pendingCollection) {
      lastCollectionAttempt = Date.now();
      pendingCollection = collectSources().then((result) => {
        lastCollection = result;
        const kraken = result.observations.find((item) => item.provider === "Kraken");
        lastCollectionError = kraken && result.candles ? undefined : "Kraken BTC/USD spot price and hourly history are required; no new forecast was generated.";
        return result;
      }).catch((error) => {
        lastCollectionError = error instanceof Error ? error.message : "Market data collection failed";
        logger.warn({ err: error }, "Bitcoin forecast data refresh failed");
        return null;
      }).finally(() => { pendingCollection = null; });
    }
    live = await pendingCollection;
  } else if (pendingCollection) {
    live = await pendingCollection;
  }
  const kraken = live?.observations.find((item) => item.provider === "Kraken");
  if (kraken && live?.candles) {
    makeForecasts(kraken.price, live.candles, live.fetchedAt);
  }
  if (kraken) resolveDueOutcomes(live!.fetchedAt);

  const observations = db.prepare(`SELECT provider, symbol, price, observed_at AS observedAt, fetched_at AS fetchedAt
    FROM btc_price_observations ORDER BY fetched_at DESC LIMIT 30`).all() as Array<Observation & { fetchedAt: string }>;
  const forecasts = db.prepare("SELECT * FROM btc_forecasts ORDER BY issued_at DESC LIMIT 40").all() as ForecastRow[];
  const providers = ["Kraken", "Coinbase", "CoinGecko"].map((provider) => {
    const current = live?.observations.find((item) => item.provider === provider);
    const previous = observations.find((item) => item.provider === provider);
    const state = live?.status[provider] ?? { state: "not refreshed" };
    return { provider, state: state.state, error: state.error, price: current?.price ?? previous?.price ?? null, observedAt: current?.observedAt ?? previous?.observedAt ?? null, fetchedAt: current ? live?.fetchedAt : previous?.fetchedAt ?? null };
  });
  const resolved = forecasts.filter((row) => row.actual_price !== null);
  const accuracy = (horizon: number) => {
    const rows = resolved.filter((row) => row.horizon_hours === horizon);
    return {
      resolvedCount: rows.length,
      directionalAccuracy: rows.length ? rows.reduce((sum, row) => sum + Number(row.direction_correct), 0) / rows.length : null,
      meanAbsoluteError: rows.length ? rows.reduce((sum, row) => sum + Number(row.absolute_error), 0) / rows.length : null,
      baselineMeanAbsoluteError: rows.length ? rows.reduce((sum, row) => sum + Number(row.baseline_error), 0) / rows.length : null,
    };
  };
  const prices = providers.filter((provider) => provider.price !== null).map((provider) => provider.price as number);
  const disagreementPct = prices.length > 1 ? (Math.max(...prices) - Math.min(...prices)) / (prices.reduce((sum, value) => sum + value, 0) / prices.length) * 100 : null;
  const latestKraken = providers.find((item) => item.provider === "Kraken");
  return {
    benchmark: "Kraken BTC/USD spot",
    currentPrice: latestKraken?.price ?? null,
    currentObservedAt: latestKraken?.observedAt ?? null,
    disagreementPct,
    providers,
    forecasts: forecasts.map((row) => ({
      id: row.id, horizonHours: row.horizon_hours, issuedAt: row.issued_at, benchmarkPrice: row.benchmark_price,
      targetPrice: row.target_price, rangeLow: row.range_low, rangeHigh: row.range_high, direction: row.direction,
      model: row.model, resolvedAt: row.resolved_at, actualPrice: row.actual_price, absoluteError: row.absolute_error,
      baselineError: row.baseline_error, directionCorrect: row.direction_correct === null ? null : Boolean(row.direction_correct),
      evidence: (() => {
        try {
          const item = JSON.parse(row.evidence_json) as { source?: string; capturedAt?: string; candles?: Array<{ observedAt: string }> };
          return { source: item.source ?? "Unavailable", capturedAt: item.capturedAt ?? null, candleCount: item.candles?.length ?? 0, from: item.candles?.[0]?.observedAt ?? null, through: item.candles?.at(-1)?.observedAt ?? null };
        } catch { return { source: "Unavailable", capturedAt: null, candleCount: 0, from: null, through: null }; }
      })(),
    })),
    accuracy: { "24h": accuracy(24), "7d": accuracy(168) },
    error: lastCollectionError ?? null,
    refreshedAt: live?.fetchedAt ?? null,
  };
}

export function startBitcoinForecastingCollector() {
  const collect = () => {
    void getBitcoinForecastingSnapshot().catch((error) => {
      logger.error({ err: error }, "Bitcoin market collector failed");
    });
  };
  collect();
  return setInterval(collect, 5 * 60_000);
}
