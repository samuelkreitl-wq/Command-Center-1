import { useCallback, useEffect, useState } from "react";
import type { buildEarlyWarningPayload } from "../../../../server/early-warning";
import { deskAuthHeaders } from "../../lib/desk-auth";

type Payload = ReturnType<typeof buildEarlyWarningPayload>;
type BacktestPeriod = {
  id: string;
  label: string;
  largestDecline: { pct: number; lowAt: string };
  firstWatch: { at: string; hoursBeforeLow: number } | null;
  firstWarning: { at: string; hoursBeforeLow: number } | null;
  crashOutcomes24h: { confirmed: number; partial: number; falseAlarm: number; insufficient: number };
  hoursInState: Record<string, number>;
  hoursEvaluated: number;
};

const usd = (value: number | null | undefined) => value === null || value === undefined ? "—" : `$${Math.round(value).toLocaleString("en-US")}`;
const pct = (value: number | null | undefined, digits = 1) => value === null || value === undefined ? "—" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;

function time(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(value));
}

const STATE_TONE: Record<string, string> = {
  unknown: "unknown",
  normal: "normal",
  "crash-risk-watch": "watch",
  "crash-warning": "warning",
  "recovery-watch": "recovery",
};

export function EarlyWarningPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/desk/early-warning", { headers: deskAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setData(await response.json() as Payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  const latest = data?.latest?.assessment ?? null;
  const state = latest?.state ?? "unknown";
  const backtestPeriods = (data?.backtest?.periods ?? []) as BacktestPeriod[];

  return (
    <section className="ccw-panel ccw-ew" aria-label="Crash and recovery early warning">
      <div className="ccw-panel-head ccw-forecast-header">
        <div>
          <div className="ccw-eyebrow">Money Bot · market monitor · read-only</div>
          <h2>Crash &amp; recovery early warning</h2>
          <p>Checks free public BTC data every 5 minutes while this server is running. Cannot place, change or cancel orders. Scores are heuristic points, not probabilities.</p>
        </div>
        <div className="ccw-forecast-actions">
          <span className="ccw-ew-state" data-tone={STATE_TONE[state]}>{latest?.stateLabel ?? (data ? "No check yet" : "Loading")}</span>
          <button type="button" className="ccw-button ccw-compact" onClick={() => void load()} disabled={loading}>{loading ? "Loading…" : "Reload"}</button>
        </div>
      </div>
      <div className="ccw-panel-body">
        {error && <div className="ccw-forecast-warning"><strong>Monitor endpoint unavailable</strong><span>{error}</span></div>}
        {data && data.alerts.length > 0 && (
          <ul className="ccw-ew-alerts" aria-label="Monitor alerts">
            {data.alerts.slice(0, 8).map((alert, index) => <li key={index} data-level={alert.level}>{alert.message}</li>)}
          </ul>
        )}
        {data && (
          <p className="ccw-forecast-freshness">
            Last successful check {time(data.heartbeat.lastSuccessAt)}{data.heartbeat.minutesSinceSuccess !== null ? ` (${data.heartbeat.minutesSinceSuccess} min ago)` : ""} · last attempt {time(data.heartbeat.lastAttemptAt)} {data.heartbeat.lastAttemptOk === false ? "failed" : ""} · {data.heartbeat.totalChecks} checks recorded · {data.schedule.runsInThisProcess ? "5-minute monitor running in this server" : "monitor not running in this server"}
          </p>
        )}
        {latest && (
          <>
            <div className="ccw-ew-main">
              <div><span>Crash-risk score</span><strong>{latest.crashScore ?? "—"}<small>/100</small></strong><small>Watch ≥30 · warning ≥60 · heuristic</small></div>
              <div><span>Recovery score</span><strong>{latest.recoveryScore ?? "—"}{latest.recoveryScore !== null && <small>/100</small>}</strong><small>{latest.recoveryScore === null ? "Only scored after a crash alert" : "Heuristic, not a probability"}</small></div>
              <div><span>BTC price</span><strong>{usd(latest.price)}</strong><small>{latest.priceSource ?? "no price source"}{latest.priceCrossCheck ? ` · ${latest.priceCrossCheck}` : ""}</small></div>
              <div><span>Moves</span><strong className="ccw-ew-mono">1h {pct(latest.metrics.r1)} · 4h {pct(latest.metrics.r4)} · 24h {pct(latest.metrics.r24)}</strong><small>{pct(latest.metrics.drawdownFrom7dHigh)} from 7-day high {usd(latest.metrics.high7d)}</small></div>
              <div><span>Inputs available</span><strong>{latest.coverage.available}/{latest.coverage.total}</strong><small>{latest.coverage.missing.map((item) => item.id).join(", ") || "all crash inputs read"}</small></div>
            </div>

            <div className="ccw-ew-columns">
              <div>
                <h3>Triggering evidence</h3>
                {latest.triggers.length === 0 && latest.recoveryTriggers.length === 0 && <p className="ccw-helper">No rule is triggered in the latest check.</p>}
                <ul className="ccw-ew-evidence">
                  {latest.triggers.map((item) => <li key={item} data-side="crash">{item}</li>)}
                  {latest.recoveryTriggers.map((item) => <li key={item} data-side="recovery">{item}</li>)}
                </ul>
                <h3>Market structure (4h)</h3>
                <p className="ccw-ew-note">{latest.structure.summary}{latest.structure.higherLowSinceCrashLow !== null ? ` · higher low since crash low: ${latest.structure.higherLowSinceCrashLow ? "yes" : "no"}` : ""}</p>
                <table className="ccw-ew-table">
                  <thead><tr><th>Level</th><th>Price</th><th>Status</th></tr></thead>
                  <tbody>
                    {latest.levels.map((level, index) => <tr key={index}><td>{level.label}</td><td>{usd(level.price)}</td><td data-status={level.status}>{level.status}</td></tr>)}
                    {latest.levels.length === 0 && <tr><td colSpan={3}>No levels yet (needs swing points or an active episode).</td></tr>}
                  </tbody>
                </table>
              </div>
              <div>
                <h3>{latest.target.label}</h3>
                <div className="ccw-ew-target">
                  <div className="ccw-ew-bar"><div style={{ width: `${Math.round((latest.target.progressPct ?? 0) * 100)}%` }} /></div>
                  <p>
                    {latest.target.reached ? `Reached ${time(latest.target.reachedAt)}.` : `${pct(latest.target.remainingPct)} from ${usd(latest.price)} to ${usd(latest.target.target)}.`}
                    {latest.target.progressPct !== null ? ` ${Math.round(latest.target.progressPct * 100)}% of the way from the crash low.` : " Progress is measured from the crash low once an episode is recorded."}
                    {latest.target.highSinceLow !== null ? ` High since low ${usd(latest.target.highSinceLow)}.` : ""}
                  </p>
                  {latest.target.levelsBetween.length > 0 && <p>Levels in between: {latest.target.levelsBetween.map(usd).join(", ")}</p>}
                  <p className="ccw-ew-note">{latest.target.note}</p>
                </div>
                <h3>Last 48h</h3>
                <div className="ccw-ew-spark" aria-label="Crash score history">
                  {(data?.history ?? []).map((point) => (
                    <span key={point.at} title={`${time(point.at)} · ${point.state} · score ${point.crashScore ?? "—"}`} data-tone={STATE_TONE[point.state]} style={{ height: `${Math.max(4, point.crashScore ?? 0)}%` }} />
                  ))}
                  {(data?.history ?? []).length === 0 && <p className="ccw-helper">No history yet.</p>}
                </div>
              </div>
            </div>

            <details className="ccw-ew-details">
              <summary>All rules in this check ({latest.components.length})</summary>
              <table className="ccw-ew-table">
                <thead><tr><th>Side</th><th>Rule</th><th>Status</th><th>Points</th><th>Value</th><th>Threshold</th></tr></thead>
                <tbody>
                  {latest.components.map((item) => (
                    <tr key={`${item.side}-${item.id}`}>
                      <td>{item.side}</td><td>{item.label}</td><td data-status={item.status}>{item.status}</td><td>{item.points}/{item.maxPoints}</td>
                      <td>{item.value ?? item.evidence ?? "—"}</td><td>{item.rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}

        {data?.latest && (
          <details className="ccw-ew-details">
            <summary>Sources and freshness ({data.latest.sources.filter((source) => source.status === "ok").length}/{data.latest.sources.length} ok)</summary>
            <table className="ccw-ew-table">
              <thead><tr><th>Source</th><th>Status</th><th>Newest data</th><th>Fetched</th><th>Detail</th></tr></thead>
              <tbody>
                {data.latest.sources.map((source) => (
                  <tr key={source.id}><td>{source.name}</td><td data-status={source.status}>{source.status}</td><td>{time(source.observedAt)}{source.ageMinutes !== null ? ` (${source.ageMinutes} min)` : ""}</td><td>{time(source.fetchedAt)}</td><td>{source.detail}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        )}

        {data && (
          <div className="ccw-ew-columns">
            <div>
              <h3>Warning history</h3>
              {data.warnings.length === 0 && <p className="ccw-helper">No warnings recorded by the live monitor yet.</p>}
              <ul className="ccw-ew-history">
                {data.warnings.slice(0, 10).map((warning) => (
                  <li key={warning.id}>
                    <strong data-tone={STATE_TONE[warning.kind]}>{warning.kind}</strong> {time(warning.at)} at {usd(warning.price)} · score {warning.kind === "recovery-watch" ? warning.recoveryScore : warning.crashScore}
                    <small>{warning.outcomes.length ? warning.outcomes.map((outcome) => `${outcome.horizonHours}h: ${outcome.label}`).join(" · ") : "outcome pending"}</small>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Uptime gaps (no check for more than 12 min)</h3>
              {data.gaps.length === 0 && <p className="ccw-helper">No gaps recorded.</p>}
              <ul className="ccw-ew-history">
                {data.gaps.slice(0, 8).map((gap) => <li key={gap.from}>{time(gap.from)} → {gap.open ? "now (ongoing)" : time(gap.to)} <small>{gap.minutes} min</small></li>)}
              </ul>
            </div>
          </div>
        )}

        {backtestPeriods.length > 0 && (
          <details className="ccw-ew-details">
            <summary>Backtest without lookahead ({time(data?.backtest?.generatedAt ?? null)}) · heuristic, small sample, not calibrated</summary>
            <table className="ccw-ew-table">
              <thead><tr><th>Period</th><th>Largest decline</th><th>First watch</th><th>First warning</th><th>24h outcomes (confirmed / partial / false)</th></tr></thead>
              <tbody>
                {backtestPeriods.map((period) => (
                  <tr key={period.id}>
                    <td>{period.label}</td>
                    <td>{pct(period.largestDecline.pct)}</td>
                    <td>{period.firstWatch ? `${time(period.firstWatch.at)} (${period.firstWatch.hoursBeforeLow}h before low)` : "none"}</td>
                    <td>{period.firstWarning ? `${time(period.firstWarning.at)} (${period.firstWarning.hoursBeforeLow}h before low)` : "none"}</td>
                    <td>{period.crashOutcomes24h.confirmed} / {period.crashOutcomes24h.partial} / {period.crashOutcomes24h.falseAlarm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ccw-ew-note">Replay omits liquidations, order book, headlines and ETF flows (no free history). Full report: docs/EARLY_WARNING_BACKTEST.md.</p>
          </details>
        )}

        <p className="ccw-forecast-footnote">
          {data?.schedule.availability ?? "Runs only while this server is up."} Missing or failed sources are shown as unavailable and are never counted as zero risk. News matches are keyword hits on headlines from trusted outlets and Fed/SEC press feeds, not verified facts. Liquidations are OKX only. The $65,000 line is a user-set tracking level, not a forecast.
        </p>
      </div>
    </section>
  );
}
