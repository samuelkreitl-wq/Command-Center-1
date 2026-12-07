import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseBalanceBreakdown, shardLabel } from "./kalshi-private.js";
import {
  buildTransferBody,
  dollarsToCenticents,
  requestIntraExchangeTransfer,
  TRANSFER_PATH,
  type SignedCall,
} from "./kalshi-transfer.js";

const CLIENT_ID = "11111111-1111-4111-8111-111111111111";

test("balance_breakdown is the only cash source and keeps each bucket's own dollars", () => {
  const missing = parseBalanceBreakdown({ balance: 50000, balance_dollars: "500.00" });
  assert.equal(missing.present, false);
  assert.deepEqual(missing.rows, []);

  const parsed = parseBalanceBreakdown({
    balance_breakdown: [
      { exchange_index: 0, balance_dollars: "10.00" },
      { exchange_index: 2, balance: 250 },
      { balance_dollars: "99.00" },
      { exchange_index: 3, balance_dollars: "0.00" },
    ],
  });
  assert.equal(parsed.present, true);
  assert.deepEqual(parsed.rows.map((row) => [row.index, row.dollars, row.label]), [
    [0, 10, shardLabel(0)],
    [2, 2.5, "Crypto & Commodities"],
    [3, 0, "Tennis/Baseball/Basketball"],
  ]);
  assert.equal(shardLabel(1), "Combos");
  assert.equal(shardLabel(0), "Default (FX, NFL, NHL, economics)");
});

test("centicents are floored and the transfer body names the shards", () => {
  assert.equal(dollarsToCenticents(10), 100_000);
  assert.equal(dollarsToCenticents(1.00009), 10_000);
  assert.equal(dollarsToCenticents(0.00019), 1);
  assert.equal(dollarsToCenticents(0), 0);
  assert.deepEqual(buildTransferBody({
    amountCenticents: 1_000_000,
    sourceShard: 0,
    destinationShard: 2,
    clientTransferId: CLIENT_ID,
  }), {
    source: "event_contract",
    destination: "event_contract",
    source_exchange_shard: 0,
    destination_exchange_shard: 2,
    amount: 1_000_000,
    client_transfer_id: CLIENT_ID,
  });
});

test("a transfer is not sent without approval, without keys, or onto the network", async () => {
  let injected = 0;
  const send: SignedCall = async () => {
    injected += 1;
    return { status: 200, body: { transfer_id: "should-not-run" } };
  };
  const blocked = await requestIntraExchangeTransfer({
    env: { KALSHI_TRANSFER_APPROVED: "yes" },
    approved: false,
    amountCenticents: 100,
    sourceShard: 0,
    destinationShard: 2,
    clientTransferId: CLIENT_ID,
    send,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.code, "not_approved");
  assert.equal(blocked.sent, false);
  assert.equal(injected, 0);

  const original = globalThis.fetch;
  let network = 0;
  globalThis.fetch = async () => {
    network += 1;
    throw new Error("network refused");
  };
  try {
    const unset = await requestIntraExchangeTransfer({
      env: { KALSHI_TRANSFER_APPROVED: "yes" },
      approved: true,
      amountCenticents: 100,
      sourceShard: 0,
      destinationShard: 1,
      clientTransferId: CLIENT_ID,
    });
    assert.equal(unset.ok, false);
    if (!unset.ok) {
      assert.equal(unset.code, "kalshi_unset");
      assert.match(unset.error, /Nothing was sent/);
    }
    assert.equal(unset.sent, false);
    assert.equal(network, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("an approved transfer posts centicents and polls the returned transfer id", async () => {
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  const send: SignedCall = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "POST") return { status: 200, body: { transfer_id: "xfer-live-id" } };
    const status = calls.filter((call) => call.method === "GET").length === 1 ? "pending" : "complete";
    return { status: 200, body: { transfer: { transfer_id: "xfer-live-id", status, amount: "10.0000" } } };
  };
  const result = await requestIntraExchangeTransfer({
    env: { KALSHI_TRANSFER_APPROVED: "yes" },
    approved: true,
    amountCenticents: 1_000_000,
    sourceShard: 0,
    destinationShard: 2,
    clientTransferId: CLIENT_ID,
    send,
    sleep: async () => undefined,
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.sent, true);
    assert.equal(result.transferId, "xfer-live-id");
    assert.equal(result.status, "complete");
    assert.equal(result.polls, 2);
    assert.equal(result.amountCenticents, 1_000_000);
  }
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].path, TRANSFER_PATH);
  assert.equal((calls[0].body as { amount: number }).amount, 1_000_000);
  assert.equal((calls[0].body as { source_exchange_shard: number }).source_exchange_shard, 0);
  assert.equal((calls[0].body as { destination_exchange_shard: number }).destination_exchange_shard, 2);
  assert.equal(calls[1].path, "/portfolio/intra_exchange_instance_transfers/xfer-live-id");
  assert.equal(calls[2].method, "GET");
});

test("bad amount, same shard, and a non-uuid are refused before any send", async () => {
  let injected = 0;
  const send: SignedCall = async () => {
    injected += 1;
    return { status: 200, body: {} };
  };
  const env = { KALSHI_TRANSFER_APPROVED: "yes" };
  const amount = await requestIntraExchangeTransfer({
    env, approved: true, amountCenticents: 10.5, sourceShard: 0, destinationShard: 1, send,
  });
  const same = await requestIntraExchangeTransfer({
    env, approved: true, amountCenticents: 100, sourceShard: 2, destinationShard: 2, clientTransferId: CLIENT_ID, send,
  });
  const id = await requestIntraExchangeTransfer({
    env, approved: true, amountCenticents: 100, sourceShard: 0, destinationShard: 1, clientTransferId: "not-a-uuid", send,
  });
  assert.equal(amount.ok, false);
  assert.equal(same.ok, false);
  assert.equal(id.ok, false);
  if (!amount.ok) assert.equal(amount.code, "bad_amount");
  if (!same.ok) assert.equal(same.code, "bad_shard");
  if (!id.ok) assert.equal(id.code, "bad_client_transfer_id");
  assert.equal(injected, 0);
});

test("scan and order placement do not call the transfer endpoint", () => {
  for (const file of ["scan.ts", "orders.ts", "index.ts"]) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    assert.equal(source.includes(TRANSFER_PATH), false, file);
    assert.equal(source.includes("requestIntraExchangeTransfer"), file === "orders.ts");
  }
});
