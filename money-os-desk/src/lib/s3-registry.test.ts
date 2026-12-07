import { test } from "node:test";
import assert from "node:assert/strict";
import { createS3Registry, MONEY_DESK_ID } from "../s3/registry.js";

test("S3 registry separates implemented modules from planned and unconnected entries", () => {
  const registry = createS3Registry();
  assert.equal(registry[0].id, MONEY_DESK_ID);
  assert.equal(registry[0].status, "checking");
  assert.ok(registry[0].capabilities.length > 0);

  const expected = [
    "sports-betting-analyzer",
    "kalshi",
    "polymarket",
    "bitcoin-predictor",
    "kalshi-btc-15m-bot",
    "kalshi-capitalizer",
    "creation",
    "poker-assistant",
    "palette",
    "vessel",
    "research",
    "code-bot",
  ];
  assert.deepEqual(registry.slice(1).map((module) => module.id), expected);

  for (const module of registry.filter((candidate) => [
    "bitcoin-predictor",
    "kalshi-btc-15m-bot",
    "kalshi-capitalizer",
    "polymarket",
  ].includes(candidate.id))) {
    assert.equal(module.status, "not-connected");
    assert.equal(module.lastVerifiedHealthAt, null);
    assert.deepEqual(module.capabilities, []);
    if (module.id !== "polymarket") {
      assert.equal(module.purposeVerified, false);
      assert.equal(module.purpose, "Purpose not yet verified.");
    }
  }
  assert.equal(registry.find((module) => module.id === "sports-betting-analyzer")?.status, "available");
  assert.equal(registry.find((module) => module.id === "kalshi")?.status, "available");
  assert.equal(registry.find((module) => module.id === "money-desk")?.route, "money-desk");
  const creation = registry.find((module) => module.id === "creation");
  assert.equal(creation?.status, "available");
  assert.equal(creation?.planned, false);
  assert.match(creation?.connectionDescription ?? "", /no lines are generated/);
  for (const module of registry.filter((candidate) => candidate.planned)) {
    assert.equal(module.status, "planned");
    assert.deepEqual(module.capabilities, []);
  }
});

test("Bitcoin Money Bot reuses Money Desk and Code Bot remains planned", () => {
  const registry = createS3Registry();
  const bitcoin = registry.find((module) => module.id === MONEY_DESK_ID);
  assert.equal(bitcoin?.name, "Bitcoin Money Bot");
  assert.equal(bitcoin?.route, "money-desk");
  assert.match(bitcoin?.purpose ?? "", /Existing Money Desk BTC functionality/);
  assert.equal(registry.filter((module) => module.route === "money-desk").length, 1);
  const code = registry.find((module) => module.id === "code-bot");
  assert.equal(code?.status, "planned");
  assert.equal(code?.route, null);
  assert.deepEqual(code?.capabilities, []);
  assert.match(code?.purpose ?? "", /no AI or code execution is connected/);
});

test("unverified registry extras cannot claim a connection, health time, or capabilities", () => {
  const registry = createS3Registry([{
    id: "unverified-extra",
    name: "Unverified extra",
    purpose: "Unverified purpose",
    status: "available",
    planned: false,
    connectionDescription: "Connected",
    lastVerifiedHealthAt: new Date().toISOString(),
    capabilities: ["Invented capability"],
    purposeVerified: false,
    route: null,
  }]);
  const extra = registry.find((module) => module.id === "unverified-extra");
  assert.ok(extra);
  assert.equal(extra.status, "not-connected");
  assert.equal(extra.lastVerifiedHealthAt, null);
  assert.deepEqual(extra.capabilities, []);
  assert.equal(extra.purpose, "Purpose not yet verified.");
});
