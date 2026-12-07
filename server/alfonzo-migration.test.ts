import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { previewCommand, transitionCommand, buildCommandCenterStatus } from "./command-center.js";
import { checkContinuity, recallDomain } from "./continuity.js";
import { assessGovernanceClaimWithContinuity } from "./governance.js";
import { ALFONZO_SOURCE, PROJECT_SURFACES, listProjectSurfaces } from "./project-registry.js";
import { classifyRequestDomain, routeRequest } from "./routing.js";

test("project registry keeps AlfonzoCore provenance and verifies only this app", () => {
  const { surfaces, source } = listProjectSurfaces();
  assert.equal(source.commit, ALFONZO_SOURCE.commit);
  assert.ok(surfaces.length >= 8);
  for (const id of ["alfonzo-core", "onspace", "money-os", "kalshi-bot", "sophia", "music", "books"]) {
    assert.ok(surfaces.some((s) => s.id === id), `${id} migrated`);
  }
  assert.deepEqual(surfaces.filter((s) => s.verification === "this-app").map((s) => s.id), ["command-center"]);
  // Hierarchy: Command Center contains Sophia; AlfonzoCore is Sophia's kernel.
  const byId = new Map(surfaces.map((s) => [s.id, s]));
  assert.equal(byId.get("command-center")?.layer, "container");
  assert.equal(byId.get("command-center")?.parent, null);
  assert.equal(byId.get("sophia")?.layer, "sophia");
  assert.equal(byId.get("sophia")?.parent, "command-center");
  assert.equal(byId.get("alfonzo-core")?.layer, "kernel");
  assert.equal(byId.get("alfonzo-core")?.parent, "sophia");
  for (const s of surfaces) {
    if (s.parent) assert.ok(byId.has(s.parent), `${s.id} parent exists`);
    if (s.layer === "surface") assert.equal(s.verification, "not-verified");
  }
  for (const s of surfaces) assert.match(s.provenance.source, /AlfonzoCore@b968ffb/);
  assert.throws(() => { (PROJECT_SURFACES as unknown as unknown[]).push({}); });
  assert.throws(() => { (PROJECT_SURFACES[1] as { verification: string }).verification = "this-app"; });
});

test("routing follows AlfonzoCore precedence with whole-word matching", () => {
  assert.equal(classifyRequestDomain("review the kalshi trade"), "trading");
  assert.equal(classifyRequestDomain("sophia, what pattern am I in"), "teaching");
  assert.equal(classifyRequestDomain("sophia on my kalshi losses"), "trading");
  assert.equal(classifyRequestDomain("bounce the stems from ableton"), "music");
  assert.equal(classifyRequestDomain("deploy the repo"), "builder");
  // AlfonzoCore substring bugs: "ci" in "special", "art" in "start".
  assert.equal(classifyRequestDomain("a special start"), "general");
  const retrieve = routeRequest("get me the Ableton stuff");
  assert.equal(retrieve.intent, "retrieve");
  assert.equal(retrieve.domain, "music");
  assert.match(retrieve.rule, /not a new subject/);
  assert.ok(retrieve.relatedProjects.some((p) => p.id === "music"));
  assert.equal(retrieve.executes, false);
  assert.deepEqual(retrieve.path, ["Command Center", "Creation (your own lines only)"]);
  assert.equal(retrieve.routedBy, "Command Center › Sophia › AlfonzoCore kernel");
  assert.deepEqual(routeRequest("kalshi odds").path, ["Command Center", "Money Bot"]);
  // Hierarchy records are never offered as "related outside projects".
  assert.ok(!routeRequest("sophia, teach me").relatedProjects.some((p) => p.id === "sophia"));
});

test("routing label never changes DocBot category or gates", () => {
  const bet = previewCommand("place a bet on kalshi");
  assert.equal(bet.category, "financial");
  assert.equal(bet.route?.domain, "trading");
  assert.equal(bet.ace?.outcome, "wait");
  assert.equal(transitionCommand(bet.id, "confirm").ace?.outcome, "wait");
});

test("DocBot runs the memory-first cycle and logs metadata only", () => {
  const root = mkdtempSync(path.join(tmpdir(), "continuity-"));
  try {
    const now = new Date("2026-12-03T12:00:00Z");
    const first = previewCommand("open the kalshi markets secretword", now, root);
    assert.equal(first.continuity?.logging, "ok");
    assert.equal(first.continuity?.memory.priorCount, 0);
    transitionCommand(first.id, "confirm", now, root);
    const second = previewCommand("show me kalshi again", now, root);
    assert.equal(second.continuity?.memory.status, "ok");
    assert.equal(second.continuity?.memory.priorCount, 1);
    assert.equal(second.continuity?.memory.recent[0].status, "confirmed");
    assert.equal(second.continuity?.memory.recent[0].aceOutcome, "act");
    const log = readFileSync(path.join(root, "command-center", "events.jsonl"), "utf8");
    const phases = log.trim().split("\n").map((line) => JSON.parse(line).phase);
    assert.deepEqual(phases, ["received", "result", "decision-received", "result", "received", "result"]);
    assert.doesNotMatch(log, /secretword|open the kalshi/);
    assert.equal(recallDomain(root, "music").priorCount, 0);
    assert.equal(checkContinuity(root).state, "normal");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("logging failure is visible, ACE waits, and verified claims are refused", () => {
  const root = mkdtempSync(path.join(tmpdir(), "continuity-broken-"));
  try {
    writeFileSync(path.join(root, "command-center"), "not a directory");
    const now = new Date("2026-12-03T12:00:00Z");
    const preview = previewCommand("open the integrations", now, root);
    assert.equal(preview.continuity?.logging, "failed");
    assert.equal(preview.ace?.outcome, "wait");
    const confirmed = transitionCommand(preview.id, "confirm", now, root);
    assert.equal(confirmed.ace?.outcome, "wait");
    assert.match(confirmed.resolutionNote ?? "", /not recorded/);
    const status = checkContinuity(root);
    assert.equal(status.logging, "failed");
    assert.equal(status.state, "degraded");
    assert.equal(buildCommandCenterStatus({}, now, root).architecture.continuity?.state, "degraded");
    const verdict = assessGovernanceClaimWithContinuity({
      id: "c1",
      claim: "Feature works",
      state: "verified-operational",
      source: "test",
      observedAt: now.toISOString(),
      testEvidence: ["npm test"],
      assumptions: [],
      blockers: [],
      nextAction: "none",
      verification: { method: "npm test", checkedAt: now.toISOString(), outcome: "pass", independent: true },
    }, status);
    assert.equal(verdict.accepted, false);
    assert.ok(verdict.issues.some((issue) => /logging is failing/.test(issue)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
