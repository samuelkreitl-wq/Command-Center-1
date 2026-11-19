import { test } from "node:test";
import assert from "node:assert/strict";
import { createS3Registry, MONEY_DESK_ID } from "../s3/registry.js";

test("S3 registry confirms only Money Desk and keeps requested modules unlinked", () => {
  const registry = createS3Registry();
  assert.equal(registry[0].id, MONEY_DESK_ID);
  assert.equal(registry[0].status, "checking");
  assert.ok(registry[0].capabilities.length > 0);

  const expected = [
    "bitcoin-predictor",
    "kalshi-btc-15m-bot",
    "kalshi-capitalizer",
    "palette",
    "creation",
    "vessel",
    "poker",
    "sports",
    "research",
  ];
  assert.deepEqual(registry.slice(1).map((module) => module.id), expected);

  for (const module of registry.slice(1)) {
    assert.equal(module.status, "not-linked");
    assert.equal(module.lastVerifiedHealthAt, null);
    assert.deepEqual(module.capabilities, []);
    assert.equal(module.purposeVerified, false);
    assert.equal(module.purpose, "Purpose not yet verified.");
  }
  for (const module of registry.filter((candidate) => candidate.planned)) {
    assert.equal(module.status, "not-linked");
    assert.deepEqual(module.capabilities, []);
  }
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
  }]);
  const extra = registry.find((module) => module.id === "unverified-extra");
  assert.ok(extra);
  assert.equal(extra.status, "not-linked");
  assert.equal(extra.lastVerifiedHealthAt, null);
  assert.deepEqual(extra.capabilities, []);
  assert.equal(extra.purpose, "Purpose not yet verified.");
});
