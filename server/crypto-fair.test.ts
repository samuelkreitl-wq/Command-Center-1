import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalCdf } from "../money-os-desk/src/lib/pricing.js";
import { forecastCoverage, forecastFairYes } from "./crypto-fair.js";
import { loadRows, type ForecastRecord } from "./forecaster.js";
import type { AssetSnap } from "./fair.js";
import { runScan, serverEdgeFor } from "./scan.js";

const CREATED = "2026-12-07T12:00:20-05:00";
const TARGET = "2026-12-07T13:00-05:00";
const CLOSE = "2026-12-07T18:00:00.000Z"; // 13:00 ET
const NOW = Date.parse("2026-12-07T17:30:20.000Z"); // 12:30:20 ET, half the horizon left

function forecast(over: Partial<ForecastRecord> = {}): ForecastRecord {
  return {
    forecast_id: "BTC-2026-12-07T12:00-05:00", asset: "BTC", pair: "XBTUSD", forecast_hour_et: "2026-12-07T12:00-05:00",
    target_time_et: TARGET, created_at_et: CREATED, run_id: "t", model_version: "heuristic-v1", start_price: 100,
    spot_last_trade_et: CREATED, last_completed_candle: { hour_et: "x", open: 1, high: 1, low: 1, close: 1, volume: 1 },
    data_source: "t", predicted_price: 100.4, predicted_low: 99, predicted_high: 101.8, direction: "UP", confidence: 0.6,
    sideways_band_pct: 0.1, expected_return_pct: 0.4, main_factors: [], indicators: {}, ...over,
  };
}

function snap(price: number): AssetSnap {
  const q = (source: string) => ({ price, ts: new Date(NOW).toISOString(), source, receivedAt: new Date(NOW).toISOString() });
  return { symbol: "BTC", kraken: q("Kraken XBTUSD last"), coinbase: q("Coinbase BTC-USD spot"), sigma60: 0.001, sigma240: 0.001, proxy: "proxy" };
}

test("hourly fair value comes from the forecast's drift and 1-sigma width, scaled to the time left", () => {
  const f = forecast();
  const fair = forecastFairYes({ forecast: f, snap: snap(100.2), strike: 100.5, closeTime: CLOSE, nowMs: NOW });
  assert.ok(fair);
  const horizon = Date.parse(TARGET) - Date.parse(CREATED);
  const frac = (Date.parse(CLOSE) - NOW) / horizon;
  const sigma = ((101.8 - 99) / 2 / 100) * Math.sqrt(frac);
  const at = (factor: number) => normalCdf((Math.log(100.2 / 100.5) + 0.004 * frac) / (sigma * factor));
  assert.ok(Math.abs(fair.fairYes - Math.min(at(0.8), at(1), at(1.25))) < 1e-12);
  assert.ok(fair.source.includes(`forecast P(above strike) ${(at(1) * 100).toFixed(1)}%`));
  assert.equal(fair.variants.length, 6); // Kraken + Coinbase × sigma 0.8, 1, 1.25
  assert.ok(fair.range[0] <= fair.fairYes && fair.fairYes <= fair.range[1]);
  assert.match(fair.source, /forecast-backed/);
  // a bullish forecast gives a higher YES probability than the same spot with a bearish one
  const bear = forecastFairYes({ forecast: forecast({ expected_return_pct: -0.4 }), snap: snap(100.2), strike: 100.5, closeTime: CLOSE, nowMs: NOW });
  assert.ok(bear && bear.fairYes < fair.fairYes);
});

test("a market that does not close at the forecast's :00 ET target is not priced", () => {
  assert.equal(forecastCoverage(forecast(), CLOSE), "ok");
  assert.equal(forecastCoverage(forecast(), "2026-12-07T19:00:00.000Z"), "beyond_horizon");
  assert.equal(forecastCoverage(undefined, CLOSE), "no_forecast");
  assert.equal(forecastFairYes({ forecast: forecast(), snap: snap(100), strike: 100, closeTime: "2026-12-07T19:00:00.000Z", nowMs: NOW }), null);
});

