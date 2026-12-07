import { useEffect, useState } from "react";
import { readJson } from "./lib/read-json";

type ForecastRow = {
  forecast_hour_et: string;
  target_time_et: string;
  created_at_et: string;
  start_price: number;
  predicted_price: number;
  predicted_low: number;
  predicted_high: number;
  direction: "UP" | "DOWN" | "SIDEWAYS";
  confidence: number;
  main_factors?: string[];
};

type MetricRow = { n: number; mae_pct?: number; directional_accuracy?: number; range_hit_rate?: number };

type LatestPayload = {
  generated_at_et: string;
  model_version: string;
  empty: boolean;
  last_run: { status?: string; started_at_et: string; gaps: string[]; errors: string[] } | null;
  assets: Record<string, { pair: string; latest_forecast: ForecastRow | null; metrics: Record<string, MetricRow> }>;
};

type HistoryRow = ForecastRow & { actual_close?: number; pct_error?: number; actual_direction?: string; direction_correct?: boolean; in_range?: boolean };

const ASSETS = ["BTC", "ETH", "SOL", "HYPE"];

const price = (n: number | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 100 ? 4 : 2 });
const pct = (n: number | undefined, digits = 0) => (n == null ? "—" : `${(n * 100).toFixed(digits)}%`);
/** "2026-12-07T12:00-05:00" -> "Dec 7, 12:00 ET". The string is already New York time. */
const etLabel = (iso: string | undefined) => {
  const m = iso?.match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return "—";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(m[1]) - 1]} ${Number(m[2])}, ${m[3]}:${m[4]} ET`;
};

export function ForecasterSection() {
  const [latest, setLatest] = useState<LatestPayload | null>(null);
  const [asset, setAsset] = useState("BTC");
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () => void readJson<LatestPayload>("/api/forecaster/latest").then((data) => { setLatest(data); setError(""); }).catch((err) => setError(err instanceof Error ? err.message : "Forecaster unavailable"));
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void readJson<{ rows: HistoryRow[] }>(`/api/forecaster/history?asset=${asset}&limit=48`).then((data) => setHistory(data.rows)).catch(() => setHistory([]));
  }, [asset, latest?.generated_at_et]);

  return (
    <main className="main" data-testid="section-forecaster">
      <div className="page-heading">
        <div>
          <div className="eyebrow">Hourly · Kraken public data · forecasting only</div>
          <h1>Crypto forecaster</h1>
          <p>Each hour the desk forecasts the close at the next :00 ET for BTC, ETH, SOL and HYPE, then scores it against Kraken's completed candle. It never places an order.</p>
        </div>
        <div className="time-stamp">{latest?.last_run ? `LAST RUN ${etLabel(latest.last_run.started_at_et)}` : "NO RUN YET"}<br />{latest?.last_run?.status ? latest.last_run.status.toUpperCase() : ""}</div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {latest?.empty && <div className="placeholder">No forecast has been recorded yet. The server logs one at the top of each ET hour.</div>}
      <div className="pick-grid">
        {ASSETS.map((a) => {
          const data = latest?.assets[a];
          const f = data?.latest_forecast;
          const m24 = data?.metrics["24h"];
          return (
            <section className="panel" key={a} data-testid={`forecast-${a}`}>
              <div className="panel-head">
                <div>
                  <div className="panel-title">{a}</div>
                  <div className="panel-kicker">{f ? `Close at ${etLabel(f.target_time_et)}` : "No forecast yet"}</div>
                </div>
                <span className="window-badge">{f ? `${f.direction} · ${pct(f.confidence)}` : "—"}</span>
              </div>
              {f && (
                <div className="floor-summary">
                  <div className="subtle-label">Start {price(f.start_price)} → predicted close</div>
                  <div className="floor-value">{price(f.predicted_price)}</div>
                  <p className="floor-meta">~1-sigma range {price(f.predicted_low)} to {price(f.predicted_high)}</p>
                  <p className="floor-meta">Made {etLabel(f.created_at_et)}</p>
                  {(f.main_factors || []).slice(0, 5).map((line) => <p className="floor-meta" key={line}>{line}</p>)}
                </div>
              )}
              <p className="floor-meta" style={{ padding: "0 14px 14px" }}>
                {m24 && m24.n > 0 ? `24h scored ${m24.n}: direction ${pct(m24.directional_accuracy)}, in range ${pct(m24.range_hit_rate)}, MAE ${m24.mae_pct?.toFixed(3)}%` : "Not scored yet. A forecast is scored once its hour ends."}
              </p>
            </section>
          );
        })}
      </div>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Forecast history</div>
            <div className="panel-kicker">Append-only · {latest?.model_version ?? "heuristic-v1"}</div>
          </div>
          <div>
            {ASSETS.map((a) => <button key={a} className={a === asset ? "button-primary" : "button-secondary"} onClick={() => setAsset(a)}>{a}</button>)}
          </div>
        </div>
        {history.length === 0 ? <div className="placeholder">No history for {asset} yet.</div> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Hour</th><th>Start</th><th>Predicted close</th><th>Range</th><th>Call</th><th>Actual close</th><th>Error</th><th>Result</th></tr></thead>
              <tbody>
                {history.map((row) => (
                  <tr key={row.forecast_hour_et}>
                    <td className="table-primary">{etLabel(row.forecast_hour_et)}</td>
                    <td>{price(row.start_price)}</td>
                    <td>{price(row.predicted_price)}</td>
                    <td>{price(row.predicted_low)} – {price(row.predicted_high)}</td>
                    <td>{row.direction} · {pct(row.confidence)}</td>
                    <td>{price(row.actual_close)}</td>
                    <td>{row.pct_error == null ? "—" : `${row.pct_error >= 0 ? "+" : ""}${row.pct_error.toFixed(3)}%`}</td>
                    <td className={row.direction_correct == null ? "" : row.direction_correct ? "result-good" : "result-bad"}>{row.direction_correct == null ? "Pending" : `${row.direction_correct ? "Direction hit" : "Direction miss"}${row.in_range ? ", in range" : ""}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
