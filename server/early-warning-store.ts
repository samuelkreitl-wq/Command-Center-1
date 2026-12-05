/**
 * Early-warning persistence. Snapshots, run log, alerts, outcomes and headlines are APPEND-ONLY
 * JSONL files under <deskRoot>/early-warning/. Only `memory.json` (derived state, rebuildable)
 * and `backtest.json` (latest backtest report) are overwritten.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deskRoot } from "./store.js";
import { EMPTY_MEMORY, type Assessment, type Headline, type MonitorMemory } from "./early-warning-signals.js";
import type { SourceRecord } from "./early-warning-sources.js";

export const GAP_THRESHOLD_MINUTES = 12;

export type RunRecord = {
  at: string;
  ok: boolean;
  durationMs: number;
  trigger: "boot" | "schedule" | "manual";
  error?: string;
  state?: string;
  crashScore?: number | null;
};

export type Snapshot = { schema: "ew-snapshot/1"; assessment: Assessment; sources: SourceRecord[]; depthUsd1pct: number | null };

export type AlertEvent = {
  id: string;
  at: string;
  kind: "crash-risk-watch" | "crash-warning" | "recovery-watch";
  fromState: string;
  price: number;
  crashScore: number | null;
  recoveryScore: number | null;
  triggers: string[];
  crashLow: number | null;
};

export type OutcomeRecord = {
  alertId: string;
  horizonHours: number;
  evaluatedAt: string;
  label: "confirmed" | "partial" | "false alarm" | "held" | "failed" | "inconclusive" | "insufficient data";
  minLow: number | null;
  maxHigh: number | null;
  maxDrawdownPct: number | null;
  maxGainPct: number | null;
  coverageHours: number;
  rule: string;
};

export function ewRoot(env: Record<string, string | undefined> = process.env): string {
  const root = path.join(deskRoot(env), "early-warning");
  mkdirSync(path.join(root, "snapshots"), { recursive: true });
  return root;
}

function append(file: string, value: unknown) {
  appendFileSync(file, `${JSON.stringify(value)}\n`, { mode: 0o600 });
}

function readJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  const out: T[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as T);
    } catch {
      // A torn final line (crash mid-write) is skipped, never rewritten.
    }
  }
  return out;
}

export function appendSnapshot(root: string, snapshot: Snapshot) {
  append(path.join(root, "snapshots", `${snapshot.assessment.at.slice(0, 10)}.jsonl`), snapshot);
}

export function appendRun(root: string, run: RunRecord) {
  append(path.join(root, "runs.jsonl"), run);
}

export function appendAlert(root: string, alert: AlertEvent) {
  append(path.join(root, "alerts.jsonl"), alert);
}

export function appendOutcome(root: string, outcome: OutcomeRecord) {
  append(path.join(root, "outcomes.jsonl"), outcome);
}

export function readRuns(root: string): RunRecord[] {
  return readJsonl<RunRecord>(path.join(root, "runs.jsonl"));
}

export function readAlerts(root: string): AlertEvent[] {
  return readJsonl<AlertEvent>(path.join(root, "alerts.jsonl"));
}

export function readOutcomes(root: string): OutcomeRecord[] {
  return readJsonl<OutcomeRecord>(path.join(root, "outcomes.jsonl"));
}

/** Snapshots from the last `days` daily files, oldest first. */
export function readSnapshots(root: string, days = 2): Snapshot[] {
  const dir = path.join(root, "snapshots");
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name)).sort().slice(-days);
  return files.flatMap((name) => readJsonl<Snapshot>(path.join(dir, name)));
}

export function latestSnapshot(root: string): Snapshot | null {
  const snapshots = readSnapshots(root, 2);
  return snapshots.length ? snapshots[snapshots.length - 1] : null;
}

/** Headline log: append only new ids. Returns all headlines seen within `keepHours`. */
export function recordHeadlines(root: string, incoming: Headline[], now: number, keepHours = 48): Headline[] {
  const file = path.join(root, "headlines.jsonl");
  const existing = readJsonl<Headline>(file);
  const known = new Set(existing.map((item) => item.id));
  const fresh: Headline[] = [];
  for (const item of incoming) {
    if (known.has(item.id)) continue;
    known.add(item.id);
    fresh.push(item);
    append(file, item);
  }
  const all = [...existing, ...fresh];
  return all.filter((item) => now - Date.parse(item.publishedAt ?? item.firstSeenAt) <= keepHours * 3_600_000);
}

export function readMemory(root: string): MonitorMemory {
  const file = path.join(root, "memory.json");
  if (!existsSync(file)) return { ...EMPTY_MEMORY };
  try {
    return { ...EMPTY_MEMORY, ...(JSON.parse(readFileSync(file, "utf8")) as Partial<MonitorMemory>) };
  } catch {
    return { ...EMPTY_MEMORY };
  }
}

export function writeMemory(root: string, memory: MonitorMemory) {
  const file = path.join(root, "memory.json");
  writeFileSync(`${file}.tmp`, JSON.stringify(memory, null, 2));
  renameSync(`${file}.tmp`, file);
}

export function readBacktest(root: string): unknown | null {
  const file = path.join(root, "backtest.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export function writeBacktest(root: string, report: unknown) {
  const file = path.join(root, "backtest.json");
  writeFileSync(`${file}.tmp`, JSON.stringify(report, null, 2));
  renameSync(`${file}.tmp`, file);
}

export type Gap = { from: string; to: string | null; minutes: number; open: boolean };

/** Gaps between check attempts longer than the threshold. The trailing gap is open if no check ran recently. */
export function computeGaps(runs: RunRecord[], now: number, sinceMs = 14 * 24 * 3_600_000): Gap[] {
  const times = runs.map((run) => Date.parse(run.at)).filter((t) => Number.isFinite(t) && t >= now - sinceMs).sort((a, b) => a - b);
  const gaps: Gap[] = [];
  for (let i = 1; i < times.length; i++) {
    const minutes = (times[i] - times[i - 1]) / 60_000;
    if (minutes > GAP_THRESHOLD_MINUTES) gaps.push({ from: new Date(times[i - 1]).toISOString(), to: new Date(times[i]).toISOString(), minutes: Math.round(minutes), open: false });
  }
  if (times.length) {
    const minutes = (now - times[times.length - 1]) / 60_000;
    if (minutes > GAP_THRESHOLD_MINUTES) gaps.push({ from: new Date(times[times.length - 1]).toISOString(), to: null, minutes: Math.round(minutes), open: true });
  }
  return gaps.reverse();
}
