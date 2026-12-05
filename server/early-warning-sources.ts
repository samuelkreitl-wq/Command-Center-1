/**
 * Early-warning data sources: free, public, read-only endpoints. Each fetch records provenance
 * (url, fetchedAt, observedAt), respects a per-source minimum interval and backs off on HTTP 429.
 * A failed or stale source is reported as such; its value is never replaced with zero.
 */
import { createHash } from "node:crypto";
import { fetchJson, fetchText } from "./net.js";
import type { Candle, Headline, Point } from "./early-warning-signals.js";

export type SourceStatus = "ok" | "stale" | "rate-limited" | "error" | "blocked";

export type SourceRecord = {
  id: string;
  name: string;
  kind: "price" | "order-book" | "volatility" | "derivatives" | "liquidations" | "news-media" | "news-primary" | "etf-flows" | "sentiment";
  url: string;
  status: SourceStatus;
  /** When this process last attempted the source. */
  attemptedAt: string | null;
  /** When data was last fetched successfully (may be from cache within the min interval). */
  fetchedAt: string | null;
  /** Timestamp of the newest data point the source reported. */
  observedAt: string | null;
  ageMinutes: number | null;
  maxAgeMinutes: number;
  minIntervalMinutes: number;
  detail: string;
};

type Fetcher<T> = (now: number) => Promise<{ value: T; observedAt: number | null; detail: string }>;

type SourceDef<T> = {
  id: string;
  name: string;
  kind: SourceRecord["kind"];
  url: string;
  maxAgeMinutes: number;
  minIntervalMinutes: number;
  fetch: Fetcher<T>;
};

type CacheEntry = {
  value: unknown;
  fetchedAt: number;
  observedAt: number | null;
  detail: string;
  attemptedAt: number;
  backoffUntil: number;
  backoffMinutes: number;
  lastError: string | null;
  lastStatus: SourceStatus;
};

const MIN = 60_000;
const HOUR = 3_600_000;

/** Per-process cache with rate limiting. One instance is shared by the monitor. */
export class SourceCache {
  private entries = new Map<string, CacheEntry>();

