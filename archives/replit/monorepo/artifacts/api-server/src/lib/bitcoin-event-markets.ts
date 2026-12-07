import { randomUUID } from "node:crypto";
import { tradingDb } from "./trading-db";
import { logger } from "./logger";

type Contract = {
  id: string; venue: string; title: string; underlying: string;
  yesBid: number | null; yesAsk: number | null; noBid: number | null; noAsk: number | null;
  yesBidSize: number | null; yesAskSize: number | null; noBidSize: number | null; noAskSize: number | null;
  tickSize: number | null; minimumContracts: number;
  feeType: string; feeMultiplier: number | null;
  yesProbability: number | null; noProbability: number | null; spread: number | null;
  volume: number | null; liquidity: number | null; updatedAt: string | null; closeAt: string | null;
  bookCapturedAt: string | null;
  threshold: number | null; direction: string; settlementSource: string; resolutionRule: string;
  feeStatus: string; termsUrl: string | null; matchStatus: string; mismatchReasons: string[];
};
type Provider = { venue: string; state: string; detail: string; checkedAt: string };
type Snapshot = { capturedAt: string; providers: Provider[]; markets: Contract[]; equivalentPairs: Array<{left: string;right: string}> };
const db = tradingDb;
let initialized = false;
let lastSnapshot: Snapshot | null = null;
let lastAttempt = 0;
let pending: Promise<Snapshot | null> | null = null;

function initialize() {
  if (initialized) return;
  db.exec(`CREATE TABLE IF NOT EXISTS btc_event_market_observations (
    id TEXT PRIMARY KEY, venue TEXT NOT NULL, market_id TEXT NOT NULL, observed_at TEXT,
    captured_at TEXT NOT NULL, payload_json TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS btc_event_market_history_idx
    ON btc_event_market_observations(venue,market_id,captured_at DESC);`);
  initialized = true;
}

async function getJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { "User-Agent": "CommandCenter/1.0" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}
const validPrice = (value: unknown): number | null => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : null;
};
const finite = (value: unknown): number | null => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};
function normalizeYes(yes: number | null, no: number | null) {
  const total = (yes ?? 0) + (no ?? 0);
  return total > 0 ? { yes: (yes ?? 0) / total, no: (no ?? 0) / total } : { yes: null, no: null };
}
function identical(a: Contract, b: Contract) {
  return a.threshold !== null && b.threshold !== null
    && a.underlying === b.underlying && a.threshold === b.threshold && a.direction === b.direction
    && a.closeAt === b.closeAt && a.settlementSource === b.settlementSource
    && a.resolutionRule === b.resolutionRule;
}

