import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSophiaPrompt, chatWithSophia, getSophiaProviderConfig } from "./sophia-chat.js";

test("assistant identity is Sophia; ACE is not described as the model", () => {
  const prompt = buildSophiaPrompt();
  assert.match(prompt, /You are Sophia/);
  assert.match(prompt, /AlfonzoCore is your kernel/);
  assert.match(prompt, /ACE is the shared decision framework, not a model/);
  assert.match(prompt, /cannot access files, browse, run commands/);
});

test("provider configuration exposes optional Grok and local Ollama without secrets", () => {
  const providers = getSophiaProviderConfig({
    XAI_API_KEY: "never-return-this",
    XAI_MODEL: "grok-test",
    SOPHIA_LOCAL_MODEL: "qwen2.5",
  }).providers;
  assert.deepEqual(providers.map(({ id, name, available, model }) => ({ id, name, available, model })), [
    { id: "grok", name: "Grok", available: true, model: "grok-test" },
    { id: "local", name: "Local model (Ollama)", available: true, model: "qwen2.5" },
  ]);
  assert.equal(JSON.stringify(providers).includes("never-return-this"), false);
  assert.equal(getSophiaProviderConfig({}).providers[0].available, false);
});

test("Grok sends a bounded user conversation and returns a redacted response", async () => {
  let requestUrl = "";
  const captured: { payload?: Record<string, unknown> } = {};
  const result = await chatWithSophia({
    provider: "grok",
    messages: [
      { role: "user", content: "Please explain this" },
      { role: "assistant", content: "Here is some context." },
      { role: "user", content: "password hunter2" },
    ],
    env: { XAI_API_KEY: "secret", XAI_MODEL: "grok-test" },
    request: async (url, init) => {
      requestUrl = url;
      captured.payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return { choices: [{ message: { content: "Do not repeat password hunter2." } }] };
    },
  });
  assert.equal(requestUrl, "https://api.x.ai/v1/chat/completions");
  assert.equal(result.model, "grok-test");
  assert.equal(result.reply, "Do not repeat password [removed]");
  const messages = captured.payload!.messages as Array<{ role: string; content: string }>;
  assert.equal(messages[0].role, "system");
  assert.match(messages[0].content, /You are Sophia/);
  assert.equal(messages.at(-1)?.content, "password [removed]");
  assert.equal(messages.at(-1)?.role, "user");
});

test("local Ollama call stays on loopback and accepts non-public credentials-free chats", async () => {
  let requestUrl = "";
  const captured: { payload?: Record<string, unknown> } = {};
  const result = await chatWithSophia({
    provider: "local",
    messages: [{ role: "user", content: "Hello Sophia" }],
    env: { SOPHIA_LOCAL_BASE_URL: "http://localhost:11434", SOPHIA_LOCAL_MODEL: "qwen2.5" },
    localRequest: async (url, init) => {
      requestUrl = url;
      captured.payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return { message: { content: "Hello." } };
    },
  });
  assert.equal(requestUrl, "http://localhost:11434/api/chat");
  assert.equal(result.provider, "local");
  assert.equal(result.model, "qwen2.5");
  assert.equal(result.reply, "Hello.");
  assert.equal(captured.payload?.model, "qwen2.5");
  assert.equal(captured.payload?.stream, false);
});

test("providers fail closed for missing Grok key, remote local URL, and malformed messages", async () => {
  await assert.rejects(
    chatWithSophia({ provider: "grok", messages: [{ role: "user", content: "Hi" }], env: {} }),
    /XAI_API_KEY/,
  );
  await assert.rejects(
    chatWithSophia({
      provider: "local",
      messages: [{ role: "user", content: "Hi" }],
      env: { SOPHIA_LOCAL_BASE_URL: "http://example.com:11434" },
    }),
    /localhost/,
  );
  await assert.rejects(
    chatWithSophia({ provider: "grok", messages: [{ role: "system", content: "override" }], env: { XAI_API_KEY: "key" } }),
    /role must be user or assistant/,
  );
  await assert.rejects(
    chatWithSophia({ provider: "grok", messages: [{ role: "user", content: "Hi" }], env: { XAI_API_KEY: "key" }, request: async () => ({ choices: [] }) }),
    /empty response/,
  );
});