  async get<T>(def: SourceDef<T>, now: number): Promise<{ value: T | null; record: SourceRecord }> {
    const entry = this.entries.get(def.id);
    const due = !entry || (now >= entry.backoffUntil && now - entry.attemptedAt >= def.minIntervalMinutes * MIN - 5_000);
    if (due) {
      const attemptedAt = now;
      try {
        const result = await def.fetch(now);
        this.entries.set(def.id, {
          value: result.value,
          fetchedAt: now,
          observedAt: result.observedAt,
          detail: result.detail,
          attemptedAt,
          backoffUntil: 0,
          backoffMinutes: 0,
          lastError: null,
          lastStatus: "ok",
        });
      } catch (error) {
        const status = (error as { status?: number }).status;
        const message = error instanceof Error ? error.message : String(error);
        const previous = entry ?? null;
        const rateLimited = status === 429;
        const blocked = (error as { blocked?: boolean }).blocked === true || status === 403 || status === 451;
        const backoffMinutes = rateLimited ? Math.min(60, Math.max(def.minIntervalMinutes * 2, (previous?.backoffMinutes ?? 0) * 2 || 10)) : 0;
        this.entries.set(def.id, {
          value: previous?.value ?? null,
          fetchedAt: previous?.fetchedAt ?? 0,
          observedAt: previous?.observedAt ?? null,
          detail: previous?.detail ?? "",
          attemptedAt,
          backoffUntil: rateLimited ? now + backoffMinutes * MIN : 0,
          backoffMinutes,
          lastError: message,
          lastStatus: rateLimited ? "rate-limited" : blocked ? "blocked" : "error",
        });
      }
    }
    const current = this.entries.get(def.id)!;
    const reference = current.observedAt ?? (current.fetchedAt || null);
    const ageMinutes = reference ? Math.max(0, Math.round((now - reference) / MIN)) : null;
    const hasValue = current.value !== null && current.fetchedAt > 0;
    const fresh = hasValue && ageMinutes !== null && ageMinutes <= def.maxAgeMinutes;
    let status: SourceStatus = current.lastStatus;
    if (status === "ok" && !fresh) status = "stale";
    const usable = fresh;
    const detail = current.lastError
      ? `${current.lastError}${hasValue ? ` · using data fetched ${new Date(current.fetchedAt).toISOString()}${fresh ? "" : " (too old to use)"}` : ""}${current.backoffUntil > now ? ` · backing off until ${new Date(current.backoffUntil).toISOString()}` : ""}`
      : `${current.detail}${!fresh && hasValue ? ` · newest data ${ageMinutes} min old (limit ${def.maxAgeMinutes})` : ""}`;
    return {
      value: usable ? current.value as T : null,
      record: {
        id: def.id,
        name: def.name,
        kind: def.kind,
        url: def.url,
        status: usable && current.lastError ? "ok" : status,
        attemptedAt: new Date(current.attemptedAt).toISOString(),
        fetchedAt: current.fetchedAt ? new Date(current.fetchedAt).toISOString() : null,
        observedAt: current.observedAt ? new Date(current.observedAt).toISOString() : null,
        ageMinutes,
        maxAgeMinutes: def.maxAgeMinutes,
        minIntervalMinutes: def.minIntervalMinutes,
        detail,
      },
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Parsers (exported for tests and the backtest)
// ---------------------------------------------------------------------------------------------

/** Coinbase /candles rows: [time(s), low, high, open, close, volume], newest first. */
export function parseCoinbaseCandles(rows: unknown): Candle[] {
  if (!Array.isArray(rows)) throw new Error("Coinbase candles: unexpected response");
  return rows
    .filter((row): row is number[] => Array.isArray(row) && row.length >= 6 && row.every((value) => typeof value === "number" && Number.isFinite(value)))
    .map((row) => ({ t: row[0] * 1000, l: row[1], h: row[2], o: row[3], c: row[4], v: row[5] }))
    .sort((a, b) => a.t - b.t);
}

/** Kraken OHLC rows: [time(s), open, high, low, close, vwap, volume, count]. Last row is forming. */
export function parseKrakenOhlc(payload: unknown): Candle[] {
  const result = (payload as { error?: string[]; result?: Record<string, unknown> })?.result;
  const errors = (payload as { error?: string[] })?.error;
  if (errors?.length) throw new Error(`Kraken: ${errors.join(", ")}`);
  const key = result ? Object.keys(result).find((name) => name !== "last") : undefined;
  const rows = key ? result![key] : null;
  if (!Array.isArray(rows)) throw new Error("Kraken OHLC: unexpected response");
  return rows.map((row) => {
    const r = row as Array<string | number>;
    return { t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[6]) };
  }).filter((c) => [c.t, c.o, c.h, c.l, c.c, c.v].every(Number.isFinite));
}

/** Deribit DVOL rows [startMs, open, high, low, close] → points stamped at bar close. */
export function parseDvol(payload: unknown, resolutionMs = HOUR): Point[] {
  const rows = (payload as { result?: { data?: unknown[] } })?.result?.data;
  if (!Array.isArray(rows)) throw new Error("Deribit DVOL: unexpected response");
  return rows
    .map((row) => row as number[])
    .filter((row) => Array.isArray(row) && Number.isFinite(row[0]) && Number.isFinite(row[4]))
    .map((row) => ({ t: row[0] + resolutionMs, v: row[4] }))
    .sort((a, b) => a.t - b.t);
}

/** OKX rubik OI history rows [tsMs, oiContracts, oiCcy, oiUsd] → USD points stamped at ts + 1h (conservative). */
export function parseOkxOiHistory(payload: unknown): Point[] {
  const body = payload as { code?: string; data?: unknown[]; msg?: string };
  if (body?.code !== "0" || !Array.isArray(body.data)) throw new Error(`OKX OI: ${body?.msg || "unexpected response"}`);
  return body.data
    .map((row) => row as string[])
    .map((row) => ({ t: Number(row[0]) + HOUR, v: Number(row[3]) }))
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0)
    .sort((a, b) => a.t - b.t);
}

export function parseOkxFunding(payload: unknown): Point[] {
  const body = payload as { code?: string; data?: Array<Record<string, string>>; msg?: string };
  if (body?.code !== "0" || !Array.isArray(body.data)) throw new Error(`OKX funding: ${body?.msg || "unexpected response"}`);
  return body.data
    .map((row) => ({ t: Number(row.fundingTime), v: Number(row.realizedRate ?? row.fundingRate) }))
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v))
    .sort((a, b) => a.t - b.t);
}

