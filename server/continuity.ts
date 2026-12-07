/**
 * Shared durable memory and logging (continuity kernel), migrated from AlfonzoCore
 * `S3.md` "Failure rule" and the memory-first cycle in `src/lib/s3.ts`:
 *
 *   RECEIVE → LOG → RETRIEVE MEMORY → UNDERSTAND → ACT → LOG RESULT
 *
 * Storage is the existing Command Center event log (`command-center/events.jsonl`
 * in the Money Desk file store). No new database. DocBot events store metadata
 * only (domain, intent, category, status, ACE outcome) — never the request text,
 * because DocBot history has always stayed in the browser.
 *
 * Failure rule:
 * - Logging fails → do not continue silently; the state is visible and ACE waits.
 * - Memory retrieval fails → context is "degraded"; nothing pretends to remember.
 * - Both fail → degraded operating state.
 *
 * These rules sit under the existing Constitution and the truth/accountability
 * directive. They add checks; they never grant permission.
 */
import { accessSync, constants, existsSync, statSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { appendCommandCenterEvent, readCommandCenterEvents } from "./store.js";

export const S3_INVARIANTS = [
  "Memory and logging are infrastructure, not optional features.",
  "Log before and after every action.",
  "If logging fails, surface it and do not continue silently.",
  "If memory retrieval fails, say context is degraded; never pretend to remember.",
  "A retrieval request is not a new subject.",
  "Provenance is permanent.",
] as const;

const EVENT_LOG_LIMIT_BYTES = 5 * 1024 * 1024;

export type ContinuityState = {
  logging: "ok" | "failed";
  memory: "ok" | "degraded";
  state: "normal" | "degraded";
  detail: string[];
};

export function checkContinuity(root: string): ContinuityState {
  const detail: string[] = [];
  let logging: ContinuityState["logging"] = "ok";
  let memory: ContinuityState["memory"] = "ok";
  const dir = path.join(root, "command-center");
  const file = path.join(dir, "events.jsonl");
  try {
    // Check without writing: the nearest existing directory must be writable.
    let probe = dir;
    while (!existsSync(probe) && path.dirname(probe) !== probe) probe = path.dirname(probe);
    if (!statSync(probe).isDirectory()) throw new Error(`${path.basename(probe)} is not a folder`);
    accessSync(probe, constants.W_OK);
    if (existsSync(file)) {
      accessSync(file, constants.W_OK);
      if (statSync(file).size >= EVENT_LOG_LIMIT_BYTES - 20_000) {
        logging = "failed";
        detail.push("The activity log is at its storage limit; new events cannot be written.");
      }
    }
  } catch (error) {
    logging = "failed";
    detail.push(`The activity log is not writable (${error instanceof Error ? error.message : "unknown error"}).`);
  }
  try {
    readCommandCenterEvents(root, 1);
  } catch (error) {
    memory = "degraded";
    detail.push(`Shared memory could not be read (${error instanceof Error ? error.message : "unknown error"}).`);
  }
  if (!detail.length) detail.push("Activity log is writable and shared memory is readable.");
  return { logging, memory, state: logging === "ok" && memory === "ok" ? "normal" : "degraded", detail };
}

export function logCycleEvent(root: string, event: Record<string, unknown>): boolean {
  try {
    appendCommandCenterEvent(root, { id: randomUUID(), ...event });
    return true;
  } catch {
    return false;
  }
}

export type DomainRecall = {
  status: "ok" | "degraded";
  priorCount: number;
  recent: Array<{ at: string; intent: string; category: string; status: string; aceOutcome: string | null }>;
};

/** Retrieve prior DocBot outcomes in the same domain from the shared event log. */
export function recallDomain(root: string, domain: string, limit = 5): DomainRecall {
  try {
    // One entry per request: its latest recorded result (decision beats preview).
    const latest = new Map<string, Record<string, unknown>>();
    for (const event of readCommandCenterEvents(root, 2_000)) {
      if (event.eventType !== "docbot" || event.phase !== "result" || event.domain !== domain) continue;
      const key = String(event.commandId ?? event.id);
      latest.delete(key);
      latest.set(key, event);
    }
    const prior = [...latest.values()];
    return {
      status: "ok",
      priorCount: prior.length,
      recent: prior.slice(-limit).reverse().map((event) => ({
        at: String(event.recordedAt ?? ""),
        intent: String(event.intent ?? ""),
        category: String(event.category ?? ""),
        status: String(event.status ?? ""),
        aceOutcome: typeof event.aceOutcome === "string" ? event.aceOutcome : null,
      })),
    };
  } catch {
    return { status: "degraded", priorCount: 0, recent: [] };
  }
}
