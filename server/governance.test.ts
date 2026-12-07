import assert from "node:assert/strict";
import { test } from "node:test";
import { assessGovernanceClaim, assessGovernanceClaims, type GovernanceClaim } from "./governance.js";

const verifiedBase: GovernanceClaim = {
  id: "dashboard",
  claim: "Dashboard loads for the intended route.",
  state: "verified-complete",
  source: "browser preview",
  observedAt: "2026-12-01T10:00:00.000Z",
  testEvidence: ["Dashboard route returned and rendered the expected view."],
  assumptions: [],
  blockers: [],
  nextAction: "none",
  verification: {
    method: "Independent browser check against the acceptance criteria",
    checkedAt: "2026-12-01T10:01:00.000Z",
    outcome: "pass",
    independent: true,
  },
  acceptanceCriteria: [
    { criterion: "Dashboard route renders.", passed: true, evidence: "Browser check passed." },
  ],
};

test("rejects a completion claim without source, tests, criteria, and independent verification", () => {
  const result = assessGovernanceClaim({
    id: "unsupported",
    claim: "The feature is complete.",
    state: "verified-complete",
  });

  assert.equal(result.accepted, false);
  assert.ok(result.issues.some((issue) => issue.includes("source")));
  assert.ok(result.issues.some((issue) => issue.includes("test or check evidence")));
  assert.ok(result.issues.some((issue) => issue.includes("acceptance criteria")));
  assert.ok(result.issues.some((issue) => issue.includes("independent verification")));
});

test("accepts verified completion only when each criterion has independent passing evidence", () => {
  assert.equal(assessGovernanceClaim(verifiedBase).accepted, true);

  const failedCriterion = {
    ...verifiedBase,
    acceptanceCriteria: [
      { criterion: "Dashboard route renders.", passed: false, evidence: "The route failed." },
    ],
  };
  const result = assessGovernanceClaim(failedCriterion);
  assert.equal(result.accepted, false);
  assert.ok(result.issues.some((issue) => issue.includes("Every completion criterion")));
});

test("failed and blocked work produces visible alerts and requires a next action", () => {
  const results = assessGovernanceClaims([
    {
      id: "build",
      claim: "Production build failed.",
      state: "failed",
      blockers: ["TypeScript compilation failed."],
      nextAction: "Resolve the type error and rerun the build.",
    },
    {
      id: "gateway",
      claim: "Local gateway cannot be checked.",
      state: "blocked",
      blockers: ["Gateway host is unavailable."],
    },
  ]);

  assert.equal(results[0].alerts.length, 1);
  assert.match(results[0].alerts[0], /Failure: Production build failed/);
  assert.equal(results[1].alerts.length, 1);
  assert.match(results[1].alerts[0], /Blocker: Local gateway cannot be checked/);
  assert.ok(results[1].issues.some((issue) => issue.includes("next action")));
});

test("rejects stale or non-observed data described as live", () => {
  const result = assessGovernanceClaim({
    id: "price",
    claim: "BTC price is live.",
    state: "attempted",
    data: {
      kind: "observed",
      reportedAs: "live",
      sourceTimestamp: "2026-12-01T09:00:00.000Z",
      checkedAt: "2026-12-01T10:00:00.000Z",
      maxAgeMs: 30_000,
    },
  });

  assert.equal(result.accepted, false);
  assert.ok(result.issues.some((issue) => issue.includes("cannot be reported as live")));
});

test("rejects simulated results represented as real observations", () => {
  const result = assessGovernanceClaim({
    id: "paper-fill",
    claim: "The order filled.",
    state: "attempted",
    data: {
      kind: "simulated",
      reportedAs: "observed",
      sourceTimestamp: "2026-12-01T10:00:00.000Z",
      checkedAt: "2026-12-01T10:00:00.000Z",
      maxAgeMs: 60_000,
    },
  });

  assert.equal(result.accepted, false);
  assert.ok(result.issues.some((issue) => issue.includes("simulated data cannot be reported")));
});

test("significant claims require assumptions, blockers, and a next action even when empty", () => {
  const result = assessGovernanceClaim({
    id: "significant",
    claim: "A meaningful implementation milestone was attempted.",
    state: "attempted",
    significant: true,
    source: "source inspection",
    observedAt: "2026-12-01T10:00:00.000Z",
    testEvidence: ["Build was not run."],
  });

  assert.equal(result.accepted, false);
  assert.ok(result.issues.some((issue) => issue.includes("assumptions")));
  assert.ok(result.issues.some((issue) => issue.includes("blockers")));
  assert.ok(result.issues.some((issue) => issue.includes("next action")));
});
