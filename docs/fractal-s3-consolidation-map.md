# Fractal S3 consolidation map

## Canonical destination

Keep the existing `$3 Command Center` web artifact as the only operating surface. It already owns the Clerk login, shared navigation, Express API, generated API client, and PostgreSQL connection. Source repositories remain intact; consolidation is additive and provenance-aware.

## Fractal hierarchy

| Layer | Responsibility |
| --- | --- |
| S3 / Source 0 | Root intent, provenance, durable context, and system baselines |
| Fonzie | Creative intelligence and generative exploration |
| Alfonzo | Architecture, capability selection, and orchestration |
| Sofia | Operating and execution layer; actions require observability and safe gates |

Memory and append-only activity are foundational platform services. AI providers are optional adapters and are not part of deterministic money or safety-critical paths.

## Audited source mapping

| Source | Audited functionality | Destination mapping | Preservation rule |
| --- | --- | --- | --- |
| Existing Replit `$3 Command Center` | Current authenticated React/Vite app, shared Express API, generated OpenAPI clients, PostgreSQL | Canonical shell and system of record | Extend in place; do not create a second app |
| `AlfonzoCore` | S3 operating model, project registry, Alfonzo command planner, command-center interface, BTC15 architecture blueprint | S3 principles, Alfonzo orchestration, provenance, and future capability adapters | Keep the source repository; port only reviewed features that fit existing contracts |
| `alfonzcore` | Closely related implementation with substantially overlapping file structure | Duplicate-source comparison against `AlfonzoCore` | Do not choose by name alone; retain both until branch/history and unique assets are compared |
| `Command-Center-1` | Money OS desk modules for public Kraken/Kalshi data, deterministic signal lock, paper trades, hard-stop, localStorage journal, and a derived settled-lock evidence count | BTC15 capability and trade/decision domain model | Adapt persistence to the shared database; do not copy its localStorage behavior as the system of record |
| `kalshi_btc15m_bot` | Small deterministic decision package, momentum evidence, one-amend guard, and unit tests | Candidate deterministic BTC15 decision adapter | Keep strategy computation separate from AI; audit execution and settlement before claiming a live bot |
| Other accessible GitHub repositories | Inventory metadata has been discoverable, but no content merge has been approved or performed | Source catalog, then individual review by domain | Keep as discovered/pending until audited and mapped |

The repository inventory is available through the Command Center consolidation screen. Discovery reads source metadata only and never writes to GitHub.

## Important implementation boundaries

- The current Command Center's original module records are generic workspace items, not migrated application databases.
- GitHub discovery is read-only. Audit states and target-area mappings live in the Command Center database; they do not move source files.
- The Superhuman MCP connection is available to the agent, but MCP tools are not callable from the app server. The app must show that boundary rather than imply an in-app mail client is already active.
- Browser, Desktop, Terminal, AI Hub, and AI Fetcher remain capability adapters until a secure runtime is implemented. The web app must not expose arbitrary shell execution or fabricate connected-provider results.
- The BTC15 source modules are valuable but have distinct persistence assumptions. Trade, decision, settlement, risk, and evidence records need explicit shared schemas before that logic is ported.

## Safe consolidation sequence

1. Discover sources and record provenance.
2. Audit tree, history, configuration, data stores, and integrations.
3. Mark reviewed sources and map each capability to an existing Command Center module or a new adapter.
4. Port a minimal, testable capability into the existing app while retaining the upstream source and history.
5. Verify data ownership, event logging, rollback path, and duplicate behavior before any future archive or retirement decision.

There is deliberately no delete, overwrite, or source-replacement action in the current workflow.
