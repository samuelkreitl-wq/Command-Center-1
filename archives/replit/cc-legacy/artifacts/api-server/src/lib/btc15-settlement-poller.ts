import { and, isNull, like } from "drizzle-orm";
import {
  btc15TradesTable,
  db,
} from "@workspace/db";
import { logger } from "./logger";
import { recordBtc15Settlement } from "./btc15-settlement";

const KALSHI_MARKET_API =
  "https://api.elections.kalshi.com/trade-api/v2/markets/";
const POLL_INTERVAL_MS = 60_000;

type KalshiMarketResponse = {
  market?: {
    ticker?: string;
    status?: string;
    result?: string;
    settlement_ts?: string;
    updated_time?: string;
  };
};

let polling = false;

async function fetchSettledMarket(ticker: string): Promise<KalshiMarketResponse["market"] | null> {
  const response = await fetch(`${KALSHI_MARKET_API}${encodeURIComponent(ticker)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`Kalshi market lookup returned HTTP ${response.status}`);
  }
  const payload = (await response.json()) as KalshiMarketResponse;
  const market = payload.market;
  if (
    !market ||
    market.ticker !== ticker ||
    market.status !== "settled" ||
    !["yes", "no", "void"].includes(market.result?.toLowerCase() ?? "")
  ) {
    return null;
  }
  return market;
}

export async function pollBtc15Settlements(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    const pending = await db
      .selectDistinct({
        userId: btc15TradesTable.userId,
        marketTicker: btc15TradesTable.marketTicker,
      })
      .from(btc15TradesTable)
      .where(
        and(
          isNull(btc15TradesTable.settledAt),
          like(btc15TradesTable.marketTicker, "KXBTC15M-%"),
        ),
      );
    const tickerOwners = new Map<string, string[]>();
    for (const row of pending) {
      const owners = tickerOwners.get(row.marketTicker) ?? [];
      owners.push(row.userId);
      tickerOwners.set(row.marketTicker, owners);
    }

    for (const [marketTicker, owners] of tickerOwners) {
      try {
        const market = await fetchSettledMarket(marketTicker);
        if (!market) continue;
        const result = market.result!.toLowerCase();
        const outcome = result === "yes" ? "YES" : result === "no" ? "NO" : "VOID";
        const providerTime = market.settlement_ts ?? market.updated_time;
        const occurredAt = providerTime ? new Date(providerTime) : new Date();
        const settlementId = `kalshi:${marketTicker}`;
        const sourceReference = `${KALSHI_MARKET_API}${encodeURIComponent(marketTicker)}`;

        for (const userId of owners) {
          const saved = await recordBtc15Settlement({
            userId,
            settlementId,
            marketTicker,
            outcome,
            payoutCents: outcome === "YES" ? 100 : outcome === "NO" ? 0 : 50,
            source: "kalshi-public-market-poller",
            sourceReference,
            occurredAt:
              Number.isFinite(occurredAt.getTime()) ? occurredAt : new Date(),
            rawPayload: {
              ticker: market.ticker,
              status: market.status,
              result: market.result,
              settlement_ts: market.settlement_ts ?? null,
              updated_time: market.updated_time ?? null,
            },
          });
          if (saved.status === "applied") {
            logger.info(
              { marketTicker, updatedTrades: saved.updatedTrades },
              "BTC15 market settlement applied",
            );
          } else if (saved.status === "conflict") {
            logger.warn(
              { marketTicker },
              "BTC15 market settlement conflicted with a recorded result",
            );
          }
        }
      } catch (error) {
        logger.warn(
          {
            marketTicker,
            errorType: error instanceof Error ? error.name : "UnknownError",
          },
          "BTC15 settlement poll failed for market",
        );
      }
    }
  } catch (error) {
    logger.error(
      { errorType: error instanceof Error ? error.name : "UnknownError" },
      "BTC15 settlement poll failed",
    );
  } finally {
    polling = false;
  }
}

export function startBtc15SettlementPoller(): void {
  void pollBtc15Settlements();
  const timer = setInterval(() => {
    void pollBtc15Settlements();
  }, POLL_INTERVAL_MS);
  timer.unref();
  logger.info(
    { intervalMs: POLL_INTERVAL_MS },
    "BTC15 public settlement poller started",
  );
}
