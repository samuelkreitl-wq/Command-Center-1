import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { handleApi } from "./index.js";

const DESK_TOKEN = "test-desk-token";

function api(base: string, pathname: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + DESK_TOKEN);
  return fetch(base + pathname, { ...init, headers });
}

async function withApi(env: Record<string, string | undefined>, fn: (base: string) => Promise<void>) {
  const server: Server = createServer(async (req, res) => {
    const handled = await handleApi(req, res, env);
    if (!handled) res.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  try {
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
    await once(server, "close");
  }
}

test("command center status and route hide secrets and place nothing", async () => {
  const secret = "publishable-example";
  await withApi({
    VITE_BLINK_PROJECT_ID: "proj-example",
    VITE_BLINK_PUBLISHABLE_KEY: secret,
    DESK_API_TOKEN: DESK_TOKEN,
  }, async (base) => {
    const status = await (await api(base, "/api/desk/alfonzo")).json() as {
      projects: Array<{ id: string }>;
      orders: boolean;
      blink: { configured: boolean };
    };
    assert.equal(status.orders, false);
    assert.equal(status.blink.configured, true);
    assert.ok(status.projects.some((project) => project.id === "alfonzo-core"));
    assert.equal(JSON.stringify(status).includes(secret), false);

    const routed = await api(base, "/api/desk/alfonzo/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "review the kalshi market" }),
    });
    const body = await routed.json() as { orders: boolean; deploy: boolean; effect: string; plan: { routedTo: string } };
    assert.equal(routed.status, 200);
    assert.equal(body.orders, false);
    assert.equal(body.deploy, false);
    assert.equal(body.effect, "none");
    assert.equal(body.plan.routedTo, "Finance Card");
  });
});

test("status is public and every other desk route requires a token", async () => {
  await withApi({ DESK_API_TOKEN: DESK_TOKEN, MONEY_DESK_DATA_DIR: mkdtempSync(path.join(tmpdir(), "health-")) }, async (base) => {
    const open = await fetch(base + "/api/desk/status");
    assert.equal(open.status, 200);
    const closed = await fetch(base + "/api/desk/health");
    assert.equal(closed.status, 401);
    const health = await api(base, "/api/desk/health");
    const body = await health.json() as { stale: boolean; scheduler: string };
    assert.equal(health.status, 200);
    assert.equal(body.stale, true);
    assert.match(body.scheduler, /setTimeout/);
  });
});

test("blink check without env does not echo a value", async () => {
  await withApi({ DESK_API_TOKEN: DESK_TOKEN }, async (base) => {
    const res = await api(base, "/api/desk/alfonzo/blink", { method: "POST" });
    const body = await res.json() as { ok: boolean; reason: string; configured: boolean };
    assert.equal(res.status, 200);
    assert.equal(body.ok, false);
    assert.equal(body.configured, false);
    assert.match(body.reason, /VITE_BLINK_PROJECT_ID/);
    assert.equal(JSON.stringify(body).includes("blnk_"), false);
  });
});
