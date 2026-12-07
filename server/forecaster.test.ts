import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ASSET_LIST, buildForecast, etIso, forecasterRoot, hourFloorMs, loadRows, readHistory, readLatest, runForecast,
  type Candle, type ForecastRecord, type ScoreRecord,
} from "./forecaster.js";
import { handleForecaster } from "./forecaster-routes.js";

const HOUR = 3_600_000;

/** Same synthetic series the original Python model (forecaster/run.py) was run on to get the expected values. */
function parityCandles(): Candle[] {
  const out: Candle[] = [];
  let p = 100;
  for (let i = 0; i < 80; i++) {
    const o = p;
    p = p * (1 + 0.004 * Math.sin(i / 3) + 0.001 * Math.cos(i * 1.7));
    out.push({ t: 1_700_000_000 + i * 3600, o, h: Math.max(o, p) * 1.002, l: Math.min(o, p) * 0.998, c: p, vwap: p, v: 100 + 10 * Math.sin(i) + (i === 79 ? 150 : 0), n: 10 });
  }
  return out;
}

test("model matches the original Python heuristic-v1 on the same candles", () => {
  const candles = parityCandles();
  const fc = buildForecast(candles, candles[79].c * 1.003);
  assert.ok(Math.abs(fc.predicted_price - 101.387051) < 1e-4);
  assert.ok(Math.abs(fc.predicted_low - 100.867483) < 1e-4);
  assert.ok(Math.abs(fc.predicted_high - 101.906619) < 1e-4);
  assert.equal(fc.direction, "UP");
  assert.equal(fc.confidence, 0.55);
  assert.ok(Math.abs(fc.sideways_band_pct - 0.06978) < 1e-4);
  assert.deepEqual(fc.main_factors, [
    "RSI 29 oversold -> mean-reversion lift",
    "EMA9 below EMA21 (-0.250%)",
    "last hour +0.30%, 3h +0.94%, 24h +0.87%",
    "last-hour volume 2.45x 24h avg (confirms move)",
    "realized hourly vol 0.28%, ATR14 0.64%",
  ]);
  assert.throws(() => buildForecast(candles.slice(0, 30), 100), /60 completed candles/);
});

test("ET timestamps carry the right offset across daylight saving", () => {
  assert.equal(etIso(Date.UTC(2026, 11, 7, 17, 0, 0)), "2026-12-07T12:00:00-05:00");
  assert.equal(etIso(Date.UTC(2026, 6, 7, 16, 0, 0)), "2026-07-07T12:00:00-04:00");
  assert.equal(etIso(Date.UTC(2026, 11, 7, 17, 0, 0), false), "2026-12-07T12:00-05:00");
  assert.equal(hourFloorMs(Date.UTC(2026, 11, 7, 17, 42, 9)), Date.UTC(2026, 11, 7, 17, 0, 0));
});

/** Fake Kraken. Hours before `nowMs` are complete candles; a price path is deterministic. */
function fakeKraken(getNow: () => number, opts: { failPair?: string; staleTrade?: boolean } = {}) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const pair = u.searchParams.get("pair") || "";
    if (opts.failPair && pair === opts.failPair) return { error: ["EService:Unavailable"], result: {} };
    const endpoint = u.pathname.split("/").pop();
    const nowMs = getNow();
    const H = hourFloorMs(nowMs);
    if (endpoint === "OHLC") {
      const rows: unknown[][] = [];
      for (let i = 100; i >= 0; i--) {
        const t = (H - i * HOUR) / 1000;
        const c = 1000 + Math.sin(t / 7200) * 10 + (t % 97) * 0.01;
        rows.push([t, String(c - 1), String(c + 3), String(c - 3), String(c), String(c), "50", 10]);
      }
      return { error: [], result: { [pair]: rows, last: H / 1000 } };
    }
    if (endpoint === "Ticker") return { error: [], result: { [pair]: { c: ["1005.5", "1"] } } };
    if (endpoint === "Trades") return { error: [], result: { [pair]: [["1", "1", opts.staleTrade ? nowMs / 1000 - 999_999 : nowMs / 1000 - 5, "b", "l", ""]], last: "1" } };
    throw new Error(`unexpected ${url}`);
  };
  return { fetcher, calls };
}

