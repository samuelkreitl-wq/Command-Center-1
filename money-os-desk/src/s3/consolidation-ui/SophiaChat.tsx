import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { SophiaMessage, SophiaProvider, SophiaProviderStatus } from "../../../../server/sophia-chat";
import { deskAuthHeaders } from "../../lib/desk-auth";

type ProviderReply = {
  name: string;
  kernel: string;
  decisionFramework: string;
  providers: SophiaProviderStatus[];
};

type ChatReply = { provider: SophiaProvider; model: string; reply: string; error?: string };

export function SophiaChat() {
  const [providers, setProviders] = useState<SophiaProviderStatus[]>([]);
  const [provider, setProvider] = useState<SophiaProvider>("grok");
  const [messages, setMessages] = useState<SophiaMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshProviders = useCallback(async () => {
    setStatusLoading(true);
    try {
      const response = await fetch("/api/desk/sophia/status", { cache: "no-store", headers: deskAuthHeaders() });
      const data = await response.json() as ProviderReply & { error?: string };
      if (!response.ok) throw new Error(data.error || `Status request failed (HTTP ${response.status}).`);
      setProviders(data.providers);
      setProvider((current) => {
        const currentReady = data.providers.some((item) => item.id === current && item.available);
        if (currentReady) return current;
        return data.providers.find((item) => item.available)?.id ?? current;
      });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => { void refreshProviders(); }, [refreshProviders]);

  const selected = useMemo(() => providers.find((item) => item.id === provider), [providers, provider]);
  const anyAvailable = providers.some((item) => item.available);

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || loading || !selected?.available) return;
    const next: SophiaMessage[] = [...messages, { role: "user" as const, content: text }].slice(-20);
    setMessages(next);
    setDraft("");
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/desk/sophia/chat", {
        method: "POST",
        headers: deskAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ provider, messages: next }),
      });
      const data = await response.json() as ChatReply;
      if (!response.ok) throw new Error(data.error || `Chat request failed (HTTP ${response.status}).`);
      setMessages((current) => [...current, { role: "assistant" as const, content: data.reply }].slice(-20));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="ccw-panel ccw-sophia" aria-label="Sophia assistant">
      <div className="ccw-panel-head">
        <div>
          <div className="ccw-eyebrow">Command Center assistant</div>
          <h2>Chat with Sophia</h2>
          <p className="ccw-sophia-subtitle">Sophia is the assistant · AlfonzoCore is the kernel · ACE is the decision framework</p>
        </div>
        <button type="button" className="ccw-button ccw-compact" onClick={() => void refreshProviders()} disabled={statusLoading}>
          {statusLoading ? "Checking…" : "Check models"}
        </button>
      </div>
      <div className="ccw-panel-body">
        <div className="ccw-sophia-providers" aria-label="Available models">
          {providers.map((item) => (
            <button
              type="button"
              key={item.id}
              className="ccw-sophia-provider"
              data-selected={provider === item.id}
              data-available={item.available}
              onClick={() => item.available && setProvider(item.id)}
              disabled={!item.available || loading}
              aria-pressed={provider === item.id}
              aria-label={`${item.name}: ${item.available ? "available" : "unavailable"}. ${item.detail}`}
            >
              <strong>{item.name}</strong>
              <span data-state={item.available ? "available" : "unavailable"}>{item.available ? `Ready · ${item.model}` : "Unavailable"}</span>
              <small>{item.detail}</small>
            </button>
          ))}
          {providers.length === 0 && <p className="ccw-helper">Checking model providers…</p>}
        </div>

        {!anyAvailable && providers.length > 0 && (
          <div className="ccw-forecast-warning" role="status">
            <strong>No chat model is ready yet.</strong>
            <span>Grok needs XAI_API_KEY in Replit Secrets. Local chat needs Ollama installed and running in the same server environment. No model is included with this app.</span>
          </div>
        )}

        <div className="ccw-sophia-boundary">
          Sophia can discuss and help reason through your requests, but this chat has no browser, terminal, or trading tools. It cannot execute actions. Conversations are sent to the selected provider and are not saved by the server.
        </div>

        {error && <div className="ccw-error" role="alert">{error}</div>}
        <div className="ccw-sophia-log" role="log" aria-label="Sophia conversation" aria-live="polite">
          {messages.length === 0 && <p className="ccw-helper">Start a conversation with Sophia. Choose a ready model above first.</p>}
          {messages.map((message, index) => (
            <article key={index} data-role={message.role}>
              <strong>{message.role === "user" ? "You" : "Sophia"}</strong>
              <p>{message.content}</p>
            </article>
          ))}
          {loading && <article data-role="assistant"><strong>Sophia</strong><p>Thinking…</p></article>}
        </div>
        <form className="ccw-sophia-form" onSubmit={(event) => void send(event)}>
          <label className="ccw-eyebrow" htmlFor="ccw-sophia-message">Message Sophia · {selected?.name ?? "no model selected"}</label>
          <div className="ccw-sophia-compose">
            <textarea
              id="ccw-sophia-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={selected?.available ? "What would you like help thinking through?" : "Configure a model provider to start chatting."}
              maxLength={8_000}
              disabled={loading || !selected?.available}
              rows={3}
            />
            <button type="submit" className="ccw-button ccw-button-primary" disabled={loading || !draft.trim() || !selected?.available}>
              {loading ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
