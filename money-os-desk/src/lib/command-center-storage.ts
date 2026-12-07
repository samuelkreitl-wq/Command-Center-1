import type { CommandRecord } from "../../../server/command-center";

const HISTORY_KEY = "moneyos.s3.command-history.v1";
const HISTORY_LIMIT = 100;

function storage(): Storage {
  if (typeof localStorage === "undefined") {
    throw new Error("Browser storage is unavailable. Command history was not saved.");
  }
  return localStorage;
}

function isCommandRecord(value: unknown): value is CommandRecord {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<CommandRecord>;
  return typeof item.id === "string"
    && typeof item.createdAt === "string"
    && typeof item.updatedAt === "string"
    && typeof item.request === "string"
    && typeof item.interpretation === "string"
    && typeof item.proposedAction === "string"
    && ["internal", "external", "financial", "unsupported"].includes(item.category ?? "")
    && item.confirmationRequired === true
    && ["proposed", "confirmed", "declined", "blocked", "expired"].includes(item.status ?? "");
}

function write(rows: CommandRecord[]): void {
  try {
    storage().setItem(HISTORY_KEY, JSON.stringify(rows.slice(0, HISTORY_LIMIT)));
  } catch (cause) {
    if (cause instanceof Error && cause.message.startsWith("Browser storage is unavailable")) throw cause;
    throw new Error("Command history could not be saved in this browser. The command was not confirmed.");
  }
}

export function readCommandHistory(): CommandRecord[] {
  let raw: string | null;
  try {
    raw = storage().getItem(HISTORY_KEY);
  } catch {
    throw new Error("Command history could not be read from this browser.");
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Command history is unreadable in this browser. It was not cleared.");
  }
  if (!Array.isArray(parsed) || !parsed.every(isCommandRecord)) {
    throw new Error("Command history has an unsupported format. It was not cleared.");
  }
  return parsed
    .slice(0, HISTORY_LIMIT)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function saveCommandRecord(record: CommandRecord): CommandRecord[] {
  const rows = readCommandHistory().filter((item) => item.id !== record.id);
  rows.unshift(record);
  write(rows);
  return rows.slice(0, HISTORY_LIMIT);
}

export function expirePendingCommandHistory(now = new Date()): CommandRecord[] {
  const rows = readCommandHistory();
  const cutoff = now.getTime() - 10 * 60 * 1_000;
  let changed = false;
  const updated = rows.map((record) => {
    if (record.status !== "proposed") return record;
    changed = true;
    return {
      ...record,
      updatedAt: now.toISOString(),
      status: "expired" as const,
      resolutionNote: new Date(record.createdAt).getTime() < cutoff
        ? "The preview expired after ten minutes. Create a fresh preview to continue."
        : "This preview was closed before review. Create a fresh preview to continue.",
    };
  });
  if (changed) write(updated);
  return updated;
}