test("a run logs one forecast per asset, skips the duplicate, then scores it after the hour ends", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fc-"));
  const env = { FORECASTER_DATA_DIR: dir };
  let now = Date.UTC(2026, 11, 7, 17, 5, 0); // 12:05 ET
  const k = fakeKraken(() => now);
  const run1 = await runForecast({ env, fetcher: k.fetcher, now: () => now, trigger: "test" });
  assert.equal(run1.status, "ok");
  assert.deepEqual(run1.forecasts_created, ASSET_LIST);
  assert.equal(run1.forecast_hour_et, "2026-12-07T12:00-05:00");
  const f = loadRows<ForecastRecord>(dir, "forecasts", "BTC");
  assert.equal(f.length, 1);
  assert.equal(f[0].target_time_et, "2026-12-07T13:00-05:00");
  assert.equal(f[0].start_price, 1005.5);
  assert.ok(f[0].predicted_low < f[0].predicted_price && f[0].predicted_price < f[0].predicted_high);
  const before = readFileSync(path.join(dir, "forecasts", "BTC.jsonl"), "utf8");

  now += 20 * 60_000; // 12:25 ET, same hour
  const run2 = await runForecast({ env, fetcher: k.fetcher, now: () => now });
  assert.deepEqual(run2.duplicates_skipped, ASSET_LIST);
  assert.equal(run2.forecasts_created.length, 0);
  assert.equal(readFileSync(path.join(dir, "forecasts", "BTC.jsonl"), "utf8"), before);

  now = Date.UTC(2026, 11, 7, 18, 1, 0); // 13:01 ET: the 12:00 hour has ended
  const run3 = await runForecast({ env, fetcher: k.fetcher, now: () => now });
  assert.equal(run3.scores_created, ASSET_LIST.length);
  assert.deepEqual(run3.forecasts_created, ASSET_LIST);
  const scores = loadRows<ScoreRecord>(dir, "scores", "ETH");
  assert.equal(scores.length, 1);
  assert.equal(scores[0].forecast_hour_et, "2026-12-07T12:00-05:00");
  assert.equal(scores[0].predicted_price, loadRows<ForecastRecord>(dir, "forecasts", "ETH")[0].predicted_price);
  assert.ok(Math.abs(scores[0].dollar_error - (scores[0].predicted_price - scores[0].actual_close)) < 1e-5);
  // history lines were only ever appended
  assert.ok(readFileSync(path.join(dir, "forecasts", "BTC.jsonl"), "utf8").startsWith(before));
  // a second pass scores nothing twice
  const run4 = await runForecast({ env, fetcher: k.fetcher, now: () => now });
  assert.equal(run4.scores_created, 0);

  const latest = readLatest(dir, now) as { empty: boolean; assets: Record<string, { latest_forecast: ForecastRecord; metrics: Record<string, { n: number }> }> };
  assert.equal(latest.empty, false);
  assert.equal(latest.assets.BTC.latest_forecast.forecast_hour_et, "2026-12-07T13:00-05:00");
  assert.equal(latest.assets.BTC.metrics["24h"].n, 1);
  const hist = readHistory(dir, "BTC", 10);
  assert.equal(hist.length, 2);
  assert.equal(hist[0].forecast_hour_et, "2026-12-07T13:00-05:00");
  assert.ok(hist[1].actual_close !== undefined && hist[0].actual_close === undefined);
});

test("one failing asset is logged as a gap and the others still forecast", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fc-"));
  const now = Date.UTC(2026, 11, 7, 17, 5, 0);
  const k = fakeKraken(() => now, { failPair: "SOLUSD" });
  const run = await runForecast({ env: { FORECASTER_DATA_DIR: dir }, fetcher: k.fetcher, now: () => now });
  assert.equal(run.status, "partial");
  assert.deepEqual(run.forecasts_created, ["BTC", "ETH", "HYPE"]);
  assert.match(run.errors[0], /^SOL: .*Kraken error/);
  assert.equal(loadRows<{ kind: string }>(dir, "gaps")[0].kind, "feed_unavailable");
});

test("a stale last trade blocks the forecast instead of guessing", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fc-"));
  const now = Date.UTC(2026, 11, 7, 17, 5, 0);
  const k = fakeKraken(() => now, { staleTrade: true });
  const run = await runForecast({ env: { FORECASTER_DATA_DIR: dir }, fetcher: k.fetcher, now: () => now, assets: ["BTC"] });
  assert.equal(run.forecasts_created.length, 0);
  assert.equal(loadRows<{ kind: string }>(dir, "gaps")[0].kind, "stale_spot");
});

test("the forecaster module only reads Kraken and cannot order", () => {
  const src = readFileSync(new URL("./forecaster.ts", import.meta.url), "utf8") + readFileSync(new URL("./forecaster-routes.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /kalshi-private|orders\.js|placeConfirmedOrder|API_KEY|PRIVATE_KEY|Authorization/);
  assert.match(src, /api\.kraken\.com/);
});

test("routes need the desk token, are GET-only, and return the stored forecasts", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fc-"));
  const env = { FORECASTER_DATA_DIR: dir, DESK_API_TOKEN: "tok" };
  const now = Date.now();
  const k = fakeKraken(() => now);
  await runForecast({ env, fetcher: k.fetcher, now: () => now });
  const server: Server = createServer((req, res) => void handleForecaster(req, res, env));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  const base = `http://127.0.0.1:${address.port}`;
  const auth = { Authorization: "Bearer tok" };
  try {
    assert.equal((await fetch(`${base}/api/forecaster/latest`)).status, 401);
    assert.equal((await fetch(`${base}/api/forecaster/latest`, { method: "POST", headers: auth })).status, 405);
    const latest = await (await fetch(`${base}/api/forecaster/latest`, { headers: auth })).json() as { assets: Record<string, { latest_forecast: ForecastRecord }> };
    assert.deepEqual(Object.keys(latest.assets), ASSET_LIST);
    assert.equal(latest.assets.HYPE.latest_forecast.pair, "HYPEUSD");
    const hist = await (await fetch(`${base}/api/forecaster/history?asset=eth&limit=5`, { headers: auth })).json() as { asset: string; rows: unknown[] };
    assert.equal(hist.asset, "ETH");
    assert.equal(hist.rows.length, 1);
    assert.equal((await fetch(`${base}/api/forecaster/history?asset=DOGE`, { headers: auth })).status, 400);
    assert.equal((await fetch(`${base}/api/forecaster/nope`, { headers: auth })).status, 404);
  } finally {
    server.close();
  }
});

test("data lives under the desk data dir unless FORECASTER_DATA_DIR is set", () => {
  assert.equal(forecasterRoot({ MONEY_DESK_DATA_DIR: "/tmp/desk" }), path.join("/tmp/desk", "forecaster"));
  assert.equal(forecasterRoot({ FORECASTER_DATA_DIR: "/tmp/fc" }), "/tmp/fc");
});
