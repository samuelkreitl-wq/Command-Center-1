/**
 * Early-warning command line.
 *   npm run early-warning:check     one live check (same code the 5-minute monitor runs)
 *   npm run early-warning:backtest  no-lookahead replay; writes backtest.json and docs/EARLY_WARNING_BACKTEST.md
 * Read-only market data only. Cannot place, change or cancel orders.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { runBacktest } from "./early-warning-backtest.js";
import { runEarlyWarningCheck } from "./early-warning.js";
import { ewRoot, writeBacktest } from "./early-warning-store.js";

const pct = (value: number | null | undefined, digits = 1) => value === null || value === undefined ? "—" : `${(value * 100).toFixed(digits)}%`;
const usd = (value: number | null | undefined) => value === null || value === undefined ? "—" : `$${Math.round(value).toLocaleString("en-US")}`;
const time = (iso: string | null | undefined) => iso ? iso.slice(0, 16).replace("T", " ") + " UTC" : "—";

type Report = Awaited<ReturnType<typeof runBacktest>>;

export function backtestMarkdown(report: Report): string {
  const lines: string[] = [];
  lines.push("# Early-warning backtest", "");
  lines.push(`Generated ${time(report.generatedAt)} by \`npm run early-warning:backtest\`. This file is overwritten on each run.`, "");
  lines.push("**What this is.** An hourly replay of the same scoring rules the live monitor uses, fed only data that existed at each hour (closed candles; DVOL at bar close; open interest one hour after its bucket; funding at its funding time; Fear & Greed only after its day ended).", "");
  lines.push("**What this is not.** The scores are heuristic points (0–100), not probabilities. Six periods are far too few to calibrate anything, so no hit rate here should be read as a probability. Liquidations, the order book, headlines and ETF flows have no free history, so they are unavailable in every replayed hour: the live monitor can score up to 35 points more than the replay.", "");
  lines.push("Outcome rules: a crash alert is *confirmed* if BTC fell a further 5% or more below the alert price within the horizon, *partial* for 3–5%, otherwise a *false alarm*. A recovery-watch alert *failed* if price made a new low under the crash low within 72h, *held* if it did not and gained at least 3%, otherwise *inconclusive*.", "");
  const s = report.summary;
  lines.push("## Summary", "");
  lines.push(`- Crash-side alerts across all periods: ${s.crashAlerts}`);
  lines.push(`- Scored at 24h: ${s.crashAlertsScored24h}; false alarms at 24h: ${s.falseAlarms24h} (${pct(s.falseAlarmShare24h, 0)} of scored, small sample)`, "");
  lines.push("| Period | Largest decline | First watch | First warning | Crash alerts (24h: confirmed / partial / false) | Hours in watch / warning |");
  lines.push("|---|---|---|---|---|---|");
  for (const p of report.periods) {
    const w = p.firstWatch;
    const k = p.firstWarning;
    const fmt = (a: typeof w) => a ? `${time(a.at)} at ${usd(a.price)} (${a.hoursBeforeLow}h before low${a.declineAlreadyDonePct !== null ? `, ${pct(a.declineAlreadyDonePct, 0)} of the decline already done` : ""})` : "none";
    lines.push(`| ${p.label} | ${pct(p.largestDecline.pct)} (${usd(p.largestDecline.high)} → ${usd(p.largestDecline.low)}, low ${time(p.largestDecline.lowAt)}) | ${fmt(w)} | ${fmt(k)} | ${p.alerts.crashRiskWatch + p.alerts.crashWarning} (${p.crashOutcomes24h.confirmed} / ${p.crashOutcomes24h.partial} / ${p.crashOutcomes24h.falseAlarm}${p.crashOutcomes24h.insufficient ? `, ${p.crashOutcomes24h.insufficient} not yet scorable` : ""}) | ${p.hoursInState["crash-risk-watch"]} / ${p.hoursInState["crash-warning"]} of ${p.hoursEvaluated} |`);
  }
  lines.push("");
  for (const p of report.periods) {
    lines.push(`## ${p.label}`, "");
    lines.push(`Kind: ${p.kind}. Hours evaluated: ${p.hoursEvaluated}. Max crash score: ${p.maxCrashScore}. Recovery-watch alerts: ${p.alerts.recoveryWatch} (72h: ${p.recoveryOutcomes72h.held} held, ${p.recoveryOutcomes72h.failed} failed, ${p.recoveryOutcomes72h.inconclusive} inconclusive, ${p.recoveryOutcomes72h.insufficient} not yet scorable).`, "");
    lines.push(`Input availability (share of hours): ${Object.entries(p.componentAvailability).map(([id, share]) => `${id} ${pct(share, 0)}`).join(", ")}.`, "");
    if (p.alertLog.length) {
      lines.push("| Time | Alert | Price | Score | Outcome | Evidence |", "|---|---|---|---|---|---|");
      for (const a of p.alertLog.slice(0, 25)) {
        const outcome = a.outcomes.map((o) => `${o.horizonHours}h ${o.label}${o.maxDrawdownPct !== null ? ` (${pct(o.maxDrawdownPct)})` : ""}`).join("; ");
        lines.push(`| ${time(a.at)} | ${a.kind} | ${usd(a.price)} | ${a.kind === "recovery-watch" ? `R ${a.recoveryScore ?? "—"}` : a.crashScore} | ${outcome || "—"} | ${a.triggers.map((t) => t.replace(/\|/g, "/")).join("; ").slice(0, 300)} |`);
      }
      if (p.alertLog.length > 25) lines.push(`| … | ${p.alertLog.length - 25} more in backtest.json | | | | |`);
      lines.push("");
    } else {
      lines.push("No alerts in this period.", "");
    }
    lines.push("Data used:", "");
    for (const src of p.provenance) lines.push(`- ${src.source}: ${src.points} points, ${time(src.first)} → ${time(src.last)} (fetched ${time(src.fetchedAt)})`);
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const command = process.argv[2];
  if (command === "check") {
    const snapshot = await runEarlyWarningCheck("manual");
    const a = snapshot.assessment;
    console.log(JSON.stringify({ at: a.at, state: a.state, crashScore: a.crashScore, recoveryScore: a.recoveryScore, price: a.price, triggers: a.triggers, missing: a.coverage.missing, sources: snapshot.sources.map((s) => ({ id: s.id, status: s.status, ageMinutes: s.ageMinutes })) }, null, 2));
    return;
  }
  if (command === "backtest") {
    const cacheDir = path.join(process.cwd(), "generated-artifacts", "early-warning", "raw");
    const report = await runBacktest(cacheDir);
    writeBacktest(ewRoot(), report);
    writeFileSync(path.join(process.cwd(), "generated-artifacts", "early-warning", "backtest.json"), JSON.stringify(report, null, 2));
    writeFileSync(path.join(process.cwd(), "docs", "EARLY_WARNING_BACKTEST.md"), backtestMarkdown(report));
    console.log(JSON.stringify(report.summary, null, 2));
    for (const p of report.periods) {
      console.log(`${p.id}: decline ${pct(p.largestDecline.pct)} low ${p.largestDecline.lowAt}; watch ${p.firstWatch?.at ?? "none"}; warning ${p.firstWarning?.at ?? "none"}; alerts ${p.alerts.crashRiskWatch}/${p.alerts.crashWarning}/${p.alerts.recoveryWatch}; 24h ${JSON.stringify(p.crashOutcomes24h)}`);
    }
    return;
  }
  console.error("Usage: tsx server/early-warning-cli.ts check|backtest");
  process.exitCode = 2;
}

if (process.argv[1] && /early-warning-cli\.ts$/.test(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
