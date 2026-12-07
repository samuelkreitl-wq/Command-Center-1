import { fetchMarket, marketAsk } from "./kalshi-public.js";
import { keysConfigured, readShardCash } from "./kalshi-private.js";

const markets = [
  { ticker: "KXUSDJPY-26DEC0810-B160.375", side: "NO" },
  { ticker: "KXGOLDD-26DEC0817-T3816", side: "YES" },
] as const;

const cash = keysConfigured(process.env) ? await readShardCash(process.env) : [];
for (const { ticker, side } of markets) {
  const market = await fetchMarket(ticker);
  if (!market) {
    console.log(JSON.stringify({ ticker, side, status: "Market data unavailable" }));
    continue;
  }
  const quote = marketAsk(market, side);
  const bucketCash = cash.find((bucket) => bucket.index === market.exchange_index)?.dollars ?? null;
  console.log(JSON.stringify({
    ticker, side, exchangeIndex: market.exchange_index, status: market.status,
    askDollars: quote.price || null, bucketCash,
    contracts: null,
    reason: bucketCash === null
      ? "Live bucket cash unavailable. No independently verified fair probability."
      : "No independently verified fair probability.",
  }));
}
