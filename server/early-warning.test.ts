import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { observableInputs, replay, LIVE_ONLY_REASON, type RawData } from "./early-warning-backtest.js";
import { EMPTY_MEMORY, evaluate, RECOVERY_TARGET_USD, type Candle, type EwInputs } from "./early-warning-signals.js";
import { headlineId, parseCoinbaseCandles, parseDvol, parseFarside, parseFeed, parseOkxLiquidations, SourceCache } from "./early-warning-sources.js";
import { alertFor, buildEarlyWarningPayload, evaluateOutcome, msUntilNextSlot, runEarlyWarningCheck } from "./early-warning.js";
import { appendRun, computeGaps, ewRoot, recordHeadlines, type AlertEvent } from "./early-warning-store.js";

const HOUR = 3_600_000;
const fixture = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "early-warning-dec2026.json"), "utf8")) as RawData;

function flatCandles(end: number, hours: number, price = 60_000): Candle[] {
  return Array.from({ length: hours }, (_, i) => {
    const t = end - (hours - i) * HOUR;
    const wiggle = Math.sin(i) * 60;
    return { t, o: price + wiggle, h: price + wiggle + 80, l: price + wiggle - 80, c: price + wiggle + 10, v: 100 };
  });
}

function baseInputs(at: number, candles: Candle[] | null): EwInputs {
  return { at, candles, candleSource: "test", spot: [], dvol: null, openInterest: null, funding: null, liquidations: null, book: null, depthBaselineUsd: null, news: null, etf: null, fearGreed: null, unavailable: {} };
}

test("replay inputs never include data from after the evaluation hour", () => {
  const at = Date.parse("2026-12-03T09:00:00Z");
  const inputs = observableInputs(fixture, at);
  assert.ok(inputs.candles && inputs.candles.length > 52);
  assert.ok(inputs.candles!.every((candle) => candle.t + HOUR <= at), "only closed candles");
  assert.ok(inputs.dvol!.every((point) => point.t <= at));
  assert.ok(inputs.openInterest!.every((point) => point.t <= at));
  assert.ok(inputs.funding!.every((point) => point.t <= at));
  // Fear & Greed for Dec 3 is not used on Dec 3; Dec 2's value is.
  assert.equal(inputs.fearGreed?.date, "2026-12-02");
  assert.equal(inputs.unavailable.liquidations, LIVE_ONLY_REASON);

  // Changing future data must not change the decision at `at`.
  const tampered: RawData = { ...fixture, candles: fixture.candles.map((candle) => candle.t >= at ? { ...candle, l: 1, c: 1, h: 1, o: 1, v: 1e9 } : candle) };
  const a = evaluate(observableInputs(fixture, at), EMPTY_MEMORY);
  const b = evaluate(observableInputs(tampered, at), EMPTY_MEMORY);
  assert.equal(a.crashScore, b.crashScore);
  assert.equal(a.state, b.state);
});

test("Dec 2026 replay: warning fires on Dec 3 before the Dec 4–5 low, with crash-side evidence", () => {
  const start = Date.parse("2026-12-01T00:00:00Z");
  const end = Date.parse("2026-12-05T09:00:00Z");
  const result = replay(fixture, start, end, end);
  const warning = result.alerts.find((alert) => alert.kind === "crash-warning");
  assert.ok(warning, "a crash warning is issued");
  assert.ok(warning!.at.startsWith("2026-12-03"), `warning at ${warning!.at}`);
  assert.ok(warning!.triggers.some((trigger) => trigger.startsWith("4-hour price shock")));
  assert.ok(warning!.triggers.every((trigger) => !trigger.startsWith("Level reclaimed")), "no recovery evidence on a crash alert");
  // No alert on Dec 1–2 (before the break).
  assert.ok(result.alerts.every((alert) => alert.at >= "2026-12-03"));
  const confirmed = result.outcomes.filter((outcome) => outcome.alertId === warning!.id && outcome.horizonHours === 24);
  assert.equal(confirmed[0]?.label, "confirmed");
  assert.ok(result.steps.every((step) => step.state !== "unknown"));
});

