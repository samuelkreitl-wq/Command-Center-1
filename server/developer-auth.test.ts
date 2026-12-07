import test from "node:test";
import assert from "node:assert/strict";
import { canAccessDeveloperConsole } from "./developer-auth.js";

test("Developer Console accepts only explicit developer or admin roles", () => {
  assert.equal(canAccessDeveloperConsole("developer"), true);
  assert.equal(canAccessDeveloperConsole("admin"), true);
  assert.equal(canAccessDeveloperConsole("user"), false);
  assert.equal(canAccessDeveloperConsole(undefined), false);
  assert.equal(canAccessDeveloperConsole({ role: "developer" }), false);
});
