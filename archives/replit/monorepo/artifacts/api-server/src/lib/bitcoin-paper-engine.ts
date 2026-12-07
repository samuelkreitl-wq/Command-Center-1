import { randomUUID } from "node:crypto";
import { tradingDb, tradingNow } from "./trading-db";
import { getBitcoinEventMarkets } from "./bitcoin-event-markets";
import { getBitcoinForecastingSnapshot } from "./bitcoin-forecasting";
import { logger } from "./logger";

const STARTING_BALANCE = 100;
const MAX_ORDER_BUDGET = 0.1;
const DAILY_TRADE_TARGET = 100;
const DAILY_TRADE_CAP = 100;
const FEE_RATE = 0.07;
const TRAINING_DAYS = 7;
const STRATEGIES = [
  { id: "forecast-threshold-24h-v1", version: "1.0.0", horizon: 24 },
  { id: "forecast-threshold-7d-v1", version: "1.0.0", horizon: 168 },
  { id: "market-momentum-15m-v1", version: "1.0.0", horizon: 0.25 },
  { id: "cash-baseline-15m-v1", version: "1.0.0", horizon: 0.25 },
] as const;
let initialized = false;
let runningTick = false;
const settlementCache = new Map<string, { checkedAt: number; market: Record<string, unknown> | undefined }>();