test("missing inputs are unavailable, never scored as zero risk, and no price means Unknown", () => {
  const at = Date.parse("2026-12-05T00:00:00Z");
  const a = evaluate(baseInputs(at, flatCandles(at, 200)), EMPTY_MEMORY);
  const dvol = a.components.find((item) => item.id === "volatility-jump")!;
  assert.equal(dvol.status, "unavailable");
  assert.equal(dvol.value, null);
  assert.ok(a.coverage.missing.some((item) => item.id === "etf-flows"));
  assert.equal(a.state, "normal");

  const none = evaluate(baseInputs(at, null), EMPTY_MEMORY);
  assert.equal(none.state, "unknown");
  assert.equal(none.crashScore, null);

  const short = evaluate(baseInputs(at, flatCandles(at, 20)), EMPTY_MEMORY);
  assert.equal(short.components.find((item) => item.id === "price-shock-4h")!.status, "unavailable");
});

test("state machine: watch, warning hysteresis, cooldown, recovery watch, $65k tracker label", () => {
  const at = Date.parse("2026-12-05T00:00:00Z");
  const candles = flatCandles(at, 200);
  // Crash the last 4 hours by 8% on heavy volume.
  for (let i = 1; i <= 4; i++) {
    const c = candles[candles.length - i];
    const p = 60_000 * (1 - 0.02 * (5 - i));
    Object.assign(c, { o: p + 300, h: p + 400, l: p - 200, c: p, v: 900 });
  }
  const crash = evaluate({ ...baseInputs(at, candles), dvol: [{ t: at - 24 * HOUR, v: 45 }, { t: at, v: 65 }] }, EMPTY_MEMORY);
  assert.equal(crash.state, "crash-warning");
  assert.ok((crash.crashScore ?? 0) >= 60);
  assert.equal(crash.scoreKind, "heuristic points (0–100), not a probability");
  assert.ok(crash.target.label.includes("user-set"));
  assert.equal(crash.target.target, RECOVERY_TARGET_USD);
  assert.ok(crash.target.note.includes("Not a forecast"));
  const alert = alertFor("normal", crash, "x");
  assert.equal(alert?.kind, "crash-warning");

  // One hour later with calm data: cooldown keeps crash-risk watch, not recovery.
  const later = at + HOUR;
  const calm = evaluate(baseInputs(later, flatCandles(later, 200, 55_000)), crash.memory);
  assert.equal(calm.state, "crash-risk-watch");
  assert.equal(alertFor(crash.state, calm, "y"), null, "a downgrade is not an alert");

  // Four hours after the last high score: recovery watch, and that is an alert.
  const after = at + 4 * HOUR;
  const recovered = evaluate(baseInputs(after, flatCandles(after, 200, 55_000)), calm.memory);
  assert.equal(recovered.state, "recovery-watch");
  assert.equal(alertFor(calm.state, recovered, "z")?.kind, "recovery-watch");
  assert.notEqual(recovered.recoveryScore, null);
});

test("outcomes: confirmed, false alarm, insufficient data; recovery failed on a new low", () => {
  const t0 = Date.parse("2026-12-01T00:00:00Z");
  const alert: AlertEvent = { id: "a", at: new Date(t0).toISOString(), kind: "crash-warning", fromState: "normal", price: 100, crashScore: 70, recoveryScore: null, triggers: [], crashLow: null };
  const mk = (low: number) => Array.from({ length: 30 }, (_, i) => ({ t: t0 + i * HOUR, o: 100, h: 101, l: i === 10 ? low : 99, c: 100, v: 1 }));
  assert.equal(evaluateOutcome(alert, 24, mk(94), t0 + 30 * HOUR)?.label, "confirmed");
  assert.equal(evaluateOutcome(alert, 24, mk(96), t0 + 30 * HOUR)?.label, "partial");
  assert.equal(evaluateOutcome(alert, 24, mk(98), t0 + 30 * HOUR)?.label, "false alarm");
  assert.equal(evaluateOutcome(alert, 24, mk(94), t0 + 10 * HOUR), null, "not before the horizon");
  assert.equal(evaluateOutcome(alert, 24, mk(94).slice(0, 5), t0 + 30 * HOUR)?.label, "insufficient data");
  const rec: AlertEvent = { ...alert, id: "r", kind: "recovery-watch", crashLow: 95 };
  assert.equal(evaluateOutcome(rec, 24, mk(94), t0 + 30 * HOUR)?.label, "failed");
});

