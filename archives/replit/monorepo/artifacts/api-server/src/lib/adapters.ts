export type AdapterMarket = {
  symbol: string;
  name: string;
  maxLeverage: number;
  markPrice: number;
  indexPrice: number;
  fundingRate: number;
  dayChangePct: number;
  volume24h: number;
  bestBid: number | null;
  bestAsk: number | null;
  bidSize: number | null;
  askSize: number | null;
};

export type PaperFillRequest = {
  market: string;
  side: "long" | "short";
  size: number;
  leverage: number;
  markPrice: number;
};

export type ExecutionFill = {
  price: number;
  mode: "paper";
  provider: "paper";
};

export interface PublicMarketDataAdapter {
  readonly provider: string;
  fetchMarkets(): Promise<AdapterMarket[]>;
}

export interface PerpetualExecutionAdapter {
  readonly provider: string;
  readonly mode: "paper" | "live";
  executeMarketOrder(request: PaperFillRequest): ExecutionFill;
}

type KrakenTicker = {
  symbol?: string;
  pair?: string;
  tag?: string;
  markPrice?: number | string;
  indexPrice?: number | string;
  relativeFundingRate?: number | string;
  volumeQuote?: number | string;
  change24h?: number | string;
  leverage?: number | string;
  bid?: number | string;
  ask?: number | string;
  bidSize?: number | string;
  askSize?: number | string;
  suspended?: boolean;
};

export class KrakenFuturesAdapter implements PublicMarketDataAdapter {
  readonly provider = "kraken";

  async fetchMarkets(): Promise<AdapterMarket[]> {
    const response = await fetch("https://futures.kraken.com/derivatives/api/v3/tickers", {
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) throw new Error(`Kraken Futures market data returned ${response.status}`);
    const payload = await response.json() as { result?: string; tickers?: KrakenTicker[] };
    if (payload.result !== "success" || !Array.isArray(payload.tickers)) {
      throw new Error("Kraken Futures returned an invalid ticker response");
    }
    return payload.tickers.flatMap((ticker) => {
      if (ticker.tag !== "perpetual" || ticker.suspended || !ticker.symbol || !ticker.pair) return [];
      const markPrice = Number(ticker.markPrice);
      const indexPrice = Number(ticker.indexPrice);
      // Kraken's absolute fundingRate is a contract-currency amount; use the
      // venue's relative funding rate for the terminal's percentage display.
      const fundingRate = ticker.relativeFundingRate == null ? 0 : Number(ticker.relativeFundingRate);
      const volumeQuote = Number(ticker.volumeQuote);
      const dayChangePct = Number(ticker.change24h);
      const bid = Number(ticker.bid);
      const ask = Number(ticker.ask);
      const bidSize = Number(ticker.bidSize);
      const askSize = Number(ticker.askSize);
      if (
        !/^[A-Z0-9_]{1,20}$/.test(ticker.symbol)
        || !Number.isFinite(markPrice) || markPrice <= 0
        || !Number.isFinite(indexPrice) || indexPrice <= 0
        || !Number.isFinite(fundingRate)
        || !Number.isFinite(volumeQuote) || volumeQuote < 0
        || !Number.isFinite(dayChangePct)
      ) return [];
      return [{
        symbol: ticker.symbol,
        name: ticker.pair,
        maxLeverage: Number.parseFloat(String(ticker.leverage ?? "")) || 1,
        markPrice,
        indexPrice,
        fundingRate,
        dayChangePct,
        volume24h: volumeQuote,
        bestBid: Number.isFinite(bid) && bid > 0 ? bid : null,
        bestAsk: Number.isFinite(ask) && ask > 0 ? ask : null,
        bidSize: Number.isFinite(bidSize) && bidSize >= 0 ? bidSize : null,
        askSize: Number.isFinite(askSize) && askSize >= 0 ? askSize : null,
      }];
    });
  }
}

export class PaperExecutionAdapter implements PerpetualExecutionAdapter {
  readonly provider = "paper" as const;
  readonly mode = "paper" as const;

  executeMarketOrder(request: PaperFillRequest): ExecutionFill {
    if (!Number.isFinite(request.markPrice) || request.markPrice <= 0) throw new Error("Paper fill requires a positive market mark");
    return { price: request.markPrice, mode: this.mode, provider: this.provider };
  }
}

export const krakenFuturesAdapter = new KrakenFuturesAdapter();
export const paperExecutionAdapter = new PaperExecutionAdapter();