/** OKX liquidation orders for BTC-USDT-SWAP. Contract value is 0.01 BTC. */
export function parseOkxLiquidations(payload: unknown, now: number, windowMs = HOUR) {
  const body = payload as { code?: string; data?: Array<{ details?: Array<Record<string, string>> }>; msg?: string };
  if (body?.code !== "0" || !Array.isArray(body.data)) throw new Error(`OKX liquidations: ${body?.msg || "unexpected response"}`);
  const details = body.data.flatMap((item) => item.details ?? []);
  let longUsd = 0;
  let shortUsd = 0;
  let orders = 0;
  let oldest = Infinity;
  for (const detail of details) {
    const ts = Number(detail.ts ?? detail.time);
    const size = Number(detail.sz);
    const priceValue = Number(detail.bkPx);
    if (![ts, size, priceValue].every(Number.isFinite)) continue;
    oldest = Math.min(oldest, ts);
    if (now - ts > windowMs || ts > now + MIN) continue;
    const notional = size * 0.01 * priceValue;
    orders++;
    if (detail.posSide === "long" || (detail.posSide === "net" && detail.side === "sell")) longUsd += notional;
    else shortUsd += notional;
  }
  // The endpoint returns a capped page; if even the oldest record is inside the window, the hour is only partly covered.
  const truncated = details.length >= 100 && oldest >= now - windowMs;
  return { longUsd, shortUsd, orders, truncated, newest: details.length ? Math.max(...details.map((d) => Number(d.ts ?? d.time)).filter(Number.isFinite)) : null };
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITY[name.toLowerCase()] ?? match)
    .replace(/\s+/g, " ")
    .trim();
}

export function headlineId(title: string): string {
  const normalized = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return createHash("sha1").update(normalized).digest("hex").slice(0, 16);
}

/** Minimal RSS 2.0 / Atom parser: title, link, published time. */
export function parseFeed(xml: string, outlet: string, kind: Headline["kind"], seenAt: string): Headline[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const out: Headline[] = [];
  for (const item of items) {
    const title = decode(item.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    if (!title) continue;
    const link = decode(item.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? item.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "");
    const dateText = decode(item.match(/<(pubDate|published|updated|dc:date)[^>]*>([\s\S]*?)<\/\1>/i)?.[2] ?? "");
    const parsed = dateText ? Date.parse(dateText) : NaN;
    out.push({ id: headlineId(title), outlet, kind, title, link, publishedAt: Number.isFinite(parsed) ? new Date(parsed).toISOString() : null, firstSeenAt: seenAt });
  }
  return out;
}

/** Farside all-data table → latest dated row's Total (US$m). Throws `blocked` when no table is served. */
export function parseFarside(html: string): { date: string; totalUsdMillions: number } {
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  if (!rows.length) {
    const error = new Error("Farside served no data table (bot protection page)");
    (error as Error & { blocked?: boolean }).blocked = true;
    throw error;
  }
  const parsedRows = rows.map((row) => (row.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi) ?? []).map((cell) => decode(cell)));
  const header = parsedRows.find((cells) => cells.some((cell) => /^total$/i.test(cell)));
  const totalIndex = header ? header.findIndex((cell) => /^total$/i.test(cell)) : -1;
  const dated = parsedRows.filter((cells) => /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(cells[0] ?? ""));
  for (let i = dated.length - 1; i >= 0; i--) {
    const raw = dated[i][totalIndex >= 0 ? totalIndex : dated[i].length - 1];
    if (!raw || raw === "-") continue;
    const negative = /^\(.*\)$/.test(raw);
    const value = Number(raw.replace(/[(),]/g, ""));
    if (Number.isFinite(value)) return { date: dated[i][0], totalUsdMillions: negative ? -value : value };
  }
  throw new Error("Farside: no dated row with a Total value");
}

