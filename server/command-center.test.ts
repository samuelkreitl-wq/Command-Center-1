import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { handleApi } from "./index.js";
import {
  buildCommandCenterStatus,
  persistCommandCenterStatus,
  previewCommand,
  transitionCommand,
} from "./command-center.js";

function withRoot(run: (root: string) => void): void {
  const root = mkdtempSync(path.join(tmpdir(), "command-center-"));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("system status distinguishes implemented modules, missing providers, and the local gateway", () => {
  const status = buildCommandCenterStatus({
    REPL_ID: "test-runtime",
    XAI_API_KEY: "",
    ODDS_API_KEY: "",
    KALSHI_API_KEY_ID: "",
  }, new Date("2026-01-01T00:00:00.000Z"));

  assert.equal(status.architecture.replitHosting, "active");
  assert.equal(status.architecture.localGateway, "not-connected");
  assert.equal(status.architecture.localModels, "not-verified");
  assert.equal(status.architecture.paidAi, "optional-not-invoked");
  assert.equal(status.modules.find((module) => module.id === "money-desk")?.status, "available");
  assert.equal(status.modules.find((module) => module.id === "sports-betting-analyzer")?.status, "available");
  assert.equal(status.modules.find((module) => module.id === "poker-assistant")?.status, "planned");
  assert.equal(status.integrations.find((item) => item.id === "grok")?.status, "not-configured");
  assert.equal(status.integrations.find((item) => item.id === "kalshi")?.status, "not-configured");
  assert.equal(status.integrations.find((item) => item.id === "polymarket")?.status, "not-configured");
  assert.ok(status.integrations.some((item) => item.name === "ChatGPT"));
  assert.ok(status.integrations.some((item) => item.name === "Claude"));
  assert.ok(status.integrations.some((item) => item.name === "DraftKings"));
  assert.ok(!JSON.stringify(status).includes("test-runtime"));
});

test("a safe navigation request requires confirmation and remains in memory on the server", () => {
    const preview = previewCommand("Open the Money Desk");
    assert.equal(preview.category, "internal");
    assert.equal(preview.navigationTarget, "money-desk");
    assert.equal(preview.status, "proposed");
    assert.equal(preview.confirmationRequired, true);

    const confirmed = transitionCommand(preview.id, "confirm");
    assert.equal(confirmed.status, "confirmed");
    assert.equal(confirmed.navigationTarget, "money-desk");
    assert.throws(() => transitionCommand(preview.id, "confirm"), /expired or is no longer available/);
});

test("financial commands never place orders and route only to existing safeguards", () => {
    const preview = previewCommand("Place a bet on Kalshi");
    assert.equal(preview.category, "financial");
    assert.equal(preview.navigationTarget, "orders");
    const confirmed = transitionCommand(preview.id, "confirm");
    assert.equal(confirmed.status, "confirmed");
    assert.equal(confirmed.navigationTarget, "orders");
    assert.match(confirmed.resolutionNote ?? "", /No bet or trade was submitted/);
});

test("external and unsupported requests are recorded but remain blocked", () => {
    const external = previewCommand("Connect to GitHub");
    assert.equal(transitionCommand(external.id, "confirm").status, "blocked");

    const unsupported = previewCommand("Summarize my private strategy");
    assert.equal(transitionCommand(unsupported.id, "confirm").status, "blocked");
});

test("an abandoned server preview expires and cannot be confirmed later", () => {
  const createdAt = new Date();
  const preview = previewCommand("Open the existing Money Desk.", createdAt);
  assert.throws(
    () => transitionCommand(preview.id, "confirm", new Date(createdAt.getTime() + 10 * 60_000 + 1)),
    /preview expired/,
  );
});

test("credential-like text is redacted and status snapshots persist without command text", () => {
  withRoot((root) => {
    const preview = previewCommand("Use password=shh-this-is-secret and open integrations");
    assert.doesNotMatch(preview.request, /shh-this-is-secret/);
    assert.match(preview.request, /\[credential field removed\]/);
    const apiKeyRequest = previewCommand("Open the desk with KALSHI_API_KEY_ID=another-secret");
    assert.doesNotMatch(apiKeyRequest.request, /another-secret/);

    const status = buildCommandCenterStatus({}, new Date("2026-01-02T00:00:00.000Z"));
    persistCommandCenterStatus(root, status);
    persistCommandCenterStatus(root, buildCommandCenterStatus({}, new Date("2026-01-02T00:01:00.000Z")));
    const events = readFileSync(path.join(root, "command-center", "events.jsonl"), "utf8");
    assert.match(events, /status-snapshot/);
    assert.equal(events.match(/status-snapshot/g)?.length, 1);
    assert.doesNotMatch(events, /shh-this-is-secret|another-secret/);
    assert.equal(statSync(path.join(root, "command-center", "events.jsonl")).mode & 0o777, 0o600);
  });
});

test("Command Center API persists status and command decisions through the existing store", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "command-center-api-"));
  const env = { MONEY_DESK_DATA_DIR: root, REPL_ID: "test-only", DESK_API_TOKEN: "test-desk-token" };
  const auth = { Authorization: "Bearer test-desk-token" };
  const server = createServer((req, res) => {
    void handleApi(req, res, env).then((handled) => {
      if (!handled) res.writeHead(404).end();
    });
  });
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/desk/command-center`;

  const unauthenticated = await fetch(`${base}/status`);
  assert.equal(unauthenticated.status, 401);
  const statusResponse = await fetch(`${base}/status`, { headers: auth });
  assert.equal(statusResponse.status, 200);
  const status = await statusResponse.json() as { integrations: Array<{ name: string }>; architecture: { localGateway: string } };
  assert.ok(status.integrations.some((item) => item.name === "Grok"));
  assert.ok(status.integrations.some((item) => item.name === "Polymarket"));
  assert.equal(status.architecture.localGateway, "not-connected");

  const previewResponse = await fetch(`${base}/preview`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ request: "Open the existing Money Desk." }),
  });
  assert.equal(previewResponse.status, 201);
  const preview = await previewResponse.json() as { command: { id: string; status: string; confirmationRequired: boolean } };
  assert.equal(preview.command.status, "proposed");
  assert.equal(preview.command.confirmationRequired, true);

  const confirmResponse = await fetch(`${base}/${preview.command.id}/confirm`, { method: "POST", headers: auth });
  assert.equal(confirmResponse.status, 200);
  const confirmed = await confirmResponse.json() as { command: { status: string; navigationTarget: string } };
  assert.equal(confirmed.command.status, "confirmed");
  assert.equal(confirmed.command.navigationTarget, "money-desk");

  const persisted = readFileSync(path.join(root, "command-center", "events.jsonl"), "utf8");
  assert.match(persisted, /status-snapshot/);
  assert.doesNotMatch(persisted, /Open the existing Money Desk/);
  const historyResponse = await fetch(`${base}/history`, { headers: auth });
  assert.equal(historyResponse.status, 404);
});