function initialize() {
  if (initialized) return;
  tradingDb.exec(`
    CREATE TABLE IF NOT EXISTS btc_paper_account (
      id TEXT PRIMARY KEY, status TEXT NOT NULL, starting_balance REAL NOT NULL,
      cash REAL NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS btc_paper_opportunities (
      id TEXT PRIMARY KEY, strategy_id TEXT NOT NULL, strategy_version TEXT NOT NULL,
      market_id TEXT NOT NULL, horizon_hours INTEGER NOT NULL, source_capture TEXT NOT NULL,
      data_split TEXT NOT NULL, status TEXT NOT NULL, reasoning TEXT NOT NULL, forecast_json TEXT NOT NULL,
      market_json TEXT NOT NULL, sources_json TEXT NOT NULL, outcome TEXT,
      outcome_at TEXT, realized_pnl REAL, UNIQUE(strategy_id,market_id,source_capture)
    );
    CREATE TABLE IF NOT EXISTS btc_paper_positions (
      id TEXT PRIMARY KEY, opportunity_id TEXT NOT NULL UNIQUE, strategy_id TEXT NOT NULL,
      strategy_version TEXT NOT NULL, market_id TEXT NOT NULL, title TEXT NOT NULL,
      side TEXT NOT NULL, entry_price REAL NOT NULL, quantity INTEGER NOT NULL,
      fees REAL NOT NULL, slippage REAL NOT NULL, cost REAL NOT NULL,
      horizon_hours INTEGER NOT NULL, opened_at TEXT NOT NULL, status TEXT NOT NULL,
      data_split TEXT NOT NULL DEFAULT 'training',
      exit_price REAL, settlement TEXT, realized_pnl REAL, mark_price REAL NOT NULL DEFAULT 0,
      unrealized_pnl REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS btc_paper_ledger (
      id TEXT PRIMARY KEY, entry_type TEXT NOT NULL, strategy_id TEXT, market_id TEXT,
      amount REAL NOT NULL, fees REAL NOT NULL, balance_after REAL NOT NULL,
      created_at TEXT NOT NULL, details_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS btc_paper_equity_curve (
      id TEXT PRIMARY KEY, observed_at TEXT NOT NULL, cash REAL NOT NULL,
      equity REAL NOT NULL, realized_pnl REAL NOT NULL, unrealized_pnl REAL NOT NULL,
      drawdown REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS btc_paper_opportunity_time_idx ON btc_paper_opportunities(source_capture DESC);
    CREATE INDEX IF NOT EXISTS btc_paper_position_status_idx ON btc_paper_positions(status,strategy_id);
  `);
  const now = tradingNow();
  const accountInsert = tradingDb.prepare(`INSERT OR IGNORE INTO btc_paper_account
    (id,status,starting_balance,cash,created_at,updated_at) VALUES ('default','running',?,?,?,?)`)
    .run(STARTING_BALANCE, STARTING_BALANCE, now, now);
  if (accountInsert.changes) tradingDb.prepare(`INSERT INTO btc_paper_ledger VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(randomUUID(), "starting_balance", null, null, STARTING_BALANCE, 0, STARTING_BALANCE, now, JSON.stringify({ simulatedOnly: true }));
  initialized = true;
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;
function feeFor(price: number, quantity: number, multiplier: number) {
  // Conservative non-direct-member cent rounding; venue fee type is quadratic.
  const raw = FEE_RATE * multiplier * quantity * price * (1 - price);
  return Math.ceil(raw * 100 - 1e-9) / 100;
}
function minimumExecutableOrder() {
  const table = tradingDb.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='btc_event_market_observations'").get();
  if (!table) return null;
  const rows = tradingDb.prepare(`SELECT payload_json AS payload FROM btc_event_market_observations
    WHERE venue='Kalshi' AND captured_at=(SELECT MAX(captured_at) FROM btc_event_market_observations WHERE venue='Kalshi')`).all() as Array<{ payload: string }>;
  const candidates: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const market = parseJson<Record<string, unknown>>(row.payload);
    if (!market || !market.bookCapturedAt || Date.now() - Date.parse(String(market.bookCapturedAt)) > 6 * 60_000) continue;
    const tick = Number(market.tickSize), contracts = Number(market.minimumContracts ?? 1);
    const multiplier = Number(market.feeMultiplier);
    if (!Number.isFinite(tick) || tick <= 0 || !Number.isFinite(contracts) || contracts < 1
      || market.feeType !== "quadratic" || !Number.isFinite(multiplier) || multiplier <= 0) continue;
    for (const side of ["yes", "no"] as const) {
      const ask = Number(market[`${side}Ask`]), depth = Number(market[`${side}AskSize`]);
      if (!Number.isFinite(ask) || ask <= 0 || ask >= 1 || !Number.isFinite(depth) || depth < contracts) continue;
      const entryPrice = Math.min(1, ask + tick);
      const fees = feeFor(entryPrice, contracts, multiplier);
      const totalCost = roundMoney(entryPrice * contracts + fees);
      candidates.push({ marketId: market.id, title: market.title, side, contracts, ask, entryPrice, slippage: roundMoney((entryPrice - ask) * contracts), fees, totalCost, bookCapturedAt: market.bookCapturedAt });
    }
  }
  candidates.sort((a, b) => Number(a.totalCost) - Number(b.totalCost));
  const lowest = candidates[0];
  return lowest ? { ...lowest, withinOrderBudget: Number(lowest.totalCost) <= MAX_ORDER_BUDGET } : null;
}
function normalCdf(value: number) {
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}
const parseJson = <T>(text: string): T | null => { try { return JSON.parse(text) as T; } catch { return null; } };

async function readSettlement(marketId: string) {
  const cached = settlementCache.get(marketId);
  if (cached && Date.now() - cached.checkedAt < 5 * 60_000) return cached.market;
  try {
    const response = await fetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(marketId)}`, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return undefined;
    const market = (await response.json() as { market?: Record<string, unknown> }).market;
    settlementCache.set(marketId, { checkedAt: Date.now(), market });
    return market;
  } catch { return undefined; }
}

