export type AdapterMarket = {
  symbol: string;
  name: string;
  maxLeverage: number;
  markPrice: number;
  indexPrice: number;
  fundingRate: number;
  dayChangePct: number;
  volume24h: number;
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

export class HyperliquidAdapter implements PublicMarketDataAdapter, PerpetualExecutionAdapter {
  readonly provider = "hyperliquid";
  readonly mode = "live" as const;

  async fetchMarkets(): Promise<AdapterMarket[]> {
    const response = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "metaAndAssetCtxs" }),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error(`Hyperliquid market data returned ${response.status}`);
    const payload = await response.json() as [
      { universe?: Array<{ name: string; maxLeverage?: number }> },
      Array<{ markPx?: string; oraclePx?: string; funding?: string; prevDayPx?: string; dayNtlVlm?: string }>,
    ];
    return (payload[0]?.universe ?? []).flatMap((market, index) => {
      const context = payload[1]?.[index];
      const markPrice = Number(context?.markPx ?? context?.oraclePx);
      if (!market?.name || !context || !Number.isFinite(markPrice) || markPrice <= 0) return [];
      const previous = Number(context.prevDayPx ?? 0);
      return [{
        symbol: market.name.toUpperCase(),
        name: market.name,
        maxLeverage: Number(market.maxLeverage) || 1,
        markPrice,
        indexPrice: Number(context.oraclePx) || markPrice,
        fundingRate: Number(context.funding) || 0,
        dayChangePct: Number.isFinite(previous) && previous > 0 ? ((markPrice - previous) / previous) * 100 : 0,
        volume24h: Number(context.dayNtlVlm) || 0,
      }];
    });
  }

  executeMarketOrder(_request: PaperFillRequest): ExecutionFill {
    throw new Error("Hyperliquid live execution is not configured. The terminal remains paper-only.");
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

export const hyperliquidAdapter = new HyperliquidAdapter();
export const paperExecutionAdapter = new PaperExecutionAdapter();