/** Fake Kalshi + Kraken + Coinbase for one hourly BTC market closing 13:00 ET and one closing an hour later. */
function mockGet(askYes: string, bidYes = "0.1800") {
  const H = Date.parse("2026-12-07T17:00:00.000Z");
  const nowIso = new Date(NOW).toISOString();
  const market = (ticker: string, close: string) => ({
    ticker, event_ticker: ticker.split("-").slice(0, 2).join("-"), title: "Bitcoin price at 1pm?", floor_strike: 100.5,
    yes_ask_dollars: askYes, yes_bid_dollars: bidYes, no_ask_dollars: "0.7600", yes_ask_size_fp: "400", exchange_index: 2,
    rules_primary: "If the simple average of CF Benchmarks' BRTI is above the strike, the market resolves to Yes.",
    close_time: close, open_time: nowIso, status: "active",
  });
  return async (url: string) => {
    if (url.includes("/series")) return { series: [{ ticker: "KXBTCD", title: "BTC hourly", category: "Crypto", fee_multiplier: 1, fee_type: "quadratic", exchange_index: 2 }] };
    if (url.includes("series_ticker=KXBTCD")) return { markets: [market("KXBTCD-26DEC0713-T100.50", CLOSE), market("KXBTCD-26DEC0714-T100.50", "2026-12-07T19:00:00.000Z")] };
    if (url.includes("/markets?") || url.includes("series_ticker=")) return { markets: [] };
    if (url.includes("/orderbook")) return { orderbook_fp: { yes_dollars: [[bidYes, "400"]], no_dollars: [[(1 - Number(askYes)).toFixed(4), "400"]] } };
    const pair = new URL(url).searchParams.get("pair") || "XBTUSD";
    if (url.includes("api.kraken.com") && url.includes("/Ticker")) return { error: [], result: { [pair]: { c: ["100.20", "1"] } } };
    if (url.includes("api.kraken.com") && url.includes("/Trades")) return { error: [], result: { [pair]: [["100.2", "1", NOW / 1000 - 3, "b", "l", ""]], last: "1" } };
    if (url.includes("api.kraken.com") && url.includes("interval=60")) {
      const rows = Array.from({ length: 100 }, (_, i) => {
        const t = (H - (100 - i) * 3_600_000) / 1000;
        const c = 100 + Math.sin(i / 5) * 0.6;
        return [t, c - 0.1, c + 0.3, c - 0.3, c, c, 20, 5];
      });
      return { error: [], result: { [pair]: rows, last: H / 1000 } };
    }
    if (url.includes("api.kraken.com") && url.includes("OHLC")) {
      const closes = Array.from({ length: 240 }, (_, i) => 100.2 + Math.sin(i) * 0.02);
      return { error: [], result: { [pair]: closes.map((c, i) => [1_700_000_000 + i * 60, c, c, c, c, c, 1, 1]) } };
    }
    if (url.includes("coinbase.com")) return { price: "100.20", time: nowIso };
    throw new Error(`unexpected ${url}`);
  };
}

