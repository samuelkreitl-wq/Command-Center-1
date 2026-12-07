import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { blinkStatus, readBlinkEnv } from "./blink.js";
import { evaluateCommand } from "./engine.js";
import { impliedProbability, parseHistoricalOddsCsv } from "./historical-odds.js";
import { bindReplit, PROJECTS } from "./projects.js";
import { classifyDomain } from "./s3.js";
import { americanToProb } from "../money-os-desk/src/lib/pricing.js";

test("routing labels a request and does not describe an order", () => {
  const finance = evaluateCommand("trade the kalshi btc market");
  assert.equal(finance.routedTo, "Finance Card");
  assert.equal(finance.status, "Routed");
  assert.match(finance.action || "", /does not place an order/);
  assert.equal(classifyDomain("trade the kalshi btc market"), "trading");

  const music = evaluateCommand("bounce the album stem");
  assert.equal(music.routedTo, "Music Production Card");

  const sophia = evaluateCommand("sophia spiral on the person");
  assert.equal(sophia.routedTo, "Sophia Intelligence");

  const empty = evaluateCommand("   ");
  assert.equal(empty.status, "Rejected");
});

test("project registry keeps AlfonzoCore as backup and Replit unbound", () => {
  const ids = PROJECTS.map((project) => project.id);
  for (const id of ["command-center", "alfonzo-core", "replit-command", "onspace", "money-os", "kalshi-bot", "sophia", "music", "books"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.equal(PROJECTS.find((project) => project.id === "replit-command")?.status, "needs_url");
  assert.match(PROJECTS.find((project) => project.id === "alfonzo-core")?.notes || "", /Untouched backup/);
  const copy = structuredClone(PROJECTS);
  const bound = bindReplit("https://replit.com/@samuelkreitl/Command-Center-1", copy);
  assert.equal(bound.status, "live");
  assert.equal(PROJECTS.find((project) => project.id === "replit-command")?.status, "needs_url");
  assert.throws(() => bindReplit("not a url", copy), /http/);
});

test("historical odds use the desk American-odds conversion", () => {
  const quotes = parseHistoricalOddsCsv([
    "timestamp,event,market,selection,sportsbook,odds",
    "2026-09-01T12:00:00Z,\"Lakers @ Celtics\",moneyline,Boston Celtics,FanDuel,-115",
  ].join("\n"));
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0].americanOdds, -115);
  assert.equal(impliedProbability(-115), americanToProb(-115));
});

test("blink status names the env vars and hides values", () => {
  const missing = readBlinkEnv({});
  assert.equal(missing.configured, false);
  const status = blinkStatus({
    VITE_BLINK_PROJECT_ID: "proj-example",
    VITE_BLINK_PUBLISHABLE_KEY: "publishable-example",
  });
  assert.equal(status.configured, true);
  assert.equal(status.projectIdEnv, "VITE_BLINK_PROJECT_ID");
  assert.equal(status.publishableKeyEnv, "VITE_BLINK_PUBLISHABLE_KEY");
  const encoded = JSON.stringify(status);
  assert.equal(encoded.includes("proj-example"), false);
  assert.equal(encoded.includes("publishable-example"), false);
  assert.equal(encoded.includes("blnk_"), false);
});

test("ported sources do not contain a Blink key literal", () => {
  const roots = ["alfonzo", "server", "money-os-desk/src", "docs"];
  const marker = ["bl", "nk_"].join("");
  const oldProject = ["odds-comparison", "app"].join("-");
  const banned = new RegExp(`${marker}|${oldProject}`);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|mjs|md|json|example)$/.test(entry) && !entry.endsWith(".test.ts")) files.push(full);
    }
  };
  for (const root of roots) walk(root);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.equal(banned.test(text), false, file);
  }
});
