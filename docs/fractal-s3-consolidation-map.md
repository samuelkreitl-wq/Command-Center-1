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
| `Command-Center-1` | Audited `money-os-desk/src/lib/{desk,signal-lock,journal,paper,hard-stop,kalshi}.ts`: immutable first-write signal lock, paper-only trades, localStorage journals, a 15-minute miss cooldown, and evidence counted from settled directional locks | BTC15 decision, paper execution, risk, settlement, and evidence domain | Source remains intact; replace localStorage as system of record with owner-scoped PostgreSQL events and projections |
| `kalshi_btc15m_bot` | Audited `packages/decision/{decide,momentum,amend}.py`, tests, and `docs/decision-package.md`: live data required, BTC-vs-strike sets the side, momentum only tags evidence, and a per-window one-amend guard | Deterministic BTC15 decision adapter; current ledger ports the side/momentum rule and preserves full input/evidence provenance | Keep strategy computation outside AI; one-amend mechanics remain source-only until a separately reviewed execution flow exists |
| Other accessible GitHub repositories | Inventory metadata has been discoverable, but no content merge has been approved or performed | Source catalog, then individual review by domain | Keep as discovered/pending until audited and mapped |

The repository inventory is available through the Command Center consolidation screen. Discovery reads source metadata only and never writes to GitHub.

## Important implementation boundaries

- The current Command Center's original module records are generic workspace items, not migrated application databases.
- GitHub discovery is read-only. Audit states and target-area mappings live in the Command Center database; they do not move source files.
- The Superhuman MCP connection is available to the agent, but MCP tools are not callable from the app server. The app must show that boundary rather than imply an in-app mail client is already active.
- Browser, Desktop, Terminal, AI Hub, and AI Fetcher remain capability adapters until a secure runtime is implemented. The web app must not expose arbitrary shell execution or fabricate connected-provider results.
- The BTC15 records share owner-scoped trade identities, an append-only event trail, a once-per-market settlement record, and a derived 20-settled-market evidence count in the existing PostgreSQL database.
- The API runs a 60-second public Kalshi market poller for unsettled KXBTC15M tickers. It consumes settled market outcomes and does not place live orders; paper execution is the only execution flow in this port.

## Safe consolidation sequence

1. Discover sources and record provenance.
2. Audit tree, history, configuration, data stores, and integrations.
3. Mark reviewed sources and map each capability to an existing Command Center module or a new adapter.
4. Port a minimal, testable capability into the existing app while retaining the upstream source and history.
5. Verify data ownership, event logging, rollback path, and duplicate behavior before any future archive or retirement decision.

There is deliberately no delete, overwrite, or source-replacement action in the current workflow.

## BTC15 ledger mapping

| Source behavior | Shared Command Center record |
| --- | --- |
| Strike-vs-price decision and momentum tag | `btc15_trades` projection plus immutable `decision` event; computation is deterministic and rejects non-KXBTC15M markets |
| Paper trade fill | Same `tradeId` projection plus `execution` event; side, integer quantity, cents, fees, and source provenance are retained |
| Per-trade hard-stop / max-adverse observation | `hard-stop` and `max-adverse` events; the trade projection keeps the first stop time and greatest adverse value |
| Market settlement | Public poller or authenticated settlement ingestion inserts one `btc15_market_settlements` row per owner and market; it applies to matching trade identities once |
| Realized P&L and decision hit | Calculated in integer cents from entry, quantity, fees, and settlement payout; no AI or client-supplied P&L |
| Twenty-market evidence | Count distinct settled directional-decision markets; pending decisions and zero-evidence reasons are returned with the ledger snapshot |

The source workspaces were read-only during this audit. The `Command-Center-1` money desk is not checked out in this workspace, and neither upstream repository was edited or retired.