test("the scan prices an hourly BTC market from the forecast, not the flat model, with fees and quarter-Kelly", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "desk-fc-"));
  const report = await runScan({
    env: { MONEY_DESK_DATA_DIR: root, MONEY_DESK_ASSUMED_BANKROLL: "1000", WEATHER_BLOCKED: "true", MONEYBOT_SETTINGS_PATH: path.join(root, "settings.json") },
    now: new Date(NOW), get: mockGet("0.2000") as typeof import("./net.js").fetchJson, root, positions: [],
  });
  const pick = [...report.pass, ...report.watch].find((row) => row.market.ticker === "KXBTCD-26DEC0713-T100.50");
  assert.ok(pick, JSON.stringify(report.errors));
  assert.equal(pick.model, "crypto forecast");
  assert.match(String(pick.fair_prob_source), /forecast-backed/);
  assert.equal(pick.side, "YES");
  // the stored forecast is the one that priced it
  const stored = loadRows<ForecastRecord>(path.join(root, "forecaster"), "forecasts", "BTC");
  assert.equal(stored.length, 1);
  assert.ok((pick.fair_prob ?? 0) > 0.2);
  assert.ok(pick.edge.cents_per_contract_after_fees > 2);
  assert.ok(pick.stake_suggestion.contracts > 0);
  // quarter-Kelly of the assumed $1,000: never above 25% of full Kelly, fee included in the edge
  const fair = pick.fair_prob as number;
  const full = (fair - 0.2) / 0.8;
  assert.ok(pick.stake_suggestion.contracts * 0.2 <= 0.25 * full * 1000 + 1e-9);
  assert.ok(pick.price < 0.25 && pick.stake_suggestion.contracts * 0.2 <= 0.05 * 1000 + 1e-9); // longshot cap
  // the market that closes after the forecast target is not priced and the scan says so
  assert.equal([...report.pass, ...report.watch].some((row) => row.market.ticker === "KXBTCD-26DEC0714-T100.50"), false);
  assert.ok(report.errors.some((e) => /close after the forecast/.test(e)));
  assert.equal(report.pass.some((row) => /KXHIGH/.test(row.market.ticker || "")), false);
});

test("a pick that sizes to zero contracts is WATCH, not PASS", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "desk-fc-"));
  const report = await runScan({
    env: { MONEY_DESK_DATA_DIR: root, MONEY_DESK_ASSUMED_BANKROLL: "2", MONEYBOT_SETTINGS_PATH: path.join(root, "settings.json") },
    now: new Date(NOW), get: mockGet("0.1500", "0.1300") as typeof import("./net.js").fetchJson, root, positions: [],
  });
  assert.equal(report.pass.some((row) => row.model === "crypto forecast"), false);
  const watched = report.watch.find((row) => row.model === "crypto forecast");
  assert.ok(watched, JSON.stringify(report.coverage));
  assert.equal(watched.stake_suggestion.contracts, 0);
  assert.match(String(watched.watch_trigger), /sizes to 0 contracts/);
});

test("no forecast means no hourly crypto pick, never a flat estimate", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "desk-fc-"));
  const base = mockGet("0.2000");
  const get = async (url: string) => {
    if (url.includes("interval=60") || url.includes("/Trades")) throw new Error("Kraken forecast feed down");
    return base(url);
  };
  const report = await runScan({ env: { MONEY_DESK_DATA_DIR: root, MONEY_DESK_ASSUMED_BANKROLL: "1000", MONEYBOT_SETTINGS_PATH: path.join(root, "settings.json") }, now: new Date(NOW), get: get as typeof import("./net.js").fetchJson, root, positions: [] });
  assert.equal([...report.pass, ...report.watch].some((row) => /^KXBTCD/.test(row.market.ticker || "") && row.model !== "no model"), false);
  assert.ok(report.errors.some((e) => /no current forecast/.test(e)));
});

test("the order-gate edge uses the same forecast-backed fair value", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "desk-fc-"));
  const realNow = Date.now;
  Date.now = () => NOW;
  try {
    const base = mockGet("0.2000");
    const get = async (url: string) => (url.includes("/markets/KXBTCD") ? { market: JSON.parse(JSON.stringify((await base("series_ticker=KXBTCD") as { markets: unknown[] }).markets[0])) } : base(url));
    const edge = await serverEdgeFor("KXBTCD-26DEC0713-T100.50", "YES", 0.2, 10, get as typeof import("./net.js").fetchJson, { FORECASTER_DATA_DIR: path.join(root, "f") });
    const stored = loadRows<ForecastRecord>(path.join(root, "f"), "forecasts", "BTC");
    assert.equal(stored.length, 1);
    assert.ok(edge != null && edge > 2);
  } finally {
    Date.now = realNow;
  }
});