test("parsers: Coinbase, DVOL stamped at close, OKX liquidations side/size, RSS and dedup, Farside block page", () => {
  const candles = parseCoinbaseCandles([[1_700_003_600, 9, 11, 10, 10.5, 2], [1_700_000_000, 8, 12, 9, 10, 3], ["bad"]]);
  assert.deepEqual(candles.map((c) => c.t), [1_700_000_000_000, 1_700_003_600_000]);
  assert.equal(candles[0].l, 8);
  const dvol = parseDvol({ result: { data: [[1000, 50, 52, 49, 51]] } });
  assert.deepEqual(dvol, [{ t: 1000 + HOUR, v: 51 }]);
  const now = 10 * HOUR;
  const liq = parseOkxLiquidations({ code: "0", data: [{ details: [
    { ts: String(now - 60_000), sz: "100", bkPx: "50000", posSide: "long", side: "sell" },
    { ts: String(now - 60_000), sz: "10", bkPx: "50000", posSide: "short", side: "buy" },
    { ts: String(now - 2 * HOUR), sz: "999", bkPx: "50000", posSide: "long", side: "sell" },
  ] }] }, now);
  assert.equal(liq.longUsd, 50_000);
  assert.equal(liq.shortUsd, 5_000);
  assert.equal(liq.orders, 2);
  assert.equal(liq.truncated, false);

  const xml = `<rss><channel><item><title><![CDATA[Bitcoin plunges &amp; liquidations hit $1B]]></title><link>https://x/1</link><pubDate>Thu, 03 Dec 2026 10:12:00 GMT</pubDate></item><item><title>Bitcoin plunges & liquidations hit $1B!</title><link>https://x/2</link></item></channel></rss>`;
  const items = parseFeed(xml, "Outlet", "media", "2026-12-03T11:00:00.000Z");
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "Bitcoin plunges & liquidations hit $1B");
  assert.equal(items[0].publishedAt, "2026-12-03T10:12:00.000Z");
  assert.equal(items[1].publishedAt, null);
  assert.equal(items[0].id, headlineId("bitcoin PLUNGES & liquidations hit $1B"), "dedup ignores case and punctuation");
  assert.throws(() => parseFarside("<html><body>Just a moment...</body></html>"), /bot protection/);
  assert.deepEqual(parseFarside("<table><tr><th>Date</th><th>IBIT</th><th>Total</th></tr><tr><td>02 Dec 2026</td><td>(10.0)</td><td>(612.5)</td></tr></table>"), { date: "02 Dec 2026", totalUsdMillions: -612.5 });
});

