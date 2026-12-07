import { keysConfigured, signedKalshi } from "./kalshi-private.js";

/** Live Kalshi create path. Amount is an integer count of centicents ($1 = 10_000). */
export const TRANSFER_PATH = "/portfolio/intra_exchange_instance_transfer";

const BUCKETS = new Set([0, 1, 2, 3]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SignedCall = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<{ status: number; body: unknown }>;

export type TransferStatusName = "pending" | "complete" | "failed" | "unknown";

export type TransferResult =
  | {
      ok: true;
      sent: true;
      transferId: string;
      clientTransferId: string;
      status: TransferStatusName;
      amountCenticents: number;
      sourceShard: number;
      destinationShard: number;
      polls: number;
    }
  | { ok: false; sent: false | "unknown"; code: string; error: string };

/** Floor of dollars × 10_000. A fractional centicent is dropped, never rounded up. */
export function dollarsToCenticents(dollars: number): number {
  if (!(dollars > 0) || !Number.isFinite(dollars)) return 0;
  return Math.floor(dollars * 10000);
}

/**
 * Body for a move between event-contract shards.
 * `source` and `destination` are the exchange instance. The bucket indexes are
 * source_exchange_shard and destination_exchange_shard (Kalshi's exchange_index).
 */
export function buildTransferBody(input: {
  amountCenticents: number;
  sourceShard: number;
  destinationShard: number;
  clientTransferId: string;
}): Record<string, unknown> {
  return {
    source: "event_contract",
    destination: "event_contract",
    source_exchange_shard: input.sourceShard,
    destination_exchange_shard: input.destinationShard,
    amount: input.amountCenticents,
    client_transfer_id: input.clientTransferId,
  };
}

function refused(code: string, error: string): TransferResult {
  return { ok: false, sent: false, code, error };
}

function messageOf(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const record = body as { message?: unknown; error?: unknown; code?: unknown };
  const text = [record.code, record.message || record.error].filter((part) => typeof part === "string" && part).join(": ");
  return text || fallback;
}

/**
 * Asks Kalshi to move cash between buckets, then reads
 * GET /portfolio/intra_exchange_instance_transfers/{transfer_id} until the status
 * is complete, failed, or the poll limit is hit.
 *
 * Nothing is sent unless approved is true and KALSHI_TRANSFER_APPROVED is exactly "yes".
 * Missing keys return an error and do not invent a transfer id or a status.
 */
export async function requestIntraExchangeTransfer(input: {
  env: Record<string, string | undefined>;
  approved: boolean;
  amountCenticents: number;
  sourceShard: number;
  destinationShard: number;
  clientTransferId: string;
  send?: SignedCall;
  maxPolls?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<TransferResult> {
  if (input.approved !== true || input.env.KALSHI_TRANSFER_APPROVED !== "yes") {
    return refused(
      "not_approved",
      "Transfer refused. KALSHI_TRANSFER_APPROVED must be yes and approved must be true. Nothing was sent.",
    );
  }
  const amount = input.amountCenticents;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return refused("bad_amount", "Amount must be a positive whole number of centicents. Nothing was sent.");
  }
  if (!BUCKETS.has(input.sourceShard) || !BUCKETS.has(input.destinationShard) || input.sourceShard === input.destinationShard) {
    return refused("bad_shard", "Source and destination must be two different buckets, 0 through 3. Nothing was sent.");
  }
  const clientTransferId = input.clientTransferId;
  if (!UUID.test(clientTransferId)) {
    return refused("bad_client_transfer_id", "client_transfer_id must be a UUID. Nothing was sent.");
  }
  const send = input.send;
  if (!send && !keysConfigured(input.env)) {
    return refused("kalshi_unset", "KALSHI_API_KEY_ID or KALSHI_PRIVATE_KEY_PEM is not set. Nothing was sent.");
  }
  const call: SignedCall = send ?? ((method, path, body) => signedKalshi(input.env, method, path, body));
  const payload = buildTransferBody({
    amountCenticents: amount,
    sourceShard: input.sourceShard,
    destinationShard: input.destinationShard,
    clientTransferId,
  });
  let created: { status: number; body: unknown };
  try {
    created = await call("POST", TRANSFER_PATH, payload);
  } catch {
    return { ok: false, sent: "unknown", code: "transport", error: "Transfer acceptance could not be confirmed. Check Kalshi transfer history before retrying with the same UUID." };
  }
  const transferId = created.body && typeof created.body === "object"
    ? String((created.body as { transfer_id?: unknown }).transfer_id ?? "")
    : "";
  if (created.status === 409 || created.status >= 500 || (created.status >= 200 && created.status < 300 && !transferId)) {
    return { ok: false, sent: "unknown", code: "transfer_unconfirmed", error: "Check Kalshi transfer history before retrying with the same UUID." };
  }
  if (created.status < 200 || created.status >= 300) {
    return refused("exchange_rejected", `${messageOf(created.body, `Kalshi HTTP ${created.status}`)} Nothing else was sent.`);
  }
  const maxPolls = input.maxPolls ?? 5;
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let status: TransferStatusName = "unknown";
  let polls = 0;
  while (polls < maxPolls) {
    polls += 1;
    let read: { status: number; body: unknown };
    try {
      read = await call("GET", `/portfolio/intra_exchange_instance_transfers/${encodeURIComponent(transferId)}`);
    } catch {
      return {
        ok: true,
        sent: true,
        transferId,
        clientTransferId,
        status,
        amountCenticents: amount,
        sourceShard: input.sourceShard,
        destinationShard: input.destinationShard,
        polls,
      };
    }
    const transfer = read.body && typeof read.body === "object" ? (read.body as { transfer?: { status?: unknown } }).transfer : undefined;
    const name = typeof transfer?.status === "string" ? transfer.status : "";
    if (name === "complete" || name === "failed" || name === "pending") status = name;
    if (status === "complete" || status === "failed" || read.status >= 400) break;
    if (polls < maxPolls) await sleep(500);
  }
  return {
    ok: true,
    sent: true,
    transferId,
    clientTransferId,
    status,
    amountCenticents: amount,
    sourceShard: input.sourceShard,
    destinationShard: input.destinationShard,
    polls,
  };
}
