import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { decideAce } from "./ace.js";
import { previewCommand, transitionCommand } from "./command-center.js";
import { createProject, listProjectViews, NONCLINICAL_NOTICE, updateProject } from "./creation.js";
import { readCommandCenterEvents } from "./store.js";
import { impliedProbability, parseHistoricalOddsCsv, HISTORICAL_ODDS_CSV_TEMPLATE } from "../money-os-desk/src/lib/historical-odds.js";

const now = new Date("2026-12-02T12:00:00.000Z");

function withRoot(run: (root: string) => void): void {
  const root = mkdtempSync(path.join(tmpdir(), "creation-"));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("ACE declines unsupported and prohibited actions and never executes", () => {
  const unsupported = decideAce({ action: "x", domain: "unsupported", evidence: [], authorization: { required: true, granted: true, gate: "g" } }, now);
  assert.equal(unsupported.outcome, "decline");
  assert.equal(unsupported.executes, false);
  const prohibited = decideAce({ action: "email", domain: "external", evidence: [], prohibitedReason: "No adapter", authorization: { required: true, granted: true, gate: "g" } }, now);
  assert.equal(prohibited.outcome, "decline");
});

test("ACE discounts simulated, estimated, and stale evidence and asks to investigate", () => {
  const decision = decideAce({
    action: "review pick",
    domain: "financial",
    evidence: [
      { claim: "sample edge", source: "sample", kind: "simulated", supports: true },
      { claim: "model guess", source: "model", kind: "estimated", supports: true },
      { claim: "old quote", source: "kalshi", kind: "observed", observedAt: "2026-12-01T00:00:00.000Z", supports: true },
    ],
    maxEvidenceAgeMs: 60_000,
    authorization: { required: true, granted: true, gate: "password" },
  }, now);
  assert.equal(decision.outcome, "investigate");
  assert.equal(decision.evidence.discounted, 3);
});

test("ACE waits for authorization, blockers, and never lets financial actions skip the gate", () => {
  const evidence = [{ claim: "fresh quote", source: "kalshi", kind: "observed" as const, observedAt: now.toISOString(), supports: true }];
  assert.equal(decideAce({ action: "a", domain: "financial", evidence, authorization: { required: true, granted: false, gate: "password" } }, now).outcome, "wait");
  assert.equal(decideAce({ action: "a", domain: "financial", evidence, authorization: { required: false, granted: false, gate: "none" } }, now).outcome, "wait");
  assert.equal(decideAce({ action: "a", domain: "internal", evidence, blockers: ["feed down"], authorization: { required: false, granted: false, gate: "none" } }, now).outcome, "wait");
  assert.equal(decideAce({ action: "a", domain: "internal", evidence: [{ ...evidence[0], supports: false }], authorization: { required: false, granted: false, gate: "none" } }, now).outcome, "investigate");
  const ok = decideAce({ action: "a", domain: "financial", evidence, authorization: { required: true, granted: true, gate: "password" } }, now);
  assert.equal(ok.outcome, "act");
  assert.match(ok.nextStep, /existing gated screen/);
});

test("DocBot previews carry an ACE decision governed by existing confirmation", () => {
  const nav = previewCommand("Open the integrations", now);
  assert.equal(nav.ace?.outcome, "wait");
  assert.equal(transitionCommand(nav.id, "confirm", now).ace?.outcome, "act");
  const money = previewCommand("place a bet on kalshi", now);
  assert.equal(money.ace?.outcome, "wait");
  assert.equal(transitionCommand(money.id, "confirm", now).ace?.outcome, "wait");
  const ext = previewCommand("send an email to the team", now);
  assert.equal(ext.ace?.outcome, "decline");
  const declined = previewCommand("show modules", now);
  assert.equal(transitionCommand(declined.id, "decline", now).ace?.outcome, "decline");
});

test("Creation Bot stores only user lines and flags arrangement sections that need lines", () => {
  withRoot((root) => {
    const { project } = createProject(root, { title: "Night Glass" }, now);
    assert.equal(project.completion.total, 5);
    assert.throws(() => updateProject(root, project.id, "poem", { lines: ["a"] }, now), /Meaning is required/);
    updateProject(root, project.id, "poem", { meaning: "Holding on after the storm", lines: ["first line by me"] }, now);
    const withLine = updateProject(root, project.id, "lyric", { text: "glass hums at midnight", tags: ["hook"] }, now).project;
    const lineId = withLine.lyricBank[0].id;
    assert.throws(
      () => updateProject(root, project.id, "arrange", { sections: [{ kind: "verse", lineIds: ["11111111-1111-1111-1111-111111111111"] }] }, now),
      /never invents lines/,
    );
    const arranged = updateProject(root, project.id, "arrange", { sections: [
      { kind: "verse", label: "Verse 1", lineIds: [lineId] },
      { kind: "chorus", label: "Chorus", lineIds: [] },
    ] }, now).project;
    assert.equal(arranged.arrangementView[0].needsLines, false);
    assert.equal(arranged.arrangementView[1].needsLines, true);
    assert.deepEqual(arranged.arrangementView[0].lines, [{ id: lineId, text: "glass hums at midnight" }]);
    const stored = readFileSync(path.join(root, "creation", "projects.json"), "utf8");
    assert.ok(stored.includes("glass hums at midnight"));
    assert.ok(readCommandCenterEvents(root).some((e) => e.eventType === "creation" && e.phase === "result"));
  });
});

test("Creation completion is decided by ACE and requires confirmation", () => {
  withRoot((root) => {
    const { project } = createProject(root, { title: "Song" }, now);
    assert.equal(project.completionDecision.outcome, "wait");
    assert.throws(() => updateProject(root, project.id, "complete", { confirm: true }, now), /ACE: wait/);
    updateProject(root, project.id, "poem", { meaning: "meaning" }, now);
    let current = project;
    for (const m of project.milestones) current = updateProject(root, project.id, "milestone", { milestoneId: m.id, done: true }, now).project;
    assert.equal(current.completion.percent, 100);
    assert.throws(() => updateProject(root, project.id, "complete", {}, now), /ACE: wait/);
    const done = updateProject(root, project.id, "complete", { confirm: true }, now).project;
    assert.equal(done.status, "complete");
  });
});

test("Reflection is nonclinical and crisis language surfaces 988; monetization uses only user numbers", () => {
  withRoot((root) => {
    const { project } = createProject(root, { title: "Journal" }, now);
    const calm = updateProject(root, project.id, "reflect", { text: "Felt restless but hopeful", feeling: "restless" }, now);
    assert.equal(calm.crisisNotice, undefined);
    assert.equal(calm.project.reflections[0].prompt.length > 0, true);
    const crisis = updateProject(root, project.id, "reflect", { text: "I want to hurt myself" }, now);
    assert.equal(crisis.crisisNotice, NONCLINICAL_NOTICE);
    assert.match(NONCLINICAL_NOTICE, /988/);
    assert.equal(crisis.project.monetizationSummary, null);
    const plan = updateProject(root, project.id, "monetization", { enabled: true, revenue: [{ channel: "Bandcamp", unitPrice: 5, units: 10 }], costs: 20 }, now).project;
    assert.equal(plan.monetizationSummary?.netFromYourNumbers, 30);
    assert.match(plan.monetizationSummary?.label ?? "", /not a forecast/);
    assert.throws(() => updateProject(root, project.id, "monetization", { enabled: true, revenue: [{ channel: "x", unitPrice: -1, units: 1 }] }, now), /non-negative/);
    assert.equal(listProjectViews(root).projects.length, 1);
  });
});

test("migrated AlfonzoCore historical odds parser handles American and decimal odds", () => {
  const quotes = parseHistoricalOddsCsv(HISTORICAL_ODDS_CSV_TEMPLATE);
  assert.equal(quotes.length, 3);
  assert.equal(quotes[0].americanOdds, -115);
  const decimal = parseHistoricalOddsCsv("timestamp,event,market,outcome,bookmaker,price\n2026-01-01T00:00:00Z,A @ B,h2h,B,Book,2.5\n");
  assert.equal(decimal[0].americanOdds, 150);
  assert.ok(Math.abs(impliedProbability(-110) - 0.5238) < 0.001);
  assert.throws(() => parseHistoricalOddsCsv("a,b\n1,2"), /Could not recognize/);
});
