import type { CoreLock, Direction, PaperTrade } from "./types";
import { LOCK_KEY, TRADE_KEY } from "./journal";

export const JOURNAL_BACKUP_FORMAT = "moneyos-btc-journal";
export const JOURNAL_BACKUP_VERSION = 1;

export type JournalBackup = {
  format: typeof JOURNAL_BACKUP_FORMAT;
  version: typeof JOURNAL_BACKUP_VERSION;
  exportedAt: string;
  locks: CoreLock[];
  trades: PaperTrade[];
};

export type RestoreSummary = {
  addedLocks: number;
  addedTrades: number;
  duplicateRecords: number;
  conflictingRecords: number;
};

const DIRECTIONS = new Set(["UP", "DOWN", "AT STRIKE"]);
const ACTIONS = new Set(["NO_TRADE", "WATCH", "LEAN_YES", "LEAN_NO"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validTimestamp(value: unknown): value is number {
  return finite(value) && value > 0;
}

function validDirection(value: unknown): value is Direction {
  return typeof value === "string" && DIRECTIONS.has(value);
}

function validLock(value: unknown): value is CoreLock {
  if (!isObject(value)) return false;
  const close = typeof value.closeTime === "string" ? Date.parse(value.closeTime) : NaN;
  return typeof value.windowId === "string" &&
    value.windowId.length > 0 &&
    typeof value.ticker === "string" &&
    value.ticker.length > 0 &&
    (value.market === "15m" || value.market === "5m") &&
    (value.lockedCall === null || validDirection(value.lockedCall)) &&
    finite(value.confidence) &&
    value.confidence >= 0 &&
    value.confidence <= 100 &&
    validTimestamp(value.lockedAt) &&
    finite(value.startPx) &&
    (value.strike === null || finite(value.strike)) &&
    Number.isFinite(close) &&
    typeof value.action === "string" &&
    ACTIONS.has(value.action) &&
    Array.isArray(value.factors) &&
    value.factors.every((factor) => typeof factor === "string") &&
    (value.openTime === undefined || (typeof value.openTime === "string" && Number.isFinite(Date.parse(value.openTime)))) &&
    (value.awaitingStrike === undefined || typeof value.awaitingStrike === "boolean") &&
    (value.missed === undefined || typeof value.missed === "boolean") &&
    (value.revisedCall === undefined || validDirection(value.revisedCall)) &&
    (value.settledAt === undefined || validTimestamp(value.settledAt)) &&
    (value.outcome === undefined || validDirection(value.outcome)) &&
    (value.endPx === undefined || finite(value.endPx)) &&
    (value.hit === undefined || typeof value.hit === "boolean");
}

function validTrade(value: unknown): value is PaperTrade {
  if (!isObject(value)) return false;
  return typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.windowId === "string" &&
    value.windowId.length > 0 &&
    typeof value.ticker === "string" &&
    value.ticker.length > 0 &&
    (value.market === "15m" || value.market === "5m") &&
    value.mode === "paper" &&
    (value.side === "YES" || value.side === "NO") &&
    Number.isSafeInteger(value.size) &&
    Number(value.size) > 0 &&
    finite(value.entry) &&
    value.entry > 0 &&
    value.entry < 1 &&
    finite(value.strike) &&
    validTimestamp(value.openedAt) &&
    (value.settledAt === undefined || validTimestamp(value.settledAt)) &&
    (value.outcome === undefined || validDirection(value.outcome)) &&
    (value.endPx === undefined || finite(value.endPx)) &&
    (value.pnl === undefined || finite(value.pnl)) &&
    (value.note === undefined || typeof value.note === "string");
}

export function createJournalBackup(
  locks: CoreLock[],
  trades: PaperTrade[],
  now = new Date(),
): JournalBackup {
  return {
    format: JOURNAL_BACKUP_FORMAT,
    version: JOURNAL_BACKUP_VERSION,
    exportedAt: now.toISOString(),
    locks,
    trades,
  };
}

export function downloadJournalBackup(now = new Date()): void {
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof Blob === "undefined") {
    throw new Error("File downloads are unavailable in this environment.");
  }
  if (typeof localStorage === "undefined") {
    throw new Error("Browser storage is unavailable. No backup file was created.");
  }
  const backup = createJournalBackup(
    readStoredRows<CoreLock>(LOCK_KEY),
    readStoredRows<PaperTrade>(TRADE_KEY),
    now,
  );
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `money-bot-journal-${now.toISOString().replace(/[:.]/g, "-")}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseBackup(text: string): JournalBackup {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON. No records were changed.");
  }
  if (!isObject(input) ||
      input.format !== JOURNAL_BACKUP_FORMAT ||
      input.version !== JOURNAL_BACKUP_VERSION ||
      typeof input.exportedAt !== "string" ||
      !Number.isFinite(Date.parse(input.exportedAt)) ||
      !Array.isArray(input.locks) ||
      !Array.isArray(input.trades) ||
      !input.locks.every(validLock) ||
      !input.trades.every(validTrade)) {
    throw new Error("This is not a supported Money Bot journal backup. No records were changed.");
  }
  return input as unknown as JournalBackup;
}

function readStoredRows<T>(key: string): T[] {
  const raw = localStorage.getItem(key);
  if (raw == null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Existing browser records could not be read. Nothing was changed.");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("Existing browser records have an unsupported format. Nothing was changed.");
  }
  return parsed as T[];
}

function sameRecord(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function writeMergedRecords(
  locks: CoreLock[],
  trades: PaperTrade[],
  writeLocks: boolean,
  writeTrades: boolean,
): void {
  const previousLocks = localStorage.getItem(LOCK_KEY);
  const previousTrades = localStorage.getItem(TRADE_KEY);
  let locksWritten = false;
  let tradesWritten = false;
  try {
    if (writeLocks) {
      localStorage.setItem(LOCK_KEY, JSON.stringify(locks));
      locksWritten = true;
    }
    if (writeTrades) {
      localStorage.setItem(TRADE_KEY, JSON.stringify(trades));
      tradesWritten = true;
    }
  } catch {
    let rolledBack = true;
    try {
      if (locksWritten) {
        if (previousLocks == null) localStorage.removeItem(LOCK_KEY);
        else localStorage.setItem(LOCK_KEY, previousLocks);
      }
      if (tradesWritten) {
        if (previousTrades == null) localStorage.removeItem(TRADE_KEY);
        else localStorage.setItem(TRADE_KEY, previousTrades);
      }
    } catch {
      rolledBack = false;
    }
    if (rolledBack) {
      throw new Error("The browser could not save the restored records. Existing records were kept unchanged.");
    }
    throw new Error("The browser could not save the restored records, and automatic rollback failed. Export any records still visible before trying again.");
  }
}

/** Adds new rows only. Existing entries are never replaced or deleted. */
export function restoreJournalBackup(text: string): RestoreSummary {
  if (typeof localStorage === "undefined") {
    throw new Error("Browser storage is unavailable. No records were restored.");
  }
  const backup = parseBackup(text);
  const currentLocks = readStoredRows<CoreLock>(LOCK_KEY);
  const currentTrades = readStoredRows<PaperTrade>(TRADE_KEY);
  const lockById = new Map(currentLocks.map((row) => [row.windowId, row]));
  const tradeById = new Map(currentTrades.map((row) => [row.id, row]));
  const summary: RestoreSummary = {
    addedLocks: 0,
    addedTrades: 0,
    duplicateRecords: 0,
    conflictingRecords: 0,
  };

  for (const row of backup.locks) {
    const existing = lockById.get(row.windowId);
    if (existing) {
      if (sameRecord(existing, row)) summary.duplicateRecords += 1;
      else summary.conflictingRecords += 1;
      continue;
    }
    lockById.set(row.windowId, row);
    summary.addedLocks += 1;
  }
  for (const row of backup.trades) {
    const existing = tradeById.get(row.id);
    if (existing) {
      if (sameRecord(existing, row)) summary.duplicateRecords += 1;
      else summary.conflictingRecords += 1;
      continue;
    }
    tradeById.set(row.id, row);
    summary.addedTrades += 1;
  }

  const nextLocks = [...currentLocks, ...[...lockById.values()].filter((row) => !currentLocks.some((current) => current.windowId === row.windowId))];
  const nextTrades = [...currentTrades, ...[...tradeById.values()].filter((row) => !currentTrades.some((current) => current.id === row.id))];
  writeMergedRecords(nextLocks, nextTrades, summary.addedLocks > 0, summary.addedTrades > 0);
  return summary;
}
