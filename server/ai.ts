import { fetchJson } from "./net.js";

export const AI_PROVIDERS = ["xai", "openai", "anthropic", "gemini", "local"] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

type ChatAdapter = {
  name: AiProviderName;
  configured: (env: Record<string, string | undefined>) => boolean;
  complete: (env: Record<string, string | undefined>, messages: ChatTurn[]) => Promise<string>;
};

export function selectedProvider(env: Record<string, string | undefined>): AiProviderName {
  const raw = (env.AI_PROVIDER || "xai").trim().toLowerCase();
  return (AI_PROVIDERS as readonly string[]).includes(raw) ? raw as AiProviderName : "xai";
}

function keyFor(env: Record<string, string | undefined>, name: AiProviderName): string {
  if (name === "openai") return env.OPENAI_API_KEY?.trim() || "";
  if (name === "anthropic") return env.ANTHROPIC_API_KEY?.trim() || "";
  if (name === "gemini") return env.GEMINI_API_KEY?.trim() || "";
  if (name === "local") return "local";
  return env.XAI_API_KEY?.trim() || "";
}

const openaiStyle = (url: string, model: string, keyName: "xai" | "openai"): ChatAdapter["complete"] => {
  return async (env, messages) => {
    const data = (await fetchJson(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${keyFor(env, keyName)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.AI_MODEL || env.XAI_MODEL || model,
        temperature: 0.2,
        messages,
      }),
    }, env)) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || "The model returned an empty reply.";
  };
};

const adapters: Record<AiProviderName, ChatAdapter> = {
  xai: {
    name: "xai",
    configured: (env) => Boolean(keyFor(env, "xai")),
    complete: openaiStyle("https://api.x.ai/v1/chat/completions", "grok-4", "xai"),
  },
  openai: {
    name: "openai",
    configured: (env) => Boolean(keyFor(env, "openai")),
    complete: openaiStyle("https://api.openai.com/v1/chat/completions", "gpt-4o-mini", "openai"),
  },
  anthropic: {
    name: "anthropic",
    configured: (env) => Boolean(keyFor(env, "anthropic")),
    complete: async (env, messages) => {
      const system = messages.filter((row) => row.role === "system").map((row) => row.content).join("\n");
      const rest = messages.filter((row) => row.role !== "system");
      const data = (await fetchJson("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": keyFor(env, "anthropic"),
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: env.AI_MODEL || "claude-sonnet-4-5",
          max_tokens: 1200,
          temperature: 0.2,
          system,
          messages: rest.map((row) => ({ role: row.role, content: row.content })),
        }),
      }, env)) as { content?: Array<{ text?: string }> };
      return data.content?.map((part) => part.text || "").join("").trim() || "The model returned an empty reply.";
    },
  },
  gemini: {
    name: "gemini",
    configured: (env) => Boolean(keyFor(env, "gemini")),
    complete: async (env, messages) => {
      const model = env.AI_MODEL || "gemini-2.0-flash";
      const system = messages.filter((row) => row.role === "system").map((row) => row.content).join("\n");
      const contents = messages.filter((row) => row.role !== "system").map((row) => ({
        role: row.role === "assistant" ? "model" : "user",
        parts: [{ text: row.content }],
      }));
      const data = (await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "x-goog-api-key": keyFor(env, "gemini"), "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents }),
        },
        env,
      )) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
      return text || "The model returned an empty reply.";
    },
  },
  local: {
    name: "local",
    configured: (env) => Boolean(env.AI_BASE_URL?.trim()),
    complete: async (env, messages) => {
      const base = env.AI_BASE_URL?.trim() || "";
      const data = (await fetchJson(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.AI_MODEL || "local",
          temperature: 0.2,
          messages,
        }),
      }, env)) as { choices?: Array<{ message?: { content?: string } }> };
      return data.choices?.[0]?.message?.content?.trim() || "The local model returned an empty reply.";
    },
  },
};

export function chatAdapter(env: Record<string, string | undefined>): ChatAdapter {
  return adapters[selectedProvider(env)];
}

export function providerNeedsKey(env: Record<string, string | undefined>): boolean {
  return !chatAdapter(env).configured(env);
}
