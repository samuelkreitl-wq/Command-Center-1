import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, Pause, Play, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import { getGetBitcoinExternalForecastsQueryKey, useGetBitcoinExternalForecasts } from "@workspace/api-client-react";
import "./bitcoin-forecasting.css";

type Snapshot = {
  benchmark: string;
  currentPrice: number | null;
  currentObservedAt: string | null;
  disagreementPct: number | null;
  providers: Array<{ provider: string; state: string; error?: string; price: number | null; observedAt: string | null; fetchedAt: string | null }>;
  forecasts: Array<{ id: string; horizonHours: number; issuedAt: string; benchmarkPrice: number; targetPrice: number; rangeLow: number; rangeHigh: number; direction: string; model: string; resolvedAt: string | null; actualPrice: number | null; absoluteError: number | null; baselineError: number | null; directionCorrect: boolean | null; evidence: { source: string; capturedAt: string | null; candleCount: number; from: string | null; through: string | null } }>;
  accuracy: Record<string, { resolvedCount: number; directionalAccuracy: number | null; meanAbsoluteError: number | null; baselineMeanAbsoluteError: number | null }>;
  error: string | null;
  refreshedAt: string | null;
};
type EventSnapshot = {
  capturedAt: string | null;
  providers: Array<{ venue: string; state: string; detail: string; checkedAt: string }>;
  markets: Array<{
    id: string; venue: string; title: string; yesBid: number | null; yesAsk: number | null;
    noBid: number | null; noAsk: number | null; yesProbability: number | null; noProbability: number | null;
    spread: number | null; volume: number | null; liquidity: number | null; updatedAt: string | null;
    closeAt: string | null; bookCapturedAt: string | null; threshold: number | null; direction: string; settlementSource: string;
    resolutionRule: string; feeStatus: string; termsUrl: string | null; matchStatus: string;
    mismatchReasons: string[]; freshness: string;
    history: Array<{ capturedAt: string; observedAt: string | null; yesProbability: number | null; spread: number | null }>;
  }>;
  equivalentPairs: Array<{ left: string; right: string }>;
  comparisonNotice: string;
  error?: string;
};
type PaperRow = Record<string, unknown>;
type PaperSnapshot = {
  label: string;
  daily: {
    dateUtc: string; actualTrades: number; targetTrades: number; maxTrades: number; remainingCapacity: number;
    tradeCountDefinition?: string;
  };
  account: {
    status: string; startingBalance: number | null; cash: number | null; equity: number | null;
    realizedPnl: number | null; unrealizedPnl: number | null; drawdown: number | null;
    updatedAt: string | null; createdAt: string | null;
  };
  config: {
    maxOrderBudget: number | null; orderIncrement: number | null; minimumContracts: number | null;
    dailyTradeTarget: number | null; dailyTradeCap: number | null; minimumOrderNote: string;
    minimumExecutableOrder: null | {
      marketId: string; title: string; side: string; contracts: number; ask: number;
      entryPrice: number; slippage: number; fees: number; totalCost: number;
      withinOrderBudget: boolean; bookCapturedAt: string;
    };
    trainingDays: number | null; strategyPolicy: unknown; candidateUniverse: unknown;
    strategies: Array<{ id: string; version: string; horizon: number | string }>;
  };
  positions: PaperRow[];
  curve: Array<{
    observed_at: string | null; cash: number | null; equity: number | null;
    realized_pnl: number | null; unrealized_pnl: number | null; drawdown: number | null;
  }>;
  opportunities: Array<PaperRow & {
    forecast?: PaperRow | null; market?: PaperRow | null; sources?: unknown;
    reasoning?: unknown; outcome?: unknown; outcome_at?: string | null; realized_pnl?: number | null;
  }>;
  ledger: PaperRow[];
  performance: Array<{
    strategyId: string; horizonHours: number; settledCount: number; wins: number;
    averagePnl: number | null; averageReturn: number | null; realizedPnl: number | null;
    data_split?: string | null; dataSplit?: string | null;
  }>;
};

const money = (value: number | null) => value == null ? "Unavailable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);
const timestamp = (value: string | null) => value ? new Date(value).toLocaleString() : "Not available";
const duration = (hours: number) => hours === 24 ? "24 hours" : "7 days";
const probability = (value: number | null) => value === null ? "—" : `${(value * 100).toFixed(1)}%`;
const cents = (value: number | null) => value === null ? "—" : `${(value * 100).toFixed(1)}¢`;
const paperValue = (value: unknown, fallback = "Not provided") => value == null || value === "" ? fallback : String(value);
const paperTime = (value: unknown) => typeof value === "string" ? timestamp(value) : "Not available";
const paperJson = (value: unknown) => JSON.stringify(value, null, 2);
const paperMoney = (value: unknown) => typeof value === "number" ? money(value) : paperValue(value);
const paperPercent = (value: unknown) => typeof value === "number" ? `${(value * 100).toFixed(2)}%` : paperValue(value);
const paperHorizon = (value: number | string) => Number(value) === 0.25 ? "15 minutes" : Number(value) === 168 ? "7 days" : `${value} hours`;
const paperCents = (value: unknown) => typeof value === "number" ? `${(value * 100).toFixed(1)}¢` : paperValue(value);