async function collect(): Promise<Snapshot> {
  const capturedAt = new Date().toISOString();
  const checks = await Promise.allSettled([
    getJson("https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXBTCD&status=open&limit=1000"),
    getJson("https://gamma-api.polymarket.com/public-search?q=bitcoin&limit=100"),
  ]);
  const providers: Provider[] = [];
  const contracts: Contract[] = [];

  if (checks[0].status === "fulfilled") {
    const data = checks[0].value as { markets?: Array<Record<string, unknown>> };
    let kalshiFeeType = "";
    let kalshiFeeMultiplier: number | null = null;
    try {
      const series = await getJson("https://api.elections.kalshi.com/trade-api/v2/series/KXBTCD") as { series?: Record<string, unknown> };
      kalshiFeeType = String(series.series?.fee_type ?? "");
      kalshiFeeMultiplier = finite(series.series?.fee_multiplier);
    } catch { /* Do not simulate fills without the venue's current fee metadata. */ }
    const candidates = (data.markets ?? []).filter((item) => item.status === "active").map((item): Contract => {
      const yesBid = validPrice(item.yes_bid_dollars), yesAsk = validPrice(item.yes_ask_dollars);
      const noBid = validPrice(item.no_bid_dollars), noAsk = validPrice(item.no_ask_dollars);
      const normalized = normalizeYes(
        yesBid !== null && yesAsk !== null ? (yesBid + yesAsk) / 2 : null,
        noBid !== null && noAsk !== null ? (noBid + noAsk) / 2 : null,
      );
      const subtitle = String(item.subtitle ?? "");
      const thresholdText = subtitle.match(/\$([\d,]+(?:\.\d+)?)/)?.[1];
      const title = `${String(item.title ?? "")} ${subtitle}`.trim();
      return {
        id: String(item.ticker ?? ""), venue: "Kalshi", title, underlying: "BTC/USD", yesBid, yesAsk, noBid, noAsk,
        bookCapturedAt: null,
        yesBidSize: finite(item.yes_bid_size_fp), yesAskSize: finite(item.yes_ask_size_fp),
        noBidSize: finite(item.no_bid_size_fp), noAskSize: finite(item.no_ask_size_fp),
        tickSize: finite((item.price_ranges as Array<Record<string, unknown>> | undefined)?.[0]?.step) ?? 0.01,
        minimumContracts: 1, feeType: kalshiFeeType, feeMultiplier: kalshiFeeMultiplier,
        yesProbability: normalized.yes, noProbability: normalized.no,
        spread: yesBid !== null && yesAsk !== null ? yesAsk - yesBid : null,
        volume: finite(item.volume_24h_fp ?? item.volume_24h ?? item.volume_fp ?? item.volume),
        liquidity: finite(item.open_interest_fp),
        updatedAt: typeof item.updated_time === "string" ? item.updated_time : null,
        closeAt: typeof item.expected_expiration_time === "string" ? item.expected_expiration_time : (typeof item.close_time === "string" ? item.close_time : null),
        threshold: thresholdText ? Number(thresholdText.replaceAll(",", "")) : null,
        direction: "above-at-expiration",
        settlementSource: "CF Benchmarks BRTI",
        resolutionRule: "BTC/USD simple average of CF BRTI for the 60 seconds before the specified expiration time; missing data resolves No.",
        feeStatus: kalshiFeeType === "quadratic" && kalshiFeeMultiplier !== null ? `Kalshi ${kalshiFeeType} fee; multiplier ${kalshiFeeMultiplier}; simulated with conservative cent rounding` : "Venue fee metadata unavailable; simulation disabled",
        termsUrl: "https://assets.kalshi.com/contract_terms/BTC.pdf",
        matchStatus: "unmatched",
        mismatchReasons: [],
      };
    });
    candidates.sort((a, b) => {
      const aDate = Date.parse(a.closeAt ?? ""), bDate = Date.parse(b.closeAt ?? "");
      return (Number.isFinite(aDate) ? aDate : Infinity) - (Number.isFinite(bDate) ? bDate : Infinity);
    });
    const selected = candidates.slice(0, 10);
    const books = await Promise.allSettled(selected.map((market) => getJson(`https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(market.id)}/orderbook`)));
    books.forEach((result, index) => {
      const market = selected[index];
      if (!market) return;
      if (result.status !== "fulfilled") {
        market.yesBid = market.yesAsk = market.noBid = market.noAsk = null;
        market.yesBidSize = market.yesAskSize = market.noBidSize = market.noAskSize = null;
        market.spread = null;
        return;
      }
      const book = result.value as { orderbook_fp?: { yes_dollars?: Array<[string, string]>; no_dollars?: Array<[string, string]> } };
      const yesLevels = book.orderbook_fp?.yes_dollars ?? [];
      const noLevels = book.orderbook_fp?.no_dollars ?? [];
      const bestYes = yesLevels.at(-1), bestNo = noLevels.at(-1);
      market.yesBid = bestYes ? validPrice(bestYes[0]) : null;
      market.yesBidSize = bestYes ? finite(bestYes[1]) : null;
      market.noBid = bestNo ? validPrice(bestNo[0]) : null;
      market.noBidSize = bestNo ? finite(bestNo[1]) : null;
      market.yesAsk = market.noBid === null ? null : 1 - market.noBid;
      market.yesAskSize = market.noBidSize;
      market.noAsk = market.yesBid === null ? null : 1 - market.yesBid;
      market.noAskSize = market.yesBidSize;
      market.spread = market.yesAsk !== null && market.yesBid !== null ? Math.max(0, market.yesAsk - market.yesBid) : null;
      const normalized = normalizeYes(market.yesBid !== null && market.yesAsk !== null ? (market.yesBid + market.yesAsk) / 2 : null,
        market.noBid !== null && market.noAsk !== null ? (market.noBid + market.noAsk) / 2 : null);
      market.yesProbability = normalized.yes;
      market.noProbability = normalized.no;
      market.bookCapturedAt = capturedAt;
    });
    contracts.push(...selected);
    const availableBooks = books.filter((book) => book.status === "fulfilled").length;
    providers.push({ venue: "Kalshi", state: availableBooks ? "live" : "unavailable", detail: `${availableBooks}/${selected.length} public BTC order books fetched; venue update and collection times are kept separate.`, checkedAt: capturedAt });
  } else {
    providers.push({ venue: "Kalshi", state: "unavailable", detail: checks[0].reason instanceof Error ? checks[0].reason.message : "Public listing unavailable; no cached quote substituted.", checkedAt: capturedAt });
  }

  if (checks[1].status === "fulfilled") {
    const data = checks[1].value as { events?: Array<Record<string, unknown>> };
    const candidates: Contract[] = [];
    for (const event of data.events ?? []) {
      for (const market of (Array.isArray(event.markets) ? event.markets : []) as Array<Record<string, unknown>>) {
        if (!market.active || market.closed || !/bitcoin|btc/i.test(`${event.title ?? ""} ${market.question ?? ""}`)) continue;
        let outcomes: string[] = [], prices: string[] = [];
        try { outcomes = JSON.parse(String(market.outcomes ?? "[]")); prices = JSON.parse(String(market.outcomePrices ?? "[]")); } catch { continue; }
        const yesIndex = outcomes.findIndex((outcome) => /^(yes|up)$/i.test(outcome));
        const noIndex = outcomes.findIndex((outcome) => /^(no|down)$/i.test(outcome));
        if (yesIndex < 0 || noIndex < 0) continue;
        const yes = validPrice(prices[yesIndex]), no = validPrice(prices[noIndex]);
        const normalized = normalizeYes(yes, no);
        const question = String(market.question ?? event.title ?? "");
        const description = String(market.description ?? event.description ?? "");
        const thresholdText = question.match(/\$([\d,]+(?:\.\d+)?)/)?.[1];
        const source = /binance/i.test(description) ? "Binance BTC/USDT" : "Resolution source not identified";
        const direction = /\bdip\b|\blow\b/i.test(question) ? "touch-low"
          : /\breach\b|\babove\b|\breach\b|\bhit\b/i.test(question) ? "touch-high" : "directional";
        candidates.push({
          id: String(market.id ?? market.slug ?? ""), venue: "Polymarket", title: question, underlying: "BTC/USD",
          bookCapturedAt: null,
          yesBid: null, yesAsk: null, noBid: null, noAsk: null,
          yesBidSize: null, yesAskSize: null, noBidSize: null, noAskSize: null,
          tickSize: null, minimumContracts: 1,
          feeType: "unknown", feeMultiplier: null,
          yesProbability: normalized.yes, noProbability: normalized.no,
          spread: finite(market.spread), volume: finite(market.volume), liquidity: finite(market.liquidity),
          updatedAt: typeof market.updatedAt === "string" ? market.updatedAt : null,
          closeAt: typeof market.endDate === "string" ? market.endDate : null,
          threshold: thresholdText ? Number(thresholdText.replaceAll(",", "")) : null,
          direction, settlementSource: source, resolutionRule: description.slice(0, 700),
          feeStatus: market.feesEnabled === true ? "Fees enabled; rate not independently calculated" : "Fee status not stated by listing",
          termsUrl: `https://polymarket.com/event/${String(market.slug ?? "")}`,
          matchStatus: "unmatched", mismatchReasons: [],
        });
      }
    }
    candidates.sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
    contracts.push(...candidates.slice(0, 10));
    providers.push({ venue: "Polymarket", state: "live", detail: "Public market catalog is reachable; current BTC contracts use their own stated settlement rules.", checkedAt: capturedAt });
  } else {
    providers.push({ venue: "Polymarket", state: "unavailable", detail: checks[1].reason instanceof Error ? checks[1].reason.message : "Public catalog unavailable; no cached quote substituted.", checkedAt: capturedAt });
  }

  providers.push({
    venue: "DraftKings Predictions", state: "unavailable",
    detail: "No public market feed was verified. The official availability page returned HTTP 403 here; account, regional access, terms, and BTC market listings remain unverified.",
    checkedAt: capturedAt,
  });

  const equivalentPairs: Snapshot["equivalentPairs"] = [];
  for (const left of contracts.filter((market) => market.venue === "Kalshi")) {
    for (const right of contracts.filter((market) => market.venue !== left.venue)) {
      if (identical(left, right)) {
        left.matchStatus = right.matchStatus = "equivalent";
        equivalentPairs.push({ left: left.id, right: right.id });
      } else {
        const reasons = [
          left.underlying !== right.underlying ? "underlying differs" : "",
          left.threshold !== right.threshold ? "threshold differs" : "",
          left.direction !== right.direction ? "event direction/condition differs" : "",
          left.closeAt !== right.closeAt ? "expiration time differs" : "",
          left.settlementSource !== right.settlementSource ? "settlement source differs" : "",
          left.resolutionRule !== right.resolutionRule ? "resolution rules differ" : "",
        ].filter(Boolean);
        left.mismatchReasons = [...new Set([...left.mismatchReasons, ...reasons])];
        right.mismatchReasons = [...new Set([...right.mismatchReasons, ...reasons])];
      }
    }
  }

  const insert = db.prepare("INSERT INTO btc_event_market_observations (id,venue,market_id,observed_at,captured_at,payload_json) VALUES (?,?,?,?,?,?)");
  const save = db.transaction(() => {
    for (const market of contracts) insert.run(randomUUID(), market.venue, market.id, market.updatedAt, capturedAt, JSON.stringify(market));
  });
  save();
  return { capturedAt, providers, markets: contracts, equivalentPairs };
}