async function settlePositions(markets: Map<string, Record<string, unknown>>) {
  const open = tradingDb.prepare("SELECT * FROM btc_paper_positions WHERE status='open'").all() as Array<Record<string, unknown>>;
  for (const position of open) {
    let market = markets.get(String(position.market_id));
    if (!market || market.status !== "settled") market = await readSettlement(String(position.market_id));
    if (!market || market.status !== "settled" || !["yes", "no"].includes(String(market.result))) continue;
    const win = String(market.result) === position.side;
    const payout = win ? Number(position.quantity) : 0;
    const pnl = roundMoney(payout - Number(position.cost));
    const now = tradingNow();
    const account = tradingDb.prepare("SELECT cash FROM btc_paper_account WHERE id='default'").get() as { cash: number };
    const cash = roundMoney(account.cash + payout);
    tradingDb.transaction(() => {
      tradingDb.prepare(`UPDATE btc_paper_positions SET status='settled',exit_price=?,settlement=?,realized_pnl=? WHERE id=?`)
        .run(payout / Number(position.quantity), String(market!.result), pnl, position.id);
      tradingDb.prepare(`UPDATE btc_paper_opportunities SET outcome=?,outcome_at=?,realized_pnl=? WHERE id=?`)
        .run(String(market!.result), now, pnl, position.opportunity_id);
      tradingDb.prepare("UPDATE btc_paper_account SET cash=?,updated_at=? WHERE id='default'").run(cash, now);
      tradingDb.prepare(`INSERT INTO btc_paper_ledger VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(randomUUID(), "settlement", position.strategy_id, position.market_id, payout, 0, cash, now, JSON.stringify({ positionId: position.id, outcome: market!.result, pnl }));
    })();
  }
}

async function scoreUntradedOpportunities() {
  const rows = tradingDb.prepare(`SELECT id,market_id,market_json FROM btc_paper_opportunities
    WHERE outcome IS NULL AND status='no_trade'`).all() as Array<{ id: string; market_id: string; market_json: string }>;
  const due = new Map<string, string[]>();
  for (const row of rows) {
    const market = parseJson<{ closeAt?: string }>(row.market_json);
    if (!market?.closeAt || Date.parse(market.closeAt) > Date.now()) continue;
    due.set(row.market_id, [...(due.get(row.market_id) ?? []), row.id]);
  }
  for (const [marketId, ids] of due) try {
    const market = await readSettlement(marketId);
    if (market?.status !== "settled" || !["yes", "no"].includes(String(market.result))) continue;
    const update = tradingDb.prepare("UPDATE btc_paper_opportunities SET outcome=?,outcome_at=? WHERE id=? AND outcome IS NULL");
    for (const id of ids) update.run(String(market.result), tradingNow(), id);
  } catch { /* Retry on the next background cycle. */ }
}

function runStrategies(snapshot: Awaited<ReturnType<typeof getBitcoinEventMarkets>>, forecast: Awaited<ReturnType<typeof getBitcoinForecastingSnapshot>>) {
  const account = tradingDb.prepare("SELECT * FROM btc_paper_account WHERE id='default'").get() as { status: string; cash: number };
  const utcDay = new Date().toISOString().slice(0, 10);
  const utcDayStart = `${utcDay}T00:00:00.000Z`;
  const nextUtcDayStart = new Date(Date.parse(utcDayStart) + 24 * 60 * 60_000).toISOString();
  let dailyTradeCount = Number((tradingDb.prepare("SELECT COUNT(*) AS count FROM btc_paper_positions WHERE opened_at>=? AND opened_at<?")
    .get(utcDayStart, nextUtcDayStart) as { count: number }).count);
  let cashBalance = Number(account.cash);
  for (const market of snapshot.markets as Array<Record<string, unknown>>) {
    if (market.venue !== "Kalshi") continue;
    const capture = String(snapshot.capturedAt ?? "");
    for (const strategy of STRATEGIES) {
      const history = Array.isArray(market.history) ? market.history as Array<{ yesProbability?: number | null }> : [];
      const quoteVersion = [
        market.updatedAt ?? "no-source-time", market.yesBid ?? "", market.yesAsk ?? "",
        market.noBid ?? "", market.noAsk ?? "", market.yesProbability ?? "",
        history.slice(0, 3).map((point) => point.yesProbability ?? "").join(","),
      ].join("|");
      const capState = dailyTradeCount >= DAILY_TRADE_CAP ? "daily-cap" : "below-cap";
      const sourceCapture = `${market.updatedAt ?? capture}|${quoteVersion}|${utcDay}|${account.status}|${capState}`;
      if (tradingDb.prepare("SELECT 1 FROM btc_paper_opportunities WHERE strategy_id=? AND market_id=? AND source_capture=?")
        .get(strategy.id, market.id, sourceCapture)) continue;
      let side = "";
      let reason = "";
      let fair = 0;
      const latestForecast = forecast.forecasts.find((item) => item.horizonHours === strategy.horizon && Date.parse(item.issuedAt) <= Date.parse(capture));
      const stale = market.freshness !== "current" || !capture || Date.now() - Date.parse(capture) > 6 * 60_000;
      const threshold = Number(market.threshold);
      if (strategy.id.startsWith("cash-baseline-")) reason = "Cash baseline never opens a position.";
      else if (stale) reason = "No trade: market quote or source snapshot is stale.";
      else if (strategy.id.startsWith("forecast-threshold-")) {
        if (!latestForecast || !Number.isFinite(threshold) || !market.closeAt) reason = "No trade: no eligible 24-hour forecast or contract threshold.";
        else {
          const forecastEnd = Date.parse(latestForecast.issuedAt) + 24 * 60 * 60_000;
          if (Math.abs(forecastEnd - Date.parse(String(market.closeAt))) > 60 * 60_000) reason = "No trade: forecast horizon does not align with settlement.";
          else {
            const sigma = (latestForecast.rangeHigh - latestForecast.rangeLow) / 2;
            if (!(sigma > 0)) reason = "No trade: forecast range is unavailable.";
            else {
              fair = normalCdf((latestForecast.targetPrice - threshold) / sigma);
              side = fair >= 0.5 ? "yes" : "no";
              fair = side === "yes" ? fair : 1 - fair;
              reason = `Uncalibrated range-based fair probability ${(fair * 100).toFixed(1)}%; requires positive value after fees and a 2¢ buffer.`;
            }
          }
        }
      } else {
        const timeToSettlement = Date.parse(String(market.closeAt ?? "")) - Date.parse(capture);
        if (!Number.isFinite(timeToSettlement) || Math.abs(timeToSettlement - 15 * 60_000) > 5 * 60_000) {
          reason = "No trade: contract settlement is outside the 15-minute momentum horizon.";
        }
        const delta = history.length >= 3 && history[0].yesProbability != null && history[2].yesProbability != null
          ? history[0].yesProbability - history[2].yesProbability : 0;
        if (!reason || !reason.startsWith("No trade: contract")) {
          side = delta >= 0.02 ? "yes" : delta <= -0.02 ? "no" : "";
          const currentYes = Number(market.yesProbability ?? 0);
          const projectedYes = Math.max(0, Math.min(1, currentYes + delta * 15 / 8));
          fair = side === "yes" ? projectedYes : 1 - projectedYes;
          reason = side ? `Uncalibrated 15-minute odds-momentum projection ${(fair * 100).toFixed(1)}%; trend ${(delta * 100).toFixed(1)}¢ over stored observations.` : "No trade: no three-point 2¢ odds trend.";
        }
      }

      const ask = side === "yes" ? Number(market.yesAsk) : Number(market.noAsk);
      const depth = side === "yes" ? Number(market.yesAskSize) : Number(market.noAskSize);
      const feeMultiplier = Number(market.feeMultiplier);
      const tick = Number(market.tickSize);
      const validQuote = !!side && Number.isFinite(ask) && ask > 0 && ask < 1 && Number.isFinite(depth) && depth >= 1
        && Number.isFinite(tick) && tick > 0
        && market.feeType === "quadratic" && Number.isFinite(feeMultiplier) && feeMultiplier > 0;
      let requestedQuantity = 0, quantity = 0, fee = 0, slippage = 0, cost = 0, status = "no_trade";
      if (account.status === "running" && dailyTradeCount >= DAILY_TRADE_CAP) {
        reason = `No trade: daily simulated-trade cap reached (${dailyTradeCount}/${DAILY_TRADE_CAP} UTC).`;
      } else if (account.status === "running" && validQuote) {
        const modeledEntryPrice = Math.min(1, ask + tick);
        const feePerContract = feeFor(modeledEntryPrice, 1, feeMultiplier);
        requestedQuantity = Math.floor(MAX_ORDER_BUDGET / (modeledEntryPrice + feePerContract));
        quantity = Math.min(requestedQuantity, Math.floor(depth));
        slippage = quantity > 0 ? tick : 0;
        const fill = Math.min(1, ask + slippage);
        fee = feeFor(fill, quantity, feeMultiplier);
        cost = roundMoney(fill * quantity + fee);
        if (quantity < Number(market.minimumContracts ?? 1) || cost > MAX_ORDER_BUDGET || cashBalance < cost) {
          quantity = 0; fee = 0; slippage = 0; cost = 0;
          reason = "No trade: minimum contract quantity, tick, fee, available depth, or penny-budget check failed.";
        } else if (strategy.id.startsWith("forecast-threshold-") && fair <= fill + fee / quantity + 0.02) {
          quantity = 0; fee = 0; slippage = 0; cost = 0;
          reason = "No trade: forecast value does not clear the estimated fee, spread, slippage, and 2¢ buffer.";
        } else if (strategy.id.startsWith("market-momentum-") && fair <= fill + fee / quantity) {
          quantity = 0; fee = 0; slippage = 0; cost = 0;
          reason = "No trade: odds momentum does not clear estimated execution costs.";
        } else status = quantity < requestedQuantity ? "partial" : "filled";
      } else if (account.status !== "running") reason = "No trade: paper engine is paused.";
      else if (!validQuote && side) reason = "No trade: executable ask/depth or verified venue-fee metadata is unavailable.";

      const opportunityId = randomUUID();
      const forecastCopy = latestForecast ? JSON.stringify(latestForecast) : "{}";
      const marketCopy = JSON.stringify(market);
      const sources = JSON.stringify({ venue: market.venue, observedAt: market.updatedAt, bookCapturedAt: market.bookCapturedAt, capturedAt: capture, freshness: market.freshness, feeModel: `Kalshi ${market.feeType} x${market.feeMultiplier}, 7% coefficient, conservative cent rounding; one-tick slippage` });
      const now = tradingNow();
      const accountCreated = tradingDb.prepare("SELECT created_at AS createdAt FROM btc_paper_account WHERE id='default'").get() as { createdAt: string };
      const dataSplit = Date.now() - Date.parse(accountCreated.createdAt) < TRAINING_DAYS * 24 * 60 * 60_000 ? "training" : "evaluation";
      const opened = tradingDb.transaction(() => {
        tradingDb.prepare(`INSERT OR IGNORE INTO btc_paper_opportunities
          (id,strategy_id,strategy_version,market_id,horizon_hours,source_capture,data_split,status,reasoning,forecast_json,market_json,sources_json)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(opportunityId, strategy.id, strategy.version, String(market.id), strategy.horizon, sourceCapture, dataSplit, status, reason, forecastCopy, marketCopy, sources);
        if (status !== "filled" && status !== "partial") return false;
        const actualFill = ask + slippage;
        tradingDb.prepare(`INSERT INTO btc_paper_positions
          (id,opportunity_id,strategy_id,strategy_version,market_id,title,side,entry_price,quantity,fees,slippage,cost,horizon_hours,opened_at,status,data_split,mark_price,unrealized_pnl)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'open',?,?,?)`)
          .run(randomUUID(), opportunityId, strategy.id, strategy.version, String(market.id), String(market.title), side, actualFill, quantity, fee, slippage * quantity, cost, strategy.horizon, now, dataSplit, actualFill, -cost);
        cashBalance = roundMoney(cashBalance - cost);
        dailyTradeCount += 1;
        const cash = cashBalance;
        tradingDb.prepare("UPDATE btc_paper_account SET cash=?,updated_at=? WHERE id='default'").run(cash, now);
        tradingDb.prepare(`INSERT INTO btc_paper_ledger VALUES (?,?,?,?,?,?,?,?,?)`)
          .run(randomUUID(), status === "partial" ? "partial_fill" : "simulated_fill", strategy.id, String(market.id), -cost, fee, cash, now, JSON.stringify({ side, quantity, requestedQuantity, ask, fill: actualFill, slippage, fee, fillAssumption: "best displayed ask plus one tick; size capped to displayed top-level depth" }));
        return true;
      })();
      void opened;
    }
  }
}

