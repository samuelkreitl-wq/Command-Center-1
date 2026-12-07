import { setTimeout as delay } from "node:timers/promises";
import { signedKalshi } from "./kalshi-private.js";

type BucketTransfer = {
  approved: boolean;
  clientTransferId: string;
  source: number;
  destination: number;
  centicents: number;
};

type TransferResult = { transferId: string; status: "pending" | "complete" };

export async function transferBucketCash(
  request: BucketTransfer,
  env: Record<string, string | undefined> = process.env,
): Promise<TransferResult> {
  const { approved, clientTransferId, source, destination, centicents } = request;
  if (approved !== true || env.KALSHI_ALLOW_BUCKET_TRANSFER !== "true") throw new Error("Kalshi cash transfer requires explicit approval");
  if (![0, 1, 2, 3].includes(source) || ![0, 1, 2, 3].includes(destination) || source === destination) {
    throw new Error("Choose two distinct Kalshi buckets");
  }
  if (!Number.isSafeInteger(centicents) || centicents <= 0) throw new Error("Transfer amount must be a positive whole number of centicents");
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(clientTransferId)) {
    throw new Error("A v4 UUID is required for client_transfer_id");
  }
  const accepted = await signedKalshi(env, "POST", "/portfolio/intra_exchange_instance_transfer", {
    source: "event_contract",
    destination: "event_contract",
    source_exchange_shard: source,
    destination_exchange_shard: destination,
    amount: centicents,
    client_transfer_id: clientTransferId,
  });
  if (accepted.status === 409) throw new Error("Kalshi already accepted this client UUID. Check transfer history before proceeding.");
  if (accepted.status < 200 || accepted.status >= 300) throw new Error(`Kalshi transfer HTTP ${accepted.status}`);
  const id = (accepted.body as { transfer_id?: unknown } | null)?.transfer_id;
  if (typeof id !== "string" || !id) throw new Error("Kalshi accepted the request without returning a transfer ID. Check transfer history.");

  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt) await delay(1500);
    let response: Awaited<ReturnType<typeof signedKalshi>>;
    try {
      response = await signedKalshi(env, "GET", `/portfolio/intra_exchange_instance_transfers/${encodeURIComponent(id)}`);
    } catch {
      continue;
    }
    const transfer = (response.body as { transfer?: { status?: string } } | null)?.transfer;
    if (response.status === 200 && transfer?.status === "complete") return { transferId: id, status: "complete" };
  }
  return { transferId: id, status: "pending" };
}
