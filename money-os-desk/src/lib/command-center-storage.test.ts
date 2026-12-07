import assert from "node:assert/strict";
import { test } from "node:test";
import type { CommandRecord } from "../../../server/command-center";
import { expirePendingCommandHistory, readCommandHistory, saveCommandRecord } from "./command-center-storage";

function withLocalStorage(run: (rows: Map<string, string>) => void): void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const rows = new Map<string, string>();
  const fake: Storage = {
    get length() { return rows.size; },
    clear: () => rows.clear(),
    getItem: (key) => rows.get(key) ?? null,
    key: (index) => [...rows.keys()][index] ?? null,
    removeItem: (key) => { rows.delete(key); },
    setItem: (key, value) => { rows.set(key, String(value)); },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: fake });
  try {
    run(rows);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}

function record(id: string, createdAt = new Date().toISOString(), status: CommandRecord["status"] = "proposed"): CommandRecord {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    request: "Open the existing Money Desk.",
    interpretation: "This is a request to open the existing Money Desk.",
    proposedAction: "Navigate to the existing Money Desk after confirmation.",
    category: "internal",
    confirmationRequired: true,
    status,
    navigationTarget: "money-desk",
  };
}

test("command history persists in this browser and updates the reviewed record", () => {
  withLocalStorage(() => {
    saveCommandRecord(record("first"));
    assert.equal(readCommandHistory()[0].id, "first");
    saveCommandRecord(record("first", new Date().toISOString(), "confirmed"));
    const history = readCommandHistory();
    assert.equal(history.length, 1);
    assert.equal(history[0].status, "confirmed");
  });
});

test("unreviewed previews expire after reload while reviewed records remain", () => {
  withLocalStorage(() => {
    const now = new Date();
    saveCommandRecord(record("pending", new Date(now.getTime() - 60_000).toISOString()));
    saveCommandRecord(record("done", new Date(now.getTime() - 120_000).toISOString(), "confirmed"));
    const history = expirePendingCommandHistory(now);
    assert.equal(history.find((item) => item.id === "pending")?.status, "expired");
    assert.match(history.find((item) => item.id === "pending")?.resolutionNote ?? "", /closed before review/);
    assert.equal(history.find((item) => item.id === "done")?.status, "confirmed");
  });
});

test("unreadable command history fails explicitly and is not cleared", () => {
  withLocalStorage((rows) => {
    rows.set("moneyos.s3.command-history.v1", "{not-json");
    assert.throws(() => readCommandHistory(), /unreadable/);
    assert.equal(rows.get("moneyos.s3.command-history.v1"), "{not-json");
  });
});