export async function runBitcoinPaperCycle() {
  initialize();
  if (runningTick) return;
  runningTick = true;
  try {
    const [markets, forecast] = await Promise.all([getBitcoinEventMarkets(), getBitcoinForecastingSnapshot()]);
    if (markets.markets.length) {
      runStrategies(markets, forecast);
      const byMarket = new Map(markets.markets.map((market) => [market.id, market as Record<string, unknown>]));
      await settlePositions(byMarket);
      const open = tradingDb.prepare("SELECT id,market_id,side,entry_price,quantity,cost FROM btc_paper_positions WHERE status='open'").all() as Array<Record<string, unknown>>;
      for (const position of open) {
        const market = byMarket.get(String(position.market_id));
        if (!market) continue;
        const mark = Number(position.side === "yes" ? market.yesProbability : market.noProbability);
        if (!Number.isFinite(mark) || market.freshness !== "current") continue;
        tradingDb.prepare("UPDATE btc_paper_positions SET mark_price=?,unrealized_pnl=? WHERE id=?")
          .run(mark, roundMoney(mark * Number(position.quantity) - Number(position.cost)), position.id);
      }
      const account = tradingDb.prepare("SELECT cash,starting_balance FROM btc_paper_account WHERE id='default'").get() as { cash: number; starting_balance: number };
      const marked = tradingDb.prepare("SELECT COALESCE(SUM(mark_price*quantity),0) AS value,COALESCE(SUM(unrealized_pnl),0) AS pnl FROM btc_paper_positions WHERE status='open'").get() as { value: number; pnl: number };
      const previousPeak = tradingDb.prepare("SELECT MAX(equity) AS peak FROM btc_paper_equity_curve").get() as { peak: number | null };
      const equity = roundMoney(account.cash + marked.value);
      const peak = Math.max(account.starting_balance, previousPeak.peak ?? 0, equity);
      const realized = (tradingDb.prepare("SELECT COALESCE(SUM(realized_pnl),0) AS pnl FROM btc_paper_positions WHERE status='settled'").get() as { pnl: number }).pnl;
      tradingDb.prepare("INSERT INTO btc_paper_equity_curve VALUES (?,?,?,?,?,?,?)")
        .run(randomUUID(), tradingNow(), account.cash, equity, realized, marked.pnl, roundMoney(peak - equity));
    }
    await scoreUntradedOpportunities();
  } catch (error) {
    logger.warn({ err: error }, "Bitcoin paper cycle failed");
  } finally { runningTick = false; }
}