export default function BitcoinForecasting() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [eventMarkets, setEventMarkets] = useState<EventSnapshot | null>(null);
  const { data: externalForecasts, error: externalQueryError, isLoading: externalLoading } = useGetBitcoinExternalForecasts({
    query: { queryKey: getGetBitcoinExternalForecastsQueryKey(), refetchInterval: 5 * 60_000 },
  });
  const externalError = externalQueryError instanceof Error ? externalQueryError.message : "";
  const [paper, setPaper] = useState<PaperSnapshot>({} as PaperSnapshot);
  const [paperLoading, setPaperLoading] = useState(true);
  const [paperError, setPaperError] = useState("");
  const [paperBusy, setPaperBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmation, setResetConfirmation] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/forecasting/bitcoin");
      if (!response.ok) throw new Error(`Research feed returned ${response.status}`);
      const snapshot = await response.json() as Snapshot;
      setData(snapshot);
      setError(snapshot.error ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load forecasting data");
    } finally {
      setLoading(false);
    }
  }, []);
  const refreshEventMarkets = useCallback(async () => {
    try {
      const response = await fetch("/api/forecasting/bitcoin/events");
      if (!response.ok) throw new Error(`Event-market feed returned ${response.status}`);
      setEventMarkets(await response.json() as EventSnapshot);
    } catch (cause) {
      setEventMarkets((current) => current ? { ...current, error: cause instanceof Error ? cause.message : "Could not load event-market data" } : null);
    }
  }, []);
  const refreshPaper = useCallback(async (quiet = false) => {
    if (!quiet) setPaperLoading(true);
    try {
      const response = await fetch("/api/forecasting/bitcoin/paper");
      if (!response.ok) throw new Error(`Paper simulator returned ${response.status}`);
      setPaper(await response.json() as PaperSnapshot);
      setPaperError("");
    } catch (cause) {
      setPaperError(cause instanceof Error ? cause.message : "Could not load paper simulator data");
    } finally {
      setPaperLoading(false);
    }
  }, []);
  const controlPaper = async (action: "pause" | "resume" | "reset") => {
    setPaperBusy(true);
    setPaperError("");
    try {
      const body = action === "reset"
        ? { action, confirmation: "RESET PAPER ACCOUNT" }
        : { action };
      const response = await fetch("/api/forecasting/bitcoin/paper/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        let detail = `Paper control returned ${response.status}`;
        try {
          const result = await response.json() as { error?: string; message?: string };
          detail = result.error ?? result.message ?? detail;
        } catch { /* Keep the status-based message when no JSON body is returned. */ }
        throw new Error(detail);
      }
      if (action === "reset") {
        setResetOpen(false);
        setResetConfirmation("");
      }
      await refreshPaper(true);
    } catch (cause) {
      setPaperError(cause instanceof Error ? cause.message : "Paper control request failed");
    } finally {
      setPaperBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
    void refreshEventMarkets();
    const timer = window.setInterval(() => void refresh(), 5 * 60_000);
    const marketTimer = window.setInterval(() => void refreshEventMarkets(), 5 * 60_000);
    return () => { window.clearInterval(timer); window.clearInterval(marketTimer); };
  }, [refresh, refreshEventMarkets]);

  const latestByHorizon = (horizon: number) => data?.forecasts.find((forecast) => forecast.horizonHours === horizon);
  const acc = (horizon: string) => data?.accuracy[horizon];
  const paperIsPaused = paper?.account.status.toLowerCase().includes("paused") ?? false;
  const field = (row: PaperRow, ...keys: string[]) => {
    for (const key of keys) if (row[key] !== null && row[key] !== undefined && row[key] !== "") return row[key];
    return null;
  };
  const curvePoints = (paper?.curve ?? []).filter((point) => typeof point.equity === "number");
  const curveValues = curvePoints.map((point) => point.equity as number);
  const curveMin = curveValues.length ? Math.min(...curveValues) : 0;
  const curveMax = curveValues.length ? Math.max(...curveValues) : 0;
  const curveRange = curveMax - curveMin;
  const curvePolyline = curveValues.map((value, index) => {
    const x = curveValues.length < 2 ? 50 : (index / (curveValues.length - 1)) * 100;
    const y = curveRange === 0 ? 50 : 92 - ((value - curveMin) / curveRange) * 84;
    return `${x},${y}`;
  }).join(" ");
  const minimumExecutableOrder = paper.config.minimumExecutableOrder;
  return (
    <section className="btc-research">
      <div className="btc-header">
        <div><div className="eyebrow">Research / Advisory only</div><h1>Bitcoin forecasting</h1><p>Independent market research using public price observations. This module cannot place or modify trades.</p></div>
        <button className="button button-quiet" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15} className={loading ? "btc-spin" : ""} />{loading ? "Refreshing" : "Refresh sources"}</button>
      </div>
      <div className="btc-warning"><AlertTriangle size={16} /><span>Forecasts are experimental, uncalibrated historical-momentum baselines—not trading instructions. The Kalshi 15-minute bot does not consume these outputs.</span></div>
      <section className="btc-card btc-external-feed" aria-labelledby="btc-external-title">
        <div className="btc-section-title">
          <div><h2 id="btc-external-title">Consolidated hourly forecast feed</h2><p>Read-only data from the selected crypto forecaster repository. These forecasts remain independent research and do not drive order placement.</p></div>
          <span className={`btc-external-state ${externalForecasts?.state ?? "unavailable"}`} data-testid="status-external-forecast">
            {externalForecasts?.state ?? (externalLoading ? "loading" : "unavailable")}
          </span>
        </div>
        <div className="btc-external-provenance">
          <span>Source <a href={externalForecasts?.sourceUrl ?? "https://github.com/samuelkreitl-wq/crypto-hourly-forecaster"} target="_blank" rel="noreferrer" data-testid="link-hourly-forecaster">samuelkreitl-wq/crypto-hourly-forecaster ↗</a></span>
          <span>Model <b>{externalForecasts?.modelVersion ?? "Unavailable"}</b></span>
          <span>Source update <b>{timestamp(externalForecasts?.generatedAt ?? null)}</b></span>
          <span>Collected here <b>{timestamp(externalForecasts?.fetchedAt ?? null)}</b></span>
          <span>Forecast age <b>{externalForecasts?.ageSeconds == null ? "Unavailable" : `${Math.floor(externalForecasts.ageSeconds / 60)} min`}</b></span>
        </div>
        {(externalError || externalForecasts?.error) && <div className="btc-error" role="status" data-testid="text-external-forecast-error">{externalError || externalForecasts?.error}. Any stored forecasts are shown with their original timestamps and stale status.</div>}
        {externalForecasts?.assets.length ? <div className="btc-external-grid">
          {externalForecasts.assets.map((forecast) => {
            const metrics = forecast.metrics["24h"];
            return <article className="btc-external-asset" key={forecast.asset} data-testid={`card-external-forecast-${forecast.asset.toLowerCase()}`}>
              <div className="btc-external-asset-head">
                <div><strong>{forecast.asset}</strong><span>{forecast.direction}</span></div>
                <small>v{forecast.modelVersion}</small>
              </div>
              <div className="btc-external-prices">
                <span>Spot<b>{money(forecast.startPrice)}</b></span>
                <span>Forecast<b>{money(forecast.predictedPrice)}</b></span>
                <span>Range<b>{money(forecast.predictedLow)} – {money(forecast.predictedHigh)}</b></span>
              </div>
              <div className="btc-external-meta">
                <span>Target <b>{timestamp(forecast.targetTime)}</b></span>
                <span>Issued <b>{timestamp(forecast.createdAt)}</b></span>
                <span>24h scored <b>{metrics?.n ?? "—"} · hit {metrics?.directionalAccuracy == null ? "—" : `${(metrics.directionalAccuracy * 100).toFixed(1)}%`}</b></span>
                <span>24h MAE <b>{metrics?.maePct == null ? "—" : `${metrics.maePct.toFixed(3)}%`}</b></span>
              </div>
              <small className="btc-external-source">{forecast.dataSource} · collected {timestamp(forecast.fetchedAt)}</small>
            </article>;
          })}
        </div> : <p className="btc-muted" data-testid="text-external-forecast-empty">{externalLoading ? "Loading the public forecast feed…" : "No verified forecast records are available from the external feed."}</p>}
      </section>
      <div className="btc-market-safety"><strong>Live account / order status: not connected.</strong> This Command Center is not verifying a Kalshi account, live orders, fills, cash, or fees, and it will not imply execution from a forecast. Order-placement code from the separate Command-Center-1 repository is not connected here.</div>
      <div className="btc-market-safety"><strong>Paper-trading workflow retired.</strong> No new simulated BTC/Kalshi orders are generated or shown here. Existing historical simulator records remain stored separately and are not live account activity.</div>
      {false && <section className="btc-paper" aria-labelledby="btc-paper-title">
        <div className="btc-paper-heading">
          <div>
            <div className="btc-paper-label"><ShieldCheck size={14} /> Isolated simulator · {paper?.label ?? "Paper account"}</div>
            <h2 id="btc-paper-title">Paper performance</h2>
            <p>Simulation records only. This engine is separate from live execution and cannot place live orders.</p>
          </div>
          <div className="btc-paper-actions">
            <span className={`btc-paper-state ${paperIsPaused ? "paused" : "running"}`}>{paper?.account.status ?? (paperLoading ? "Loading status" : "Status unavailable")}</span>
            <button className="button button-quiet" onClick={() => void refreshPaper()} disabled={paperLoading || paperBusy}><RefreshCw size={13} className={paperLoading ? "btc-spin" : ""} />Refresh</button>
            {paper && <button className="button button-quiet" onClick={() => void controlPaper(paperIsPaused ? "resume" : "pause")} disabled={paperBusy}>
              {paperIsPaused ? <Play size={13} /> : <Pause size={13} />}{paperIsPaused ? "Resume simulator" : "Pause simulator"}
            </button>}
            <button className="button button-danger" onClick={() => { setResetOpen((open) => !open); setResetConfirmation(""); }} disabled={paperBusy}><RotateCcw size={13} />Reset account</button>
          </div>
        </div>
        <div className="btc-paper-banner"><strong>PAPER / SIMULATED ONLY</strong><span>No live execution. Reset clears this simulator account and leaves its engine paused.</span></div>
        {paper && <div className="btc-paper-daily-status">
          <div><strong>Daily testing target / cap</strong><b>{paper.daily.actualTrades} / {paper.daily.targetTrades}</b><span>{paper.daily.remainingCapacity} simulated position{paper.daily.remainingCapacity === 1 ? "" : "s"} of capacity remain for {paper.daily.dateUtc} UTC. This is not a quota; no trades are forced and strategy thresholds are unchanged.</span></div>
          <div><strong>Minimum executable size</strong><b>{minimumExecutableOrder ? paperMoney(minimumExecutableOrder!.totalCost) : "Unavailable"}</b>
            <span>{minimumExecutableOrder
              ? `${minimumExecutableOrder!.contracts} contract · ${paperValue(minimumExecutableOrder!.side).toUpperCase()} · ${paperValue(minimumExecutableOrder!.marketId)} · includes one tick (${paperMoney(minimumExecutableOrder!.slippage)}) and fees (${paperMoney(minimumExecutableOrder!.fees)}); ${minimumExecutableOrder!.withinOrderBudget ? "within" : "above"} the per-order budget.`
              : "No fresh, fee-verified one-contract quote is currently available."} {paper.config.minimumOrderNote}</span>
          </div>
        </div>}
        {paperError && <div className="btc-error" role="alert">{paperError} Paper data may be stale; refresh to retry.</div>}
        {resetOpen && <div className="btc-reset-panel">
          <div><strong>Reset paper account?</strong><p>This destructive action resets the simulated account and leaves the engine paused. It does not affect a live account.</p></div>
          <label>Type <code>RESET PAPER ACCOUNT</code> to confirm
            <input value={resetConfirmation} onChange={(event) => setResetConfirmation(event.target.value)} autoComplete="off" aria-label="Type RESET PAPER ACCOUNT to confirm reset" />
          </label>
          <div className="btc-paper-actions">
            <button className="button button-quiet" onClick={() => { setResetOpen(false); setResetConfirmation(""); }} disabled={paperBusy}>Cancel</button>
            <button className="button button-danger" onClick={() => void controlPaper("reset")} disabled={paperBusy || resetConfirmation !== "RESET PAPER ACCOUNT"}>{paperBusy ? "Resetting…" : "Confirm reset"}</button>
          </div>
        </div>}
        {paperLoading && !paper && <div className="btc-paper-loading" aria-label="Loading paper simulator"><i /><i /><i /><i /></div>}
        {!paperLoading && !paper && <div className="btc-paper-empty"><strong>Paper account unavailable</strong><span>{paperError ? "The simulator feed could not be read. No account values are being assumed." : "The API returned no account snapshot."}</span></div>}
        {paper && <>
          <div className="btc-paper-balances">
            {[
              ["Starting balance", paper.account.startingBalance],
              ["Cash", paper.account.cash],
              ["Equity", paper.account.equity],
              ["Realized P&L", paper.account.realizedPnl],
              ["Unrealized P&L", paper.account.unrealizedPnl],
              ["Drawdown", paper.account.drawdown],
            ].map(([label, value]) => <div className="btc-paper-metric" key={String(label)}><small>{label}</small><strong>{paperMoney(value)}</strong></div>)}
          </div>
          <div className="btc-paper-meta">
            <span>Account created <b>{timestamp(paper.account.createdAt)}</b></span>
            <span>Account updated <b>{timestamp(paper.account.updatedAt)}</b></span>
            <span>Maximum order budget <b>{paperMoney(paper.config.maxOrderBudget)}</b></span>
            <span>Order increment <b>{paperValue(paper.config.orderIncrement)}</b></span>
            <span>Minimum contracts <b>{paperValue(paper.config.minimumContracts)}</b></span>
            <span>Daily trade cap <b>{paperValue(paper.config.dailyTradeCap)}</b></span>
            <span>Training window <b>{paperValue(paper.config.trainingDays)} days</b></span>
          </div>
          <div className="btc-paper-policy">
            <div><strong>Evaluation protocol</strong><span>First {paperValue(paper.config.trainingDays)} days are training; subsequent records are evaluation.</span></div>
            <div><strong>Strategy policy</strong><span>{String(typeof paper.config.strategyPolicy === "string" ? paper.config.strategyPolicy : paperJson(paper.config.strategyPolicy))}</span></div>
            <div><strong>Candidate universe</strong><span>{String(typeof paper.config.candidateUniverse === "string" ? paper.config.candidateUniverse : paperJson(paper.config.candidateUniverse))}</span></div>
            <p>Prospective selection: top 10 candidates. No historical backtest is represented.</p>
          </div>
          <section className="btc-paper-curve" aria-label="Paper account equity curve">
            <div className="btc-paper-curve-head">
              <div><h3>Equity curve</h3><p>Observed account equity · {curvePoints.length} returned point{curvePoints.length === 1 ? "" : "s"}</p></div>
              {curvePoints.length > 0 && <div className="btc-curve-range"><span>First <b>{paperMoney(curvePoints[0].equity)}</b></span><span>Latest <b>{paperMoney(curvePoints[curvePoints.length - 1].equity)}</b></span></div>}
            </div>
            {curvePoints.length === 0 ? <p className="btc-muted">No equity observations returned.</p> : <>
              <svg className="btc-curve-svg" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Equity curve using ${curvePoints.length} observed API values`}>
                {curvePoints.length > 1 && <polyline points={curvePolyline} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />}
                {curvePoints.length === 1 && <circle cx="50" cy="50" r="2.2" fill="currentColor" />}
              </svg>
              <div className="btc-curve-observations">{curvePoints.slice(-5).map((point, index) => <div key={`${point.observed_at ?? "observation"}-${index}`}>
                <strong>{paperTime(point.observed_at)}</strong>
                <span>Equity <b>{paperMoney(point.equity)}</b></span>
                <span>Cash <b>{paperMoney(point.cash)}</b></span>
                <span>Realized <b>{paperMoney(point.realized_pnl)}</b></span>
                <span>Unrealized <b>{paperMoney(point.unrealized_pnl)}</b></span>
                <span>Drawdown <b>{paperMoney(point.drawdown)}</b></span>
              </div>)}</div>
            </>}
          </section>
          <section className="btc-paper-subsection">
            <div className="btc-section-title"><div><h3>Strategies</h3><p>Configured simulator strategies and horizons.</p></div></div>
            {paper.config.strategies.length ? <div className="btc-strategy-list">{paper.config.strategies.map((strategy, index) => <div key={`${strategy.id}-${index}`}><strong>{paperValue(strategy.id)}</strong><span>Version {paperValue(strategy.version)} · Horizon {paperHorizon(strategy.horizon)}</span></div>)}</div> : <p className="btc-muted">No strategies are configured.</p>}
          </section>
          <section className="btc-paper-subsection">
            <div className="btc-section-title"><div><h3>Opportunities</h3><p>Forecast and market inputs are shown with their source times and reported freshness. Probabilities are uncalibrated model outputs.</p></div></div>
            {paper.opportunities.length ? <div className="btc-opportunity-list">{paper.opportunities.map((opportunity, index) => {
              const status = field(opportunity, "status", "decision", "action");
              const reason = field(opportunity, "reasoning", "no_trade_reason", "reason", "skip_reason", "rejection_reason");
              const forecast = opportunity.forecast;
              const market = opportunity.market;
              const sources = opportunity.sources;
              const sourceRows = Array.isArray(sources) ? sources.filter((source): source is PaperRow => typeof source === "object" && source !== null && !Array.isArray(source)) : [];
              const sourceObject = typeof sources === "object" && sources !== null && !Array.isArray(sources) ? sources as PaperRow : null;
              const marketTitle = market ? field(market, "title", "id") : null;
              const statusText = paperValue(status).replaceAll("_", " ").toUpperCase();
              const dataSplit = field(opportunity, "data_split", "dataSplit");
              const forecastTime = forecast ? field(forecast, "issued_at", "issuedAt", "created_at", "timestamp", "as_of") : field(opportunity, "forecast_at", "forecast_timestamp", "forecast_issued_at");
              const marketTime = market ? field(market, "updated_at", "updatedAt", "observed_at", "timestamp", "as_of") : field(opportunity, "market_at", "market_timestamp", "market_updated_at");
              const outcome = field(opportunity, "outcome");
              const outcomeAt = field(opportunity, "outcome_at");
              const realizedPnl = field(opportunity, "realized_pnl");
              return <article className="btc-opportunity" key={String(field(opportunity, "id", "opportunity_id") ?? index)}>
                <div className="btc-opportunity-top"><div><strong>{paperValue(marketTitle ?? field(opportunity, "title", "market_title", "ticker", "id"), `Opportunity ${index + 1}`)}{market && field(market, "id") && marketTitle !== field(market, "id") ? ` · ${paperValue(field(market, "id"))}` : ""}</strong><small><span className={`btc-opportunity-status ${statusText.toLowerCase().replaceAll(" ", "-")}`}>{statusText}</span>{dataSplit !== null && ` · ${paperValue(dataSplit)} split`}{reason ? ` · ${paperValue(reason)}` : ""}</small></div><span>{paperValue(field(opportunity, "freshness", "freshness_status", "market_freshness"))}</span></div>
                <div className="btc-opportunity-facts">
                  <span>Forecast timestamp<b>{paperTime(forecastTime)}</b></span>
                  <span>Market timestamp<b>{paperTime(marketTime)}</b></span>
                  <span>Forecast freshness<b>{paperValue(forecast ? field(forecast, "freshness", "freshness_status") : field(opportunity, "forecast_freshness"))}</b></span>
                  <span>Market freshness<b>{paperValue(market ? field(market, "freshness", "freshness_status") : field(opportunity, "market_freshness"))}</b></span>
                  <span>Forecast target<b>{forecast ? paperMoney(field(forecast, "targetPrice", "target_price")) : "Not provided"}</b></span>
                  <span>Forecast range<b>{forecast ? `${paperMoney(field(forecast, "rangeLow", "range_low"))} – ${paperMoney(field(forecast, "rangeHigh", "range_high"))}` : "Not provided"}</b></span>
                  <span>Market YES probability<b>{paperPercent(market ? field(market, "yesProbability", "yes_probability", "implied_probability") : field(opportunity, "market_probability"))}</b></span>
                  <span>Market YES bid / ask<b>{market ? `${paperCents(field(market, "yesBid", "yes_bid"))} / ${paperCents(field(market, "yesAsk", "yes_ask"))}` : "Not provided"}</b></span>
                </div>
                {(sourceRows.length > 0 || sourceObject || (sources !== null && sources !== undefined && !Array.isArray(sources))) && <div className="btc-source-stamps">
                  <strong>Source observations</strong>
                  {sourceRows.length ? sourceRows.map((source, sourceIndex) => <span key={`${paperValue(field(source, "id", "name", "source"), sourceIndex.toString())}-${sourceIndex}`}>
                    {paperValue(field(source, "name", "source", "provider"), `Source ${sourceIndex + 1}`)} · observed {paperTime(field(source, "observed_at", "observedAt", "captured_at", "capturedAt", "timestamp"))} · freshness {paperValue(field(source, "freshness", "freshness_status", "state"))}
                  </span>) : sourceObject ? <span>{paperValue(field(sourceObject, "venue"), "Source venue unavailable")} · observed {paperTime(field(sourceObject, "observedAt", "observed_at"))} · captured {paperTime(field(sourceObject, "capturedAt", "captured_at"))} · fee model {paperValue(field(sourceObject, "feeModel", "fee_model"))}</span> : <pre>{paperJson(sources)}</pre>}
                </div>}
                {(outcome !== null || outcomeAt !== null || realizedPnl !== null) && <div className="btc-opportunity-outcome"><strong>Outcome</strong><span>{paperValue(outcome)} · settled {paperTime(outcomeAt)} · realized P&amp;L {paperMoney(realizedPnl)}</span></div>}
                <details><summary>Forecast, market &amp; source record</summary><pre>{paperJson({ forecast: forecast ?? null, market: market ?? null, sources: sources ?? null, opportunity })}</pre></details>
              </article>;
            })}</div> : <div className="btc-paper-empty compact"><strong>No opportunities returned</strong><span>There are no simulator opportunity records in the latest response.</span></div>}
          </section>
          <section className="btc-paper-subsection">
            <div className="btc-section-title"><div><h3>Performance by strategy</h3><p>Settled simulator outcomes from the API response.</p></div></div>
            {paper.performance.length ? <div className="btc-performance-list">{paper.performance.map((item, index) => <div className="btc-performance-row" key={`${item.strategyId}-${item.horizonHours}-${index}`}>
              <strong>{paperValue(item.strategyId)}</strong><span>{paperHorizon(item.horizonHours)}</span><span>Split {paperValue(item.data_split ?? item.dataSplit)}</span><span>{item.settledCount} settled · {item.wins} wins · win rate {item.settledCount > 0 ? paperPercent(item.wins / item.settledCount) : "Unavailable"}</span><span>Average P&amp;L {item.settledCount > 0 ? paperMoney(item.averagePnl) : "Unavailable"}</span><span>Average return {item.settledCount > 0 ? paperPercent(item.averageReturn) : "Unavailable"}</span><span>Realized {paperMoney(item.realizedPnl)}</span>
            </div>)}</div> : <div className="btc-paper-empty compact"><strong>No settled performance yet</strong><span>Performance remains unavailable until the API returns settled results.</span></div>}
          </section>
          <div className="btc-paper-records">
            <section className="btc-paper-subsection">
              <div className="btc-section-title"><div><h3>Positions &amp; settlements</h3><p>{paper.positions.length} records · open and settled positions retain full raw fields.</p></div></div>
              {paper.positions.length ? <div className="btc-json-records">{paper.positions.map((position, index) => <details key={String(field(position, "id", "position_id") ?? index)}><summary>{paperValue(field(position, "title", "market_id", "ticker", "market_ticker", "symbol", "id"), `Position ${index + 1}`)} · {paperValue(field(position, "side"))} · {paperValue(field(position, "status"))}</summary><pre>{paperJson(position)}</pre></details>)}</div> : <p className="btc-muted">No position records returned.</p>}
            </section>
            <section className="btc-paper-subsection">
              <div className="btc-section-title"><div><h3>Simulator ledger</h3><p>{paper.ledger.length} record{paper.ledger.length === 1 ? "" : "s"} · entries are read-only.</p></div></div>
              {paper.ledger.length ? <div className="btc-json-records">{paper.ledger.map((entry, index) => <details key={String(field(entry, "id", "ledger_id") ?? index)}><summary>{paperTime(field(entry, "created_at", "timestamp", "occurred_at"))} · {paperValue(field(entry, "entry_type", "event_type", "type", "action", "status"), `Entry ${index + 1}`)}</summary><pre>{paperJson(entry)}</pre></details>)}</div> : <p className="btc-muted">No ledger entries returned.</p>}
            </section>
          </div>
        </>}
      </section>}
      {error && <div className="btc-error">{error} Existing records remain visible; no missing values are filled in.</div>}
      <div className="btc-top-grid">
        <div className="btc-card btc-price-card"><span className="btc-kicker">Verified benchmark</span><strong>{money(data?.currentPrice ?? null)}</strong><span>{data?.benchmark ?? "Kraken BTC/USD spot"} · observed {timestamp(data?.currentObservedAt ?? null)}</span><small>Source disagreement {data?.disagreementPct == null ? "not available" : `${data.disagreementPct.toFixed(3)}%`} · refreshed {timestamp(data?.refreshedAt ?? null)}</small></div>
        {[24, 168].map((horizon) => {
          const forecast = latestByHorizon(horizon);
          return <div className="btc-card" key={horizon}><span className="btc-kicker">{duration(horizon)} forecast</span>{forecast ? <><strong className={`btc-direction ${forecast.direction}`}>{forecast.direction.toUpperCase()}</strong><p>Target {money(forecast.targetPrice)}</p><p>Historical range {money(forecast.rangeLow)} – {money(forecast.rangeHigh)}</p><small>Issued {timestamp(forecast.issuedAt)} · benchmark {money(forecast.benchmarkPrice)}</small></> : <p className="btc-muted">Waiting for enough verified Kraken hourly history. No estimate shown.</p>}</div>;
        })}
      </div>
      <section className="btc-card"><div className="btc-section-title"><div><h2>Source observations</h2><p>Venue prices remain separate; Kraken spot is the scoring benchmark.</p></div><span className="btc-chip"><BrainCircuit size={13} />No calibrated confidence</span></div>
        <div className="btc-source-list">{data?.providers.map((provider) => <div className="btc-source-row" key={provider.provider}><div><strong>{provider.provider}</strong><small>{provider.state}{provider.error ? ` · ${provider.error}` : ""}</small></div><b>{money(provider.price)}</b><small>{timestamp(provider.observedAt)}</small></div>)}</div>
      </section>
      <div className="btc-accuracy-grid">{["24h", "7d"].map((horizon) => {
        const metrics = acc(horizon);
        return <div className="btc-card" key={horizon}><span className="btc-kicker">{horizon} historical scoring</span><strong>{metrics?.resolvedCount ?? 0} resolved</strong><p>Directional accuracy: {metrics?.directionalAccuracy == null ? "not yet measurable" : `${(metrics.directionalAccuracy * 100).toFixed(1)}%`}</p><p>Mean absolute error: {metrics?.meanAbsoluteError == null ? "not yet measurable" : money(metrics.meanAbsoluteError)}</p><small>Persistence baseline error: {metrics?.baselineMeanAbsoluteError == null ? "not yet measurable" : money(metrics.baselineMeanAbsoluteError)}</small></div>;
      })}</div>
      <section className="btc-card"><div className="btc-section-title"><div><h2>Forecast history</h2><p>Time-stamped records are retained and outcomes are resolved after each horizon.</p></div></div>
        <div className="btc-history">{data?.forecasts.length ? data.forecasts.map((forecast) => <div className="btc-history-row" key={forecast.id}><div><strong>{duration(forecast.horizonHours)} · {forecast.direction}</strong><small>{timestamp(forecast.issuedAt)} · target {money(forecast.targetPrice)}</small></div><span>{forecast.resolvedAt ? `Actual ${money(forecast.actualPrice)} · error ${money(forecast.absoluteError)}` : "Outcome pending"}</span><small>{forecast.model} · evidence: {forecast.evidence.source}, {forecast.evidence.candleCount} hourly candles ({timestamp(forecast.evidence.from)} – {timestamp(forecast.evidence.through)})</small></div>) : <p className="btc-muted">No forecasts have been recorded yet.</p>}</div>
      </section>
      <section className="btc-card btc-event-markets">
        <div className="btc-section-title"><div><h2>Prediction-market comparison</h2><p>Showing up to 10 active BTC candidates per venue. Event-contract odds stay separate from BTC spot prices and forecast targets.</p></div><button className="button button-quiet" onClick={() => void refreshEventMarkets()}><RefreshCw size={13} />Refresh venues</button></div>
        <div className="btc-market-safety">{eventMarkets?.comparisonNotice ?? "Checking public market feeds. No odds are combined until contract terms match."} Fees are not deducted from displayed probabilities; no net edge or arbitrage estimate is made.</div>
        {eventMarkets?.error && <div className="btc-error">{eventMarkets.error}</div>}
        <div className="btc-venue-status">{eventMarkets?.providers.map((provider) => <div key={provider.venue}><strong>{provider.venue}</strong><span className={provider.state}>{provider.state}</span><small>{provider.detail} Checked {timestamp(provider.checkedAt)}</small></div>)}</div>
        <div className="btc-contract-list">{eventMarkets?.markets.map((market) => <article className="btc-contract" key={`${market.venue}-${market.id}`}>
          <div className="btc-contract-heading"><div><strong>{market.venue} · {market.title}</strong><small>{market.id} · closes/resolves {timestamp(market.closeAt)}</small></div><span className={`btc-match ${market.matchStatus}`}>{market.matchStatus === "equivalent" ? "Equivalent terms" : "Not matched"}</span></div>
          <div className="btc-contract-data">
            <span><small>YES / equivalent</small><b>{probability(market.yesProbability)}</b></span>
            <span><small>NO / opposite</small><b>{probability(market.noProbability)}</b></span>
            <span><small>YES bid / ask</small><b>{cents(market.yesBid)} / {cents(market.yesAsk)}</b></span>
            <span><small>NO bid / ask</small><b>{cents(market.noBid)} / {cents(market.noAsk)}</b></span>
            <span><small>Spread</small><b>{market.spread === null ? "Not provided" : `${(market.spread * 100).toFixed(2)}¢`}</b></span>
            <span><small>Volume / liquidity or open interest</small><b>{market.volume === null ? "—" : market.volume.toLocaleString()} / {market.liquidity === null ? "—" : market.liquidity.toLocaleString()}</b></span>
            <span><small>Venue update / book capture</small><b>{timestamp(market.updatedAt)} / {timestamp(market.bookCapturedAt)} · {market.freshness}</b></span>
          </div>
          <p><strong>Settlement:</strong> {market.settlementSource}. {market.resolutionRule}</p>
          <p><strong>Fees:</strong> {market.feeStatus}. <strong>History:</strong> {market.history.length} snapshots retained.</p>
          <p className="btc-contract-history">Recent normalized YES observations: {market.history.slice(0, 6).reverse().map((point) => `${timestamp(point.capturedAt)} ${probability(point.yesProbability)}`).join(" · ") || "none yet"}</p>
          {market.mismatchReasons.length > 0 && <p className="btc-mismatch"><strong>Not combined:</strong> {market.mismatchReasons.join("; ")}.</p>}
          {market.termsUrl && <a href={market.termsUrl} target="_blank" rel="noreferrer">View venue market and terms ↗</a>}
        </article>)}</div>
        {!eventMarkets?.markets.length && <p className="btc-muted">No live market records were returned. Venue failures remain visible above.</p>}
      </section>
      <p className="btc-footnote">Public-source status and timestamps are shown explicitly. Forecasts are generated no more than once per hour and use Kraken hourly candles. TradingView, Webull, and tastytrade are not connected; no API access or permissions are assumed.</p>
    </section>
  );
}
