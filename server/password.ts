import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deskRoot } from "./store.js";

const LOCK_MS = 15 * 60 * 1000;
const LOCK_AFTER = 5;

type LockFile = { failures: number; lockedUntil: number | null };

/** Constant-time check. Missing and wrong both fail. The password is never logged. */
export function approvalPasswordOk(provided: unknown, expected: string | undefined): boolean {
  if (typeof provided !== "string" || provided.length === 0) return false;
  if (!expected) return false;
  const left = createHash("sha256").update(provided, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}

function lockPath(env: Record<string, string | undefined>): string {
  return path.join(deskRoot(env), "orders", "password-lock.json");
}

function readLock(env: Record<string, string | undefined>): LockFile {
  const file = lockPath(env);
  if (!existsSync(file)) return { failures: 0, lockedUntil: null };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<LockFile>;
    return {
      failures: typeof parsed.failures === "number" ? parsed.failures : 0,
      lockedUntil: typeof parsed.lockedUntil === "number" ? parsed.lockedUntil : null,
    };
  } catch {
    return { failures: 0, lockedUntil: null };
  }
}

function writeLock(env: Record<string, string | undefined>, state: LockFile): void {
  const file = lockPath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state));
}

/**
 * Five wrong passwords lock approval for 15 minutes. The password is not stored or returned.
 * The fifth failure is password_locked.
 */
export function reviewPassword(
  provided: unknown,
  expected: string | undefined,
  env: Record<string, string | undefined>,
  now = Date.now(),
): "ok" | "rejected" | "locked" {
  const state = readLock(env);
  if (state.lockedUntil != null && now < state.lockedUntil) return "locked";
  if (state.lockedUntil != null && now >= state.lockedUntil) {
    state.failures = 0;
    state.lockedUntil = null;
  }
  if (approvalPasswordOk(provided, expected)) {
    writeLock(env, { failures: 0, lockedUntil: null });
    return "ok";
  }
  state.failures += 1;
  if (state.failures >= LOCK_AFTER) {
    writeLock(env, { failures: 0, lockedUntil: now + LOCK_MS });
    return "locked";
  }
  writeLock(env, state);
  return "rejected";
}

export function passwordConfigured(expected: string | undefined): boolean {
  return typeof expected === "string" && expected.length > 0;
}
