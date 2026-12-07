import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { CoreLock, PaperTrade } from "./types";
import { createJournalBackup, restoreJournalBackup } from "./journal-backup";
import { LOCK_KEY, TRADE_KEY } from "./journal";

const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  },
});

beforeEach(() => store.clear());

const lock = (overrides: Partial<CoreLock> = {}): CoreLock => ({
  windowId: "TEST::2026-11-21T12:15:00.000Z",
  ticker: "TEST",
  market: "15m",
  lockedCall: "UP",
  confidence: 62,
  lockedAt: 1_800_000_000_000,
  startPx: 80_100,
  strike: 80_000,
  closeTime: "2026-11-21T12:15:00.000Z",
  action: "LEAN_YES",
  factors: ["Above official strike"],
  ...overrides,
});

const trade = (overrides: Partial<PaperTrade> = {}): PaperTrade => ({
  id: "trade-1",
  windowId: "TEST::2026-11-21T12:15:00.000Z",
  ticker: "TEST",
  market: "15m",
  mode: "paper",
  side: "YES",
  size: 2,
  entry: 0.45,
  strike: 80_000,
  openedAt: 1_800_000_000_000,
  ...overrides,
});

test("restore adds new lock and paper rows without replacing existing records", () => {
  const existing = lock();
  store.set(LOCK_KEY, JSON.stringify([existing]));
  const backup = createJournalBackup([
    lock({ ticker: "EXTRA", windowId: "EXTRA::2026-11-21T12:15:00.000Z" }),
  ], [trade()]);

  const summary = restoreJournalBackup(JSON.stringify(backup));

  assert.deepEqual(summary, {
    addedLocks: 1,
    addedTrades: 1,
    duplicateRecords: 0,
    conflictingRecords: 0,
  });
  assert.deepEqual(JSON.parse(store.get(LOCK_KEY)!), [
    existing,
    backup.locks[0],
  ]);
  assert.deepEqual(JSON.parse(store.get(TRADE_KEY)!), backup.trades);
});

test("repeated restore is idempotent and reports exact duplicates", () => {
  const backup = JSON.stringify(createJournalBackup([lock()], [trade()]));
  restoreJournalBackup(backup);

  assert.deepEqual(restoreJournalBackup(backup), {
    addedLocks: 0,
    addedTrades: 0,
    duplicateRecords: 2,
    conflictingRecords: 0,
  });
  assert.equal(JSON.parse(store.get(LOCK_KEY)!).length, 1);
  assert.equal(JSON.parse(store.get(TRADE_KEY)!).length, 1);
});

test("conflicting IDs are skipped and original records remain unchanged", () => {
  const original = lock({ lockedCall: "DOWN" });
  store.set(LOCK_KEY, JSON.stringify([original]));
  const incoming = lock({ lockedCall: "UP" });

  const summary = restoreJournalBackup(JSON.stringify(createJournalBackup([incoming], [])));

  assert.equal(summary.conflictingRecords, 1);
  assert.deepEqual(JSON.parse(store.get(LOCK_KEY)!), [original]);
});

test("unsupported or malformed backups do not write records", () => {
  store.set(LOCK_KEY, JSON.stringify([lock()]));
  const original = store.get(LOCK_KEY);
  assert.throws(() => restoreJournalBackup("{"), /valid JSON/);
  assert.throws(() => restoreJournalBackup(JSON.stringify({ format: "other", version: 1 })), /supported/);
  assert.equal(store.get(LOCK_KEY), original);
  assert.equal(store.has(TRADE_KEY), false);
});

test("corrupt existing storage blocks restore instead of hiding or overwriting it", () => {
  store.set(LOCK_KEY, "broken");
  assert.throws(() => restoreJournalBackup(JSON.stringify(createJournalBackup([lock()], []))), /could not be read/);
  assert.equal(store.get(LOCK_KEY), "broken");
});
