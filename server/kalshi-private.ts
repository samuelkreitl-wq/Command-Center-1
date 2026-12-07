import { kalshiAuthHeaders, kalshiBase, KALSHI_PREFIX, loadPrivateKeyPem } from "./kalshi-sign.js";

export type ShardCash = { index: number; dollars: number | null; label: string };

/** Kalshi exchange_index buckets. Orders and sizing use only the market's own index. */
export const BUCKET_LABELS: Record<number, string> = {
  0: "Default (FX, NFL, NHL, economics)",
  1: "Combos",
  2: "Crypto & Commodities",
  3: "Tennis/Baseball/Basketball",
};

export function keysConfigured(env: Record<string, string | undefined>): boolean {
  return Boolean(env.KALSHI_API_KEY_ID && loadPrivateKeyPem(env));
}

export async function signedKalshi(
  env: Record<string, string | undefined>,
  method: string,
  pathWithQuery: string,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  const base = kalshiBase(env);
  const path = pathWithQuery.startsWith("/trade-api/") ? pathWithQuery : `${KALSHI_PREFIX}${pathWithQuery}`;
  const headers = kalshiAuthHeaders(env, method, path);
  const res = await fetch(`${base.replace(/\/trade-api\/v2$/, "")}${path}`, {
    method,
    headers,
    body: body == null ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text.slice(0, 400) };
  }
  return { status: res.status, body: parsed };
}

type BalanceRow = { exchange_index?: unknown; balance?: unknown; balance_dollars?: unknown };

/** Reads balance_breakdown only. A missing breakdown is not turned into a guessed shard balance. */
export function parseBalanceBreakdown(body: unknown): { present: boolean; rows: ShardCash[] } {
  const payload = (body ?? {}) as { balance_breakdown?: unknown };
  if (!Array.isArray(payload.balance_breakdown)) return { present: false, rows: [] };
  const rows: ShardCash[] = [];
  for (const row of payload.balance_breakdown as BalanceRow[]) {
    if (!row || typeof row !== "object") continue;
    const index = Number(row.exchange_index);
    if (!Number.isInteger(index) || index < 0) continue;
    const dollarsText = typeof row.balance_dollars === "string" ? row.balance_dollars : undefined;
    const cents = typeof row.balance === "number" ? row.balance : undefined;
    rows.push({ index, dollars: dollarsOf(dollarsText, cents), label: shardLabel(index) });
  }
  return { present: true, rows };
}

export async function readShardCash(env: Record<string, string | undefined>): Promise<ShardCash[]> {
  const { status, body } = await signedKalshi(env, "GET", "/portfolio/balance");
  if (status >= 400) {
    const message = typeof body === "object" && body && "message" in body ? String((body as { message?: unknown }).message) : `HTTP ${status}`;
    throw new Error(message);
  }
  const parsed = parseBalanceBreakdown(body);
  if (!parsed.present) throw new Error("balance_breakdown was not in the balance response");
  return parsed.rows;
}

function dollarsOf(dollars: string | undefined, cents: number | undefined): number | null {
  if (dollars != null && dollars !== "" && Number.isFinite(Number(dollars))) return Number(dollars);
  if (typeof cents === "number" && Number.isFinite(cents)) return cents / 100;
  return null;
}

export function shardLabel(index: number): string {
  return BUCKET_LABELS[index] || `shard ${index}`;
}

export type OpenPosition = { ticker: string; contracts: number };

/** Signed read of open positions. This does not place an order. */
export async function readPositions(env: Record<string, string | undefined>): Promise<OpenPosition[]> {
  const { status, body } = await signedKalshi(env, "GET", "/portfolio/positions");
  if (status >= 400) {
    const message = typeof body === "object" && body && "message" in body ? String((body as { message?: unknown }).message) : `HTTP ${status}`;
    throw new Error(message);
  }
  const payload = (body ?? {}) as { market_positions?: unknown; positions?: unknown };
  const rows = Array.isArray(payload.market_positions)
    ? payload.market_positions
    : Array.isArray(payload.positions)
      ? payload.positions
      : [];
  const out: OpenPosition[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as { ticker?: unknown; position?: unknown; position_fp?: unknown };
    const ticker = typeof record.ticker === "string" ? record.ticker : "";
    const contracts = Number(record.position_fp ?? record.position ?? 0);
    if (!ticker || !Number.isFinite(contracts) || contracts === 0) continue;
    out.push({ ticker, contracts });
  }
  return out;
}