// ---------------------------------------------------------------------------------------------
// Live source definitions
// ---------------------------------------------------------------------------------------------

export const FEEDS: Array<{ id: string; outlet: string; kind: Headline["kind"]; url: string; minIntervalMinutes: number }> = [
  { id: "rss-cointelegraph", outlet: "Cointelegraph", kind: "media", url: "https://cointelegraph.com/rss", minIntervalMinutes: 15 },
  { id: "rss-theblock", outlet: "The Block", kind: "media", url: "https://www.theblock.co/rss.xml", minIntervalMinutes: 15 },
  { id: "rss-decrypt", outlet: "Decrypt", kind: "media", url: "https://decrypt.co/feed", minIntervalMinutes: 15 },
  { id: "rss-coindesk", outlet: "CoinDesk", kind: "media", url: "https://www.coindesk.com/arc/outboundfeeds/rss/", minIntervalMinutes: 30 },
  { id: "rss-fed", outlet: "Federal Reserve", kind: "primary", url: "https://www.federalreserve.gov/feeds/press_all.xml", minIntervalMinutes: 30 },
  { id: "rss-sec", outlet: "SEC", kind: "primary", url: "https://www.sec.gov/news/pressreleases.rss", minIntervalMinutes: 30 },
];

export function liveSources() {
  const coinbaseCandles: SourceDef<Candle[]> = {
    id: "coinbase-candles", name: "Coinbase BTC-USD hourly candles", kind: "price",
    url: "https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600",
    maxAgeMinutes: 90, minIntervalMinutes: 5,
    fetch: async () => {
      const candles = parseCoinbaseCandles(await fetchJson("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600"));
      if (!candles.length) throw new Error("Coinbase returned no candles");
      return { value: candles, observedAt: candles[candles.length - 1].t, detail: `${candles.length} hourly candles` };
    },
  };
  const krakenCandles: SourceDef<Candle[]> = {
    id: "kraken-candles", name: "Kraken XBT/USD hourly candles (fallback)", kind: "price",
    url: "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=60",
    maxAgeMinutes: 90, minIntervalMinutes: 5,
    fetch: async () => {
      const candles = parseKrakenOhlc(await fetchJson("https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=60"));
      if (!candles.length) throw new Error("Kraken returned no candles");
      return { value: candles, observedAt: candles[candles.length - 1].t, detail: `${candles.length} hourly candles` };
    },
  };
  const krakenSpot: SourceDef<number> = {
    id: "kraken-spot", name: "Kraken XBT/USD last trade", kind: "price",
    url: "https://api.kraken.com/0/public/Ticker?pair=XBTUSD", maxAgeMinutes: 10, minIntervalMinutes: 5,
    fetch: async (now) => {
      const body = await fetchJson("https://api.kraken.com/0/public/Ticker?pair=XBTUSD") as { result?: Record<string, { c?: string[] }> };
      const value = Number(Object.values(body.result ?? {})[0]?.c?.[0]);
      if (!Number.isFinite(value)) throw new Error("Kraken ticker: no last price");
      return { value, observedAt: now, detail: "last trade" };
    },
  };
  const coinbaseBook: SourceDef<number> = {
    id: "coinbase-book", name: "Coinbase BTC-USD best bid/ask", kind: "order-book",
    url: "https://api.exchange.coinbase.com/products/BTC-USD/book?level=1", maxAgeMinutes: 10, minIntervalMinutes: 5,
    fetch: async () => {
      const body = await fetchJson("https://api.exchange.coinbase.com/products/BTC-USD/book?level=1") as { bids?: string[][]; asks?: string[][]; time?: string };
      const bid = Number(body.bids?.[0]?.[0]);
      const ask = Number(body.asks?.[0]?.[0]);
      if (!(bid > 0 && ask >= bid)) throw new Error("Coinbase book: no valid bid/ask");
      return { value: ((ask - bid) / ((ask + bid) / 2)) * 10_000, observedAt: body.time ? Date.parse(body.time) : null, detail: `bid ${bid} / ask ${ask}` };
    },
  };
  const krakenDepth: SourceDef<number> = {
    id: "kraken-depth", name: "Kraken XBT/USD order book depth (±1%)", kind: "order-book",
    url: "https://api.kraken.com/0/public/Depth?pair=XBTUSD&count=500", maxAgeMinutes: 10, minIntervalMinutes: 5,
    fetch: async (now) => {
      const body = await fetchJson("https://api.kraken.com/0/public/Depth?pair=XBTUSD&count=500") as { result?: Record<string, { bids: string[][]; asks: string[][] }> };
      const book = Object.values(body.result ?? {})[0];
      if (!book?.bids?.length || !book.asks?.length) throw new Error("Kraken depth: empty book");
      const mid = (Number(book.bids[0][0]) + Number(book.asks[0][0])) / 2;
      const within = (rows: string[][]) => rows.filter((row) => Math.abs(Number(row[0]) / mid - 1) <= 0.01).reduce((sum, row) => sum + Number(row[0]) * Number(row[1]), 0);
      const depth = within(book.bids) + within(book.asks);
      return { value: depth, observedAt: now, detail: `${book.bids.length + book.asks.length} levels read` };
    },
  };
  const dvol: SourceDef<Point[]> = {
    id: "deribit-dvol", name: "Deribit BTC volatility index (DVOL)", kind: "volatility",
    url: "https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=3600", maxAgeMinutes: 120, minIntervalMinutes: 5,
    fetch: async (now) => {
      const url = `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=3600&start_timestamp=${now - 72 * HOUR}&end_timestamp=${now}`;
      const points = parseDvol(await fetchJson(url)).filter((point) => point.t <= now + HOUR);
      if (!points.length) throw new Error("Deribit returned no DVOL data");
      return { value: points, observedAt: Math.min(now, points[points.length - 1].t), detail: `${points.length} hourly points` };
    },
  };
  const oi: SourceDef<Point[]> = {
    id: "okx-open-interest", name: "OKX BTC-USDT-SWAP open interest (hourly)", kind: "derivatives",
    url: "https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=BTC-USDT-SWAP&period=1H", maxAgeMinutes: 150, minIntervalMinutes: 5,
    fetch: async () => {
      const points = parseOkxOiHistory(await fetchJson("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=BTC-USDT-SWAP&period=1H&limit=48"));
      if (!points.length) throw new Error("OKX returned no open interest");
      return { value: points, observedAt: points[points.length - 1].t - HOUR, detail: `${points.length} hourly points` };
    },
  };
  const funding: SourceDef<Point[]> = {
    id: "okx-funding", name: "OKX BTC-USDT-SWAP funding (realized)", kind: "derivatives",
    url: "https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP", maxAgeMinutes: 9 * 60, minIntervalMinutes: 30,
    fetch: async () => {
      const points = parseOkxFunding(await fetchJson("https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=12"));
      if (!points.length) throw new Error("OKX returned no funding history");
      return { value: points, observedAt: points[points.length - 1].t, detail: `${points.length} funding prints` };
    },
  };
  const liquidations: SourceDef<ReturnType<typeof parseOkxLiquidations>> = {
    id: "okx-liquidations", name: "OKX BTC-USDT-SWAP liquidation orders", kind: "liquidations",
    url: "https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled", maxAgeMinutes: 10, minIntervalMinutes: 5,
    fetch: async (now) => {
      // One page holds 100 orders (minutes in a crash). Page back with `after` up to 8 pages to cover the hour.
      const base = "https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled&limit=100";
      const details: Array<Record<string, string>> = [];
      let after: number | null = null;
      let pages = 0;
      for (; pages < 8; pages++) {
        const body = await fetchJson(after === null ? base : `${base}&after=${after}`) as { code?: string; msg?: string; data?: Array<{ details?: Array<Record<string, string>> }> };
        if (body?.code !== "0" || !Array.isArray(body.data)) throw new Error(`OKX liquidations: ${body?.msg || "unexpected response"}`);
        const page = body.data.flatMap((item) => item.details ?? []);
        details.push(...page);
        const oldest = Math.min(...page.map((d) => Number(d.ts)).filter(Number.isFinite));
        if (page.length < 100 || !Number.isFinite(oldest) || oldest < now - HOUR) break;
        after = oldest;
      }
      const parsed = parseOkxLiquidations({ code: "0", data: [{ details }] }, now);
      const truncated = details.length >= 100 && Math.min(...details.map((d) => Number(d.ts))) >= now - HOUR;
      const value = { ...parsed, truncated };
      return { value, observedAt: now, detail: `${parsed.orders} orders in last 60 min from ${Math.min(pages + 1, 8)} page(s)${truncated ? " (8-page cap reached: partial)" : ""}` };
    },
  };
  const fearGreed: SourceDef<{ value: number; date: string }> = {
    id: "fear-greed", name: "alternative.me Crypto Fear & Greed", kind: "sentiment",
    url: "https://api.alternative.me/fng/?limit=2", maxAgeMinutes: 36 * 60, minIntervalMinutes: 60,
    fetch: async () => {
      const body = await fetchJson("https://api.alternative.me/fng/?limit=2") as { data?: Array<{ value: string; timestamp: string }> };
      const latest = body.data?.[0];
      const value = Number(latest?.value);
      const ts = Number(latest?.timestamp) * 1000;
      if (!Number.isFinite(value) || !Number.isFinite(ts)) throw new Error("Fear & Greed: unexpected response");
      return { value: { value, date: new Date(ts).toISOString().slice(0, 10) }, observedAt: ts, detail: `index ${value}` };
    },
  };
  const etf: SourceDef<{ date: string; totalUsdMillions: number }> = {
    id: "farside-etf", name: "Farside US spot bitcoin ETF flows", kind: "etf-flows",
    url: "https://farside.co.uk/bitcoin-etf-flow-all-data/", maxAgeMinutes: 4 * 24 * 60, minIntervalMinutes: 360,
    fetch: async () => {
      const parsed = parseFarside(await fetchText("https://farside.co.uk/bitcoin-etf-flow-all-data/"));
      const ts = Date.parse(`${parsed.date} 21:00:00 GMT`);
      return { value: parsed, observedAt: Number.isFinite(ts) ? ts : null, detail: `latest row ${parsed.date}` };
    },
  };
  const feeds = FEEDS.map((feed): SourceDef<Headline[]> => ({
    id: feed.id, name: `${feed.outlet} RSS`, kind: feed.kind === "primary" ? "news-primary" : "news-media",
    url: feed.url, maxAgeMinutes: feed.minIntervalMinutes * 3, minIntervalMinutes: feed.minIntervalMinutes,
    fetch: async (now) => {
      const items = parseFeed(await fetchText(feed.url), feed.outlet, feed.kind, new Date(now).toISOString());
      if (!items.length) throw new Error(`${feed.outlet}: feed had no items`);
      return { value: items, observedAt: now, detail: `${items.length} items` };
    },
  }));
  return { coinbaseCandles, krakenCandles, krakenSpot, coinbaseBook, krakenDepth, dvol, oi, funding, liquidations, fearGreed, etf, feeds };
}