export function startBitcoinPaperEngine() {
  initialize();
  void runBitcoinPaperCycle();
  return setInterval(() => void runBitcoinPaperCycle(), 60_000);
}

export function getBitcoinPaperSnapshot() {
  initialize();
  const account = tradingDb.prepare("SELECT * FROM btc_paper_account WHERE id='default'").get() as { status: string; starting_balance: number; cash: number; created_at: string; updated_at: string };
  const utcDay = new Date().toISOString().slice(0, 10);
  const utcDayStart = `${utcDay}T00:00:00.000Z`;
  const nextUtcDayStart = new Date(Date.parse(utcDayStart) + 24 * 60 * 60_000).toISOString();
  const actualDailyTrades = Number((tradingDb.prepare("SELECT COUNT(*) AS count FROM btc_paper_positions WHERE opened_at>=? AND opened_at<?")
    .get(utcDayStart, nextUtcDayStart) as { count: number }).count);
  const positions = tradingDb.prepare("SELECT * FROM btc_paper_positions ORDER BY opened_at DESC LIMIT 100").all();
  const opportunities = tradingDb.prepare("SELECT * FROM btc_paper_opportunities ORDER BY source_capture DESC LIMIT 100").all() as Array<Record<string, unknown>>;
  const ledger = tradingDb.prepare("SELECT * FROM btc_paper_ledger ORDER BY created_at DESC LIMIT 100").all();
  const performance = tradingDb.prepare(`SELECT strategy_id AS strategyId,horizon_hours AS horizonHours,
    data_split AS dataSplit,
    COUNT(*) AS settledCount,SUM(CASE WHEN realized_pnl>0 THEN 1 ELSE 0 END) AS wins,
    AVG(realized_pnl) AS averagePnl, AVG(realized_pnl/NULLIF(cost,0)) AS averageReturn, SUM(realized_pnl) AS realizedPnl
    FROM btc_paper_positions WHERE status='settled' GROUP BY strategy_id,horizon_hours,data_split`).all() as Array<Record<string, unknown>>;
  for (const strategy of STRATEGIES) for (const dataSplit of ["training", "evaluation"]) {
    if (!performance.some((row) => row.strategyId === strategy.id && Number(row.horizonHours) === strategy.horizon && row.dataSplit === dataSplit)) {
      performance.push({ strategyId: strategy.id, horizonHours: strategy.horizon, dataSplit, settledCount: 0, wins: 0, averagePnl: null, averageReturn: null, realizedPnl: 0 });
    }
  }
  const pnlRow = tradingDb.prepare("SELECT COALESCE(SUM(realized_pnl),0) AS pnl FROM btc_paper_positions WHERE status='settled'").get() as { pnl: number };
  const realizedPnl = Number(pnlRow.pnl ?? 0);
  const marked = tradingDb.prepare("SELECT COALESCE(SUM(mark_price*quantity),0) AS value,COALESCE(SUM(unrealized_pnl),0) AS pnl FROM btc_paper_positions WHERE status='open'").get() as { value: number; pnl: number };
  const curve = tradingDb.prepare("SELECT * FROM btc_paper_equity_curve ORDER BY observed_at DESC LIMIT 500").all().reverse();
  return {
    label: "PAPER / SIMULATED ONLY",
    daily: { dateUtc: utcDay, actualTrades: actualDailyTrades, targetTrades: DAILY_TRADE_TARGET, maxTrades: DAILY_TRADE_CAP, remainingCapacity: Math.max(0, DAILY_TRADE_CAP - actualDailyTrades) },
    account: { status: account.status, startingBalance: account.starting_balance, cash: account.cash, equity: roundMoney(account.cash + marked.value), realizedPnl, unrealizedPnl: marked.pnl, drawdown: Number((curve.at(-1) as { drawdown?: number } | undefined)?.drawdown ?? Math.max(0, account.starting_balance - account.cash - marked.value)), updatedAt: account.updated_at, createdAt: account.created_at },
    config: { maxOrderBudget: MAX_ORDER_BUDGET, orderIncrement: 0.01, minimumContracts: 1, dailyTradeTarget: DAILY_TRADE_TARGET, dailyTradeCap: DAILY_TRADE_CAP, minimumExecutableOrder: minimumExecutableOrder(), minimumOrderNote: "One-contract minimum, current ask plus one tick, plus venue fee; one-cent total cost is not assumed. Orders above the per-order budget are skipped.", trainingDays: TRAINING_DAYS, strategyPolicy: "Fixed versioned strategies; outcomes are scored, not auto-tuned. The 100-trade daily target never lowers eligibility thresholds.", candidateUniverse: "Prospective snapshots only; up to 10 current BTC candidates per venue, no historical survivorship backtest.", strategies: STRATEGIES },
    positions, opportunities: opportunities.map((row) => ({ ...row, forecast: parseJson(row.forecast_json as string), market: parseJson(row.market_json as string), sources: parseJson(row.sources_json as string) })),
    ledger, performance, curve,
  };
}

export function controlBitcoinPaperEngine(action: unknown, confirmation?: unknown) {
  initialize();
  const now = tradingNow();
  if (action === "pause" || action === "resume") {
    tradingDb.prepare("UPDATE btc_paper_account SET status=?,updated_at=? WHERE id='default'").run(action === "pause" ? "paused" : "running", now);
  } else if (action === "reset" && confirmation === "RESET PAPER ACCOUNT") {
    tradingDb.transaction(() => {
      tradingDb.exec("DELETE FROM btc_paper_positions; DELETE FROM btc_paper_opportunities; DELETE FROM btc_paper_ledger; DELETE FROM btc_paper_equity_curve;");
      tradingDb.prepare("UPDATE btc_paper_account SET status='paused',starting_balance=?,cash=?,created_at=?,updated_at=? WHERE id='default'")
        .run(STARTING_BALANCE, STARTING_BALANCE, now, now);
      tradingDb.prepare(`INSERT INTO btc_paper_ledger VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(randomUUID(), "account_reset", null, null, STARTING_BALANCE, 0, STARTING_BALANCE, now, JSON.stringify({ explicitUserAction: true }));
    })();
  } else throw new Error("Unsupported action or reset confirmation missing");
  return getBitcoinPaperSnapshot();
}
