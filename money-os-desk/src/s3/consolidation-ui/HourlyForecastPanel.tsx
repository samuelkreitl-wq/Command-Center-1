import { useState } from "react";
import type { HourlyAssetForecast, HourlyForecastSnapshot } from "../../../../server/hourly-forecast";

type Props = {
  snapshot: HourlyForecastSnapshot | null;
  loading: boolean;
  onRefresh: () => void;
};

const ASSET_ORDER = ["BTC", "ETH", "SOL", "HYPE"];

function price(value: number, asset: string) {
  const digits = asset === "HYPE" ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function percent(value: number, digits = 2) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

function time(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return "time unavailable";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
}

function ForecastMetrics({ item }: { item: HourlyAssetForecast }) {
  const short = item.metrics.last24Hours;
  const week = item.metrics.last7Days;
  if (!short && !week) return <p className="ccw-helper">No completed forecast scores were supplied for this asset.</p>;
  return (
    <div className="ccw-forecast-metrics" aria-label={`${item.asset} forecast accuracy`}>
      {short && <>
        <div><span>24h direction hit rate</span><strong>{(short.directionalAccuracy * 100).toFixed(1)}%</strong><small>{short.n} scored hours</small></div>
        <div><span>24h mean absolute error</span><strong>{short.meanAbsoluteErrorPercent.toFixed(3)}%</strong><small>of actual close</small></div>
        <div><span>24h close in forecast range</span><strong>{(short.rangeHitRate * 100).toFixed(1)}%</strong><small>{short.n} scored hours</small></div>
      </>}
      {week && <div><span>7d direction hit rate</span><strong>{(week.directionalAccuracy * 100).toFixed(1)}%</strong><small>{week.n} scored hours</small></div>}
    </div>
  );
}

export function HourlyForecastPanel({ snapshot, loading, onRefresh }: Props) {
  const [selectedAsset, setSelectedAsset] = useState("BTC");
  const selected = snapshot?.assets?.find((item) => item.asset === selectedAsset)
    ?? snapshot?.assets?.find((item) => item.asset === "BTC");
  const forecast = selected?.forecast;
  const status = snapshot?.status;
  const statusLabel = loading && !snapshot
    ? "Checking source"
    : status === "fresh"
      ? "Source fresh"
      : status === "stale"
        ? "STALE"
        : "Unavailable";

  return (
    <section className="ccw-panel ccw-hourly-forecast" aria-label="Bitcoin hourly forecast">
      <div className="ccw-panel-head ccw-forecast-header">
        <div>
          <div className="ccw-eyebrow">External hourly forecaster</div>
          <h2>BTC hourly outlook</h2>
          <p>Read-only output from the public Kraken-based forecast project. Cursor itself is not connected.</p>
        </div>
        <div className="ccw-forecast-actions">
          <span className="ccw-tag" data-state={status ?? (loading ? "loading" : "unavailable")}>{statusLabel}</span>
          <button type="button" className="ccw-button ccw-compact" onClick={onRefresh} disabled={loading}>
            {loading ? "Checking…" : "Refresh source"}
          </button>
        </div>
      </div>
      <div className="ccw-panel-body">
        {loading && !snapshot && <p className="ccw-empty" role="status">Loading the published forecast…</p>}
        {!loading && status === "unavailable" && (
          <div className="ccw-empty" role="status">{snapshot?.message ?? "No published forecast is available. No estimate is being substituted."}</div>
        )}
        {snapshot && status !== "unavailable" && (
          <>
            {status === "stale" && (
              <div className="ccw-forecast-warning" role="status">
                <strong>Stale forecast — do not treat this as current.</strong>
                {snapshot.message && <span>{snapshot.message}</span>}
                <span>Source last updated {time(snapshot.generatedAt)}{snapshot.ageMinutes !== undefined ? ` · ${snapshot.ageMinutes} minutes old` : ""}.</span>
              </div>
            )}
            {status === "fresh" && snapshot.generatedAt && (
              <p className="ccw-forecast-freshness">
                Published source updated {time(snapshot.generatedAt)} · {snapshot.ageMinutes ?? "?"} minutes ago.
                Freshness limit {snapshot.staleAfterMinutes} minutes; forecasts are also stale after their target hour passes.
              </p>
            )}
            {snapshot.message && status !== "stale" && <p className="ccw-helper">{snapshot.message}</p>}
            <div className="ccw-forecast-toolbar">
              <div className="ccw-asset-picker" role="group" aria-label="Forecast asset">
                {ASSET_ORDER.filter((asset) => snapshot.assets?.some((item) => item.asset === asset)).map((asset) => (
                  <button type="button" key={asset} aria-pressed={selectedAsset === asset} onClick={() => setSelectedAsset(asset)}>{asset}</button>
                ))}
              </div>
              <a href={snapshot.dashboardUrl} target="_blank" rel="noreferrer">Open source dashboard</a>
            </div>
            {!forecast || !selected ? (
              <div className="ccw-empty">No hourly forecast is published for {selectedAsset}.</div>
            ) : (
              <>
                <div className="ccw-forecast-main">
                  <div className="ccw-forecast-direction">
                    <span>{selected.asset} · heuristic outlook</span>
                    <strong>{forecast.direction}</strong>
                    <small>Forecast target {time(forecast.targetTime)}</small>
                  </div>
                  <div className="ccw-forecast-value"><span>Forecast close</span><strong>{price(forecast.predictedPrice, selected.asset)}</strong><small>from {price(forecast.startPrice, selected.asset)}</small></div>
                  <div className="ccw-forecast-value"><span>Forecast range</span><strong>{price(forecast.predictedLow, selected.asset)} – {price(forecast.predictedHigh, selected.asset)}</strong><small>not a guaranteed bound</small></div>
                </div>
                <ForecastMetrics item={selected} />
                {forecast.mainFactors.length > 0 && (
                  <div className="ccw-forecast-factors">
                    <strong>Model factors</strong>
                    <ul>{forecast.mainFactors.map((factor) => <li key={factor}>{factor}</li>)}</ul>
                  </div>
                )}
                <div className="ccw-forecast-footnote">
                  Generated {time(forecast.createdAt)} · {forecast.dataSource} · {snapshot.modelVersion ?? "model version unreported"}.
                  This is an experimental heuristic, not a verified probability or trading instruction. The Command Center does not run this forecaster or place orders.
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
