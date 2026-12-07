# Sophia chat

The Command Center assistant is named **Sophia**. **AlfonzoCore** is the kernel/architecture name; **ACE** is the decision framework, not an AI model.

Open the **Sophia** utility in the Command Center, or use **Money Bot → Sophia chat**. This is a text chat adapter, not an autonomous agent: it has no browser, terminal, files, order API, or tool execution. It cannot place or modify trades.

## Providers

The chat can use either provider, selected in the UI:

- **Grok:** the existing xAI service. Configure `XAI_API_KEY` through Replit Secrets. `XAI_MODEL` is optional and defaults to `grok-4`. The request and conversation messages go to xAI.
- **Local model:** Ollama's local `/api/chat` endpoint. Set `SOPHIA_LOCAL_BASE_URL` (defaults to `http://127.0.0.1:11434`) and `SOPHIA_LOCAL_MODEL` (defaults to `llama3.2`). Ollama and the named model must be installed and running in the same server environment as this app. This app does not install a model or start Ollama.

Local URLs are restricted to `localhost`, `127.0.0.1`, or `::1`; the chat endpoint cannot be used to make arbitrary requests to other hosts. In Replit, `localhost` is the app's server environment, not the user's phone or computer. A local model running on a separate computer is not connected by this setting.

`GET /api/desk/sophia/status` returns provider availability and model names only; it never returns credentials. The panel checks Ollama and confirms the selected model is installed. When neither provider is ready, the panel shows what is missing and disables sending. As verified on Dec 5, 2026, Grok was not configured and no Ollama service was running in this server environment, so neither provider was available at that time.

## Conversation and safety

`POST /api/desk/sophia/chat` accepts one provider and up to 20 recent `user` / `assistant` messages. The server validates roles, bounds message sizes, removes credential-like text, and sends the conversation only to the selected provider. It does not write chat text to the server, event log, or database. The transcript currently lives only in the open Sophia panel and is not retained across a page change or reload.

The system prompt makes the naming explicit and tells the model to distinguish facts from assumptions, say when data is missing, and never claim it executed an action. These instructions are not a substitute for security controls: the model has no action tools in this chat.
