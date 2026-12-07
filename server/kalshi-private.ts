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

/** Scope balance requests to the primary account and the exact market bucket. */
export async function readShardCash(env: Record<string, string | undefined>): Promise<ShardCash[]> {
  return Promise.all(Object.keys(BUCKET_LABELS).map(async (key) => {
    const index = Number(key);
    const balance: ShardCash = { index, dollars: null, label: shardLabel(index) };
    try {
      const { status, body } = await signedKalshi(env, "GET", `/portfolio/balance?exchange_index=${index}&subaccount=0`);
      if (status < 200 || status >= 300) return balance;
      const payload = (body ?? {}) as { balance?: number; balance_dollars?: string };
      const dollars = typeof payload.balance_dollars === "string" && payload.balance_dollars.trim()
        ? Number(payload.balance_dollars)
        : typeof payload.balance === "number" ? payload.balance / 100 : NaN;
      return { ...balance, dollars: Number.isFinite(dollars) && dollars >= 0 ? dollars : null };
    } catch {
      return balance;
    }
  }));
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