test("headline log is append-only and deduplicated; gaps and heartbeat alerts are reported", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ew-"));
  try {
    const env = { MONEY_DESK_DATA_DIR: dir };
    const root = ewRoot(env);
    const now = Date.parse("2026-12-05T12:00:00Z");
    const h = (title: string) => ({ id: headlineId(title), outlet: "O", kind: "media" as const, title, link: "", publishedAt: new Date(now - HOUR).toISOString(), firstSeenAt: new Date(now).toISOString() });
    recordHeadlines(root, [h("A crash"), h("B")], now);
    const second = recordHeadlines(root, [h("a CRASH"), h("C")], now);
    assert.equal(second.length, 3);
    assert.equal(readFileSync(path.join(root, "headlines.jsonl"), "utf8").trim().split("\n").length, 3);

    appendRun(root, { at: new Date(now - 60 * 60_000).toISOString(), ok: true, durationMs: 1, trigger: "schedule" });
    appendRun(root, { at: new Date(now - 55 * 60_000).toISOString(), ok: true, durationMs: 1, trigger: "schedule" });
    appendRun(root, { at: new Date(now - 20 * 60_000).toISOString(), ok: false, durationMs: 1, trigger: "schedule", error: "boom" });
    appendRun(root, { at: new Date(now - 15 * 60_000).toISOString(), ok: false, durationMs: 1, trigger: "schedule", error: "boom" });
    const gaps = computeGaps(JSON.parse(`[${readFileSync(path.join(root, "runs.jsonl"), "utf8").trim().split("\n").join(",")}]`), now);
    assert.equal(gaps.length, 2);
    assert.equal(gaps[0].open, true);
    assert.equal(gaps[1].minutes, 35);

    const payload = buildEarlyWarningPayload(env, now, false);
    assert.equal(payload.readOnly, true);
    assert.equal(payload.heartbeat.consecutiveFailures, 2);
    assert.equal(payload.heartbeat.lastSuccessAt, new Date(now - 55 * 60_000).toISOString());
    const messages = payload.alerts.map((alert) => alert.message).join(" | ");
    assert.match(messages, /not running/);
    assert.match(messages, /Heartbeat missed/);
    assert.match(messages, /2 checks in a row failed/);
    assert.match(payload.schedule.availability, /Not a 24\/7 service/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a live check with every source down records Unknown, not Normal, and an outage", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ew-"));
  try {
    const down = (id: string) => ({ id, name: id, kind: "price" as const, url: "https://example.invalid", maxAgeMinutes: 10, minIntervalMinutes: 5, fetch: async () => { throw Object.assign(new Error("HTTP 503"), { status: 503 }); } });
    const sources = {
      coinbaseCandles: down("coinbase-candles"), krakenCandles: down("kraken-candles"), krakenSpot: down("kraken-spot"), coinbaseBook: down("coinbase-book"), krakenDepth: down("kraken-depth"),
      dvol: down("deribit-dvol"), oi: down("okx-open-interest"), funding: down("okx-funding"), liquidations: down("okx-liquidations"), fearGreed: down("fear-greed"), etf: down("farside-etf"), feeds: [down("rss-x")],
    } as unknown as NonNullable<Parameters<typeof runEarlyWarningCheck>[1]>["sources"];
    const now = Date.parse("2026-12-05T12:00:00Z");
    const snap = await runEarlyWarningCheck("manual", { env: { MONEY_DESK_DATA_DIR: dir }, now: () => now, cache: new SourceCache(), sources });
    assert.equal(snap.assessment.state, "unknown");
    assert.equal(snap.assessment.crashScore, null);
    assert.ok(snap.sources.every((source) => source.status === "error"));
    const payload = buildEarlyWarningPayload({ MONEY_DESK_DATA_DIR: dir }, now + 60_000, true);
    assert.ok(payload.alerts.some((alert) => /Price data unavailable/.test(alert.message)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rate limiting: a 429 backs off and the source is not refetched inside its interval", async () => {
  const cache = new SourceCache();
  let calls = 0;
  const def = { id: "s", name: "s", kind: "price" as const, url: "u", maxAgeMinutes: 10, minIntervalMinutes: 5, fetch: async () => { calls++; throw Object.assign(new Error("HTTP 429"), { status: 429 }); } };
  const t = Date.parse("2026-12-05T12:00:00Z");
  const first = await cache.get(def, t);
  assert.equal(first.record.status, "rate-limited");
  assert.equal(first.value, null);
  await cache.get(def, t + 6 * 60_000);
  assert.equal(calls, 1, "still backing off after 6 minutes");
  assert.equal(msUntilNextSlot(Date.parse("2026-12-05T12:03:30Z")), 90_000);
});
