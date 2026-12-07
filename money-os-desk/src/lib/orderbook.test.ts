import assert from "node:assert/strict";
import test from "node:test";
import { impliedAskFromBid } from "./orderbook.js";

test("implied ask is one minus the opposite bid", () => {
  assert.equal(impliedAskFromBid(0.42), 0.58);
  assert.equal(impliedAskFromBid(0), 0);
  assert.equal(impliedAskFromBid(Number.NaN), 0);
});
