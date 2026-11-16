import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, RefreshCw } from "lucide-react";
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

const money = (value: number | null) => value == null ? "Unavailable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);
const timestamp = (value: string | null) => value ? new Date(value).toLocaleString() : "Not available";
const duration = (hours: number) => hours === 24 ? "24 hours" : "7 days";

export default function BitcoinForecasting() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const latestByHorizon = (horizon: number) => data?.forecasts.find((forecast) => forecast.horizonHours === horizon);
  const acc = (horizon: string) => data?.accuracy[horizon];
  return (
    <section className="btc-research">
      <div className="btc-header">
        <div><div className="eyebrow">Research / Advisory only</div><h1>Bitcoin forecasting</h1><p>Independent market research using public price observations. This module cannot place or modify trades.</p></div>
        <button className="button button-quiet" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15} className={loading ? "btc-spin" : ""} />{loading ? "Refreshing" : "Refresh sources"}</button>
      </div>
      <div className="btc-warning"><AlertTriangle size={16} /><span>Forecasts are experimental, uncalibrated historical-momentum baselines—not trading instructions. The Kalshi 15-minute bot does not consume these outputs.</span></div>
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
      <p className="btc-footnote">Public-source status and timestamps are shown explicitly. Forecasts are generated no more than once per hour and use Kraken hourly candles. TradingView, Webull, and tastytrade are not connected; no API access or permissions are assumed.</p>
    </section>
  );
}
