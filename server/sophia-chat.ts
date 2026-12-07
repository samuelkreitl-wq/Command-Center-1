/**
 * Sophia's stateless chat adapter.
 *
 * ACE is the decision framework; AlfonzoCore is the kernel name. Neither is a model.
 * This module can call the existing optional xAI/Grok provider or a local Ollama server.
 * It never executes tools, reads trading secrets, or stores the conversation on the server.
 */
import { fetchJson } from "./net.js";

export type SophiaProvider = "grok" | "local";
export type SophiaMessage = { role: "user" | "assistant"; content: string };

const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 8_000;
const DEFAULT_LOCAL_URL = "http://127.0.0.1:11434";
const DEFAULT_LOCAL_MODEL = "llama3.2";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export type SophiaProviderStatus = {
  id: SophiaProvider;
  name: string;
  available: boolean;
  model: string | null;
  detail: string;
};

function localBaseUrl(env: Record<string, string | undefined>): URL {
  const url = new URL(env.SOPHIA_LOCAL_BASE_URL || DEFAULT_LOCAL_URL);
  if (url.protocol !== "http:" || !LOCAL_HOSTS.has(url.hostname) || url.username || url.password) {
    throw new Error("Local model URL must use HTTP on localhost/127.0.0.1/::1. Remote URLs are not allowed.");
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url;
}

function safeMessages(messages: unknown): SophiaMessage[] {
  if (!Array.isArray(messages)) throw new Error("Conversation messages are required.");
  const result = messages.slice(-MAX_MESSAGES).map((item) => {
    if (!item || typeof item !== "object") throw new Error("Invalid conversation message.");
    const row = item as Record<string, unknown>;
    if (row.role !== "user" && row.role !== "assistant") throw new Error("Conversation role must be user or assistant.");
    if (typeof row.content !== "string" || !row.content.trim()) throw new Error("Conversation message cannot be empty.");
    return { role: row.role, content: redactSecrets(row.content.trim()).slice(0, MAX_MESSAGE_CHARS) } as SophiaMessage;
  });
  if (!result.some((item) => item.role === "user")) throw new Error("Add a message before sending.");
  return result;
}

export function redactSecrets(text: string): string {
  return text
    .replace(/\b(password|pwd|api[_ -]?key|token)\s*[:=]?\s*\S+/gi, "$1 [removed]")
    .replace(/-----BEGIN[\s\S]+?-----END [^-]+-----/g, "[removed key]");
}

export function buildSophiaPrompt(): string {
  return [
    "You are Sophia, the conversational assistant inside Samuel's Command Center.",
    "AlfonzoCore is your kernel/architecture name. ACE is the shared decision framework, not a model.",
    "Be direct, distinguish verified facts from assumptions, and say when information is missing.",
    "You are a chat assistant only. You cannot access files, browse, run commands, use integrations, or take actions unless a separate connected tool explicitly provides that capability.",
    "Never claim you placed, changed, or cancelled a trade. Never request, reveal, or repeat passwords, API keys, tokens, private keys, or other credentials.",
    "Do not provide a financial recommendation as certainty. Clearly label estimates and uncertainty.",
    "The conversation is sent only to the provider selected by the user and is not saved by this server.",
  ].join("\n");
}

export function getSophiaProviderConfig(env: Record<string, string | undefined> = process.env) {
  let localUrl: string | null = null;
  let localError: string | null = null;
  try {
    localUrl = localBaseUrl(env).origin;
  } catch (error) {
    localError = error instanceof Error ? error.message : String(error);
  }
  return {
    providers: [
      {
        id: "grok" as const,
        name: "Grok",
        available: Boolean(env.XAI_API_KEY),
        model: env.XAI_MODEL || "grok-4",
        detail: env.XAI_API_KEY ? "Configured; requests are sent to xAI." : "Unavailable until XAI_API_KEY is configured.",
      },
      {
        id: "local" as const,
        name: "Local model (Ollama)",
        available: localUrl !== null,
        model: env.SOPHIA_LOCAL_MODEL || DEFAULT_LOCAL_MODEL,
        detail: localError ?? `Configured for ${localUrl}; the model server must be running in this same server environment.`,
      },
    ] satisfies SophiaProviderStatus[],
  };
}

async function fetchLocal(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    headers: { Accept: "application/json", "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: init?.signal ?? AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("Local model returned invalid JSON.");
  }
  if (!response.ok) throw new Error(`Local model returned HTTP ${response.status}.`);
  return data;
}

export async function checkSophiaProviders(env: Record<string, string | undefined> = process.env): Promise<SophiaProviderStatus[]> {
  const config = getSophiaProviderConfig(env).providers;
  const local = config.find((item) => item.id === "local")!;
  if (!local.available) return config;
  try {
    const base = localBaseUrl(env);
    const data = await fetchLocal(new URL(`${base.pathname}/api/tags`.replace(/\/+/g, "/"), base.origin).toString(), {
      method: "GET",
      signal: AbortSignal.timeout(1_200),
    }) as { models?: Array<{ name?: string }> };
    const models = data.models?.map((item) => item.name).filter(Boolean) ?? [];
    const model = env.SOPHIA_LOCAL_MODEL || DEFAULT_LOCAL_MODEL;
    if (!models.some((name) => name === model || name?.startsWith(`${model}:`))) {
      local.available = false;
      local.detail = models.length ? `Ollama is running, but ${model} is not installed. Available: ${models.join(", ")}.` : "Ollama is running but has no installed models.";
    } else {
      local.detail = `Ollama is running at ${base.origin}; ${model} is installed.`;
    }
  } catch {
    local.available = false;
    local.detail = "No Ollama server responding in this server environment. Localhost means this Replit server, not your phone or computer.";
  }
  return config;
}

export async function chatWithSophia(input: {
  provider: unknown;
  messages: unknown;
  env?: Record<string, string | undefined>;
  request?: typeof fetchJson;
  localRequest?: typeof fetchLocal;
}): Promise<{ provider: SophiaProvider; model: string; reply: string }> {
  const env = input.env ?? process.env;
  const messages = safeMessages(input.messages);
  if (input.provider !== "grok" && input.provider !== "local") throw new Error("Choose Grok or Local model.");
  const provider = input.provider;
  const system = { role: "system", content: buildSophiaPrompt() };
  if (provider === "grok") {
    if (!env.XAI_API_KEY) throw new Error("Grok is unavailable: configure XAI_API_KEY in Replit Secrets.");
    const model = env.XAI_MODEL || "grok-4";
    const request = input.request ?? fetchJson;
    const result = await request("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.XAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, temperature: 0.2, messages: [system, ...messages] }),
      signal: AbortSignal.timeout(30_000),
    }) as { choices?: Array<{ message?: { content?: string } }> };
    const reply = result.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error("Grok returned an empty response.");
    return { provider, model, reply: redactSecrets(reply) };
  }

  const base = localBaseUrl(env);
  const model = env.SOPHIA_LOCAL_MODEL || DEFAULT_LOCAL_MODEL;
  const url = new URL(`${base.pathname}/api/chat`.replace(/\/+/g, "/"), base.origin).toString();
  const request = input.localRequest ?? fetchLocal;
  const result = await request(url, {
    method: "POST",
    body: JSON.stringify({ model, stream: false, messages: [system, ...messages] }),
    signal: AbortSignal.timeout(60_000),
  }) as { message?: { content?: string }; error?: string };
  if (result.error) throw new Error(`Local model: ${result.error}`);
  const reply = result.message?.content?.trim();
  if (!reply) throw new Error("Local model returned an empty response.");
  return { provider, model, reply: redactSecrets(reply) };
}
