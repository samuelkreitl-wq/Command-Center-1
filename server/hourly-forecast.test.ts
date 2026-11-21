import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HOURLY_FORECAST_STALE_AFTER_MINUTES,
  loadHourlyForecast,
  parseHourlyForecastDashboard,
} from "./hourly-forecast.js";

const now = Date.parse("2026-11-21T18:00:00.000Z");

function dashboard(generatedAt: string, targetTime = new Date(now + 60 * 60_000).toISOString()) {
  const latest = {
    direction: "SIDEWAYS",
    start_price: 58731.1,
    predicted_price: 58757.91,
    predicted_low: 57931.66,
    predicted_high: 59584.17,
    target_time_et: targetTime,
    created_at_et: "2026-11-21T08:00:41-05:00",
    main_factors: ["RSI 48 neutral"],
    data_source: "Kraken public REST",
  };
  return {
    generated_at_et: generatedAt,
    model_version: "heuristic-v1",
    assets: {
      BTC: {
        latest_forecast: latest,
        metrics: {
          "24h": { n: 23, directional_accuracy: 8 / 23, mae_pct: 0.914, range_hit_rate: 19 / 23 },
          "7d": { n: 53, directional_accuracy: 12 / 53, mae_pct: 0.67, range_hit_rate: 42 / 53 },
        },
      },
      ETH: { latest_forecast: latest, metrics: {} },
    },
  };
}

test("published BTC forecast retains its source, range, and scored accuracy", () => {
  const parsed = parseHourlyForecastDashboard(dashboard("2026-11-21T17:30:00Z"), now);
  assert.equal(parsed.status, "fresh");
  assert.equal(parsed.assets?.length, 2);
  assert.equal(parsed.assets?.[0].forecast?.predictedPrice, 58757.91);
  assert.equal(parsed.assets?.[0].metrics.last24Hours?.n, 23);
  assert.equal(parsed.assets?.[0].metrics.last24Hours?.directionalAccuracy, 8 / 23);
  assert.equal(parsed.assets?.[1].metrics.last24Hours, null);
  assert.ok(parsed.dashboardUrl.includes("crypto-hourly-forecaster"));
});

test("hourly forecast is stale beyond the 90-minute freshness window", () => {
  const staleTime = new Date(now - (HOURLY_FORECAST_STALE_AFTER_MINUTES + 1) * 60_000).toISOString();
  const parsed = parseHourlyForecastDashboard(dashboard(staleTime), now);
  assert.equal(parsed.status, "stale");
  assert.equal(parsed.ageMinutes, HOURLY_FORECAST_STALE_AFTER_MINUTES + 1);
});

test("hourly forecast is stale once its target hour has ended", () => {
  const generatedAt = new Date(now - 30 * 60_000).toISOString();
  const targetTime = new Date(now - 1_000).toISOString();
  const parsed = parseHourlyForecastDashboard(dashboard(generatedAt, targetTime), now);
  assert.equal(parsed.status, "stale");
  assert.match(parsed.message ?? "", /target time has passed/);
});

test("invalid timestamps and missing BTC data fail explicitly", () => {
  assert.throws(() => parseHourlyForecastDashboard({ generated_at_et: "not-a-time", assets: { BTC: {} } }, now), /missing valid BTC/);
  assert.throws(() => parseHourlyForecastDashboard({ generated_at_et: new Date(now).toISOString(), assets: {} }, now), /missing valid BTC/);
});

test("an unreachable source becomes unavailable instead of fabricated data", async () => {
  const result = await loadHourlyForecast(async () => new Response("unavailable", { status: 503 }), now);
  assert.equal(result.status, "unavailable");
  assert.match(result.message ?? "", /HTTP 503/);
  assert.equal(result.assets, undefined);
});