export async function getBitcoinEventMarkets() {
  initialize();
  if (Date.now() - lastAttempt >= 4 * 60_000) {
    if (!pending) {
      lastAttempt = Date.now();
      pending = collect().then((snapshot) => (lastSnapshot = snapshot)).catch((error) => {
        logger.warn({ err: error }, "Bitcoin event-market refresh failed");
        return null;
      }).finally(() => { pending = null; });
    }
    lastSnapshot = await pending;
  } else if (pending) {
    lastSnapshot = await pending;
  }
  const snapshot = lastSnapshot;
  if (!snapshot) return { capturedAt: null, providers: [], markets: [], equivalentPairs: [], error: "Event-market sources are unavailable." };
  const markets = snapshot.markets.map((market) => {
    const historyRows = db.prepare(`SELECT captured_at AS capturedAt, observed_at AS observedAt, payload_json AS payload
      FROM btc_event_market_observations WHERE venue=? AND market_id=? ORDER BY captured_at DESC LIMIT 12`)
      .all(market.venue, market.id) as Array<{ capturedAt: string; observedAt: string | null; payload: string }>;
    const history = historyRows.map((item) => {
      try {
        const payload = JSON.parse(item.payload) as { yesProbability?: number | null; spread?: number | null };
        return { capturedAt: item.capturedAt, observedAt: item.observedAt, yesProbability: payload.yesProbability ?? null, spread: payload.spread ?? null };
      } catch { return { capturedAt: item.capturedAt, observedAt: item.observedAt, yesProbability: null, spread: null }; }
    });
    const freshnessTime = market.bookCapturedAt ?? market.updatedAt;
    const stale = !freshnessTime || Date.now() - Date.parse(freshnessTime) > 6 * 60_000;
    return { ...market, freshness: stale ? "stale" : "current", history };
  });
  return { ...snapshot, markets, comparisonNotice: snapshot.equivalentPairs.length
    ? "Exact contract matches were found. No fee-adjusted discrepancy is estimated until executable prices and fee schedules are verified."
    : "No equivalent cross-venue BTC contracts are verified in this snapshot. No cross-venue probability difference or arbitrage claim is calculated." };
}

export function latestBitcoinEventMarketEvidence() {
  initialize();
  return (db.prepare(`SELECT venue, market_id AS marketId, observed_at AS observedAt,
      captured_at AS capturedAt, payload_json AS payload
    FROM btc_event_market_observations ORDER BY captured_at DESC LIMIT 16`)
    .all() as Array<{ venue: string; marketId: string; observedAt: string | null; capturedAt: string; payload: string }>)
    .map((row) => {
      try {
        const market = JSON.parse(row.payload) as Record<string, unknown>;
        return { venue: row.venue, marketId: row.marketId, capturedAt: row.capturedAt, observedAt: row.observedAt, title: market.title, yesProbability: market.yesProbability, settlementSource: market.settlementSource, matchStatus: market.matchStatus };
      } catch { return { venue: row.venue, marketId: row.marketId, capturedAt: row.capturedAt, observedAt: row.observedAt, payloadUnavailable: true }; }
    });
}

export function startBitcoinEventMarketCollector() {
  const refresh = () => { void getBitcoinEventMarkets().catch((error) => logger.error({ err: error }, "Bitcoin event-market collector failed")); };
  refresh();
  return setInterval(refresh, 5 * 60_000);
}
