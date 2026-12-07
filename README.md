# Sophia Command Center

The existing Command Center workspace for Money Bot, the BTC 15-minute desk, sports arbitrage, Sophia, and gated order placement.

The BTC 15-minute rules and the paper desk live in [`money-os-desk/`](./money-os-desk/). The standing rules for picks are in [`docs/MONEY_DESK_PLAYBOOK.md`](./docs/MONEY_DESK_PLAYBOOK.md) (v1.4).

## Run

```bash
npm install
npm run dev
```

The process listens on `0.0.0.0:5000`. The hourly scanner is an in-process timer. `.replit` starts `npm run dev`. Samuel chooses the host. `GET /api/desk/health` reports the last scan age and is stale after 70 minutes. It serves the desk and runs the hourly scan on the hour in America/New_York, and once at boot if the last scan is older than 55 minutes. `npm start` serves the production build from `dist/` after `npm run build`. `npm test` runs the unit tests. `npm run scan` runs one live scan and prints a summary.

Paper trades stay in the browser. A live Kalshi order is sent only from Place bet, after that exact trade is confirmed and the approval password matches.

## Environment variables

Read from the environment. Do not commit values. Names:

| Name | Used for |
| --- | --- |
| `KALSHI_API_KEY_ID` | Kalshi access key id. Required to place an order or read shard cash. |
| `KALSHI_PRIVATE_KEY_PEM` | PEM private key for RSA-PSS SHA-256 signing. Required to place an order. |
| `MONEY_DESK_APPROVAL_PASSWORD` | Approval password. Compared in constant time. Missing or wrong rejects the order. |
| `XAI_API_KEY` | xAI chat completions. The assistant shows a needs-key state without it. |
| `XAI_MODEL` | Optional model name. Defaults to `grok-4`. |
| `SOPHIA_LOCAL_BASE_URL` | Optional loopback Ollama URL for Sophia chat. Defaults to `http://127.0.0.1:11434`; Ollama must run in the same server environment. |
| `SOPHIA_LOCAL_MODEL` | Optional installed Ollama model name. Defaults to `llama3.2`. |
| `ODDS_API_KEY` | The Odds API. Sports arbitrage shows a needs-key state without it. |
| `WEATHER_COMPANY_API_KEY` | Optional Weather Company daily forecast. Without it that source is marked unreachable. |
| `MONEY_DESK_ASSUMED_BANKROLL` | Optional dollars used only to illustrate quarter Kelly when shard cash cannot be read. |
| `MONEY_DESK_DATA_DIR` | Optional directory for the pick log and the order log. |
| `KALSHI_API_BASE` | Optional API origin override. |
| `MONEYBOT_SETTINGS_PATH` | Optional path for the Money Bot runtime settings file. Defaults to `/home/box/shared/money-desk/config/runtime_settings.json` when that directory exists, otherwise `data/runtime_settings.json`. |
| `MONEYBOT_MIN_STAKE_USD` | Optional Quarter-Kelly stake floor override. Used only when it is one of 1, 5, 10, 15, 20, or 25. |
| `MONEYBOT_SCANS_DIR` | Optional directory of money-bot scan JSON. Defaults to `/home/box/shared/money-desk/moneybot/data/scans` when that directory exists, otherwise `data/moneybot/scans`. |
| `MONEYBOT_DRY_RUN_LOG` | Optional JSONL file for simulated dry-run records. Defaults beside the scans directory. |
| `VITE_BLINK_PROJECT_ID` | Blink project id. The command center reports Blink as not configured when this is empty. |
| `VITE_BLINK_PUBLISHABLE_KEY` | Blink publishable key. Read from the environment only. Never committed. |
| `DESK_API_TOKEN` | Bearer token for desk and Money Bot routes. GET `/api/desk/status` stays open. |
| `CLERK_SECRET_KEY` | Verifies a Clerk session. Used with `CLERK_OWNER_USER_ID`. |
| `CLERK_OWNER_USER_ID` | Only this Clerk user is treated as the owner. |
| `WEATHER_BLOCKED` | Weather scans stay off unless this is `false`, `0`, or `off`. |
| `AI_PROVIDER` | `xai` (default), `openai`, `anthropic`, `gemini`, or `local`. |

A template with empty values is in [`.env.example`](./.env.example). The real `.env` is gitignored. Nothing in this repo places an order on its own: the hourly job and the assistant cannot call the order endpoint.

## Money Bot

The Money Bot section shows live status, recent dry-run activity, and the one-tap Quarter-Kelly stake floor (`$1`, `$5`, `$10`, `$15`, `$20`, `$25`, default `$1`). Picks under that floor are skipped. The stake is not raised to the floor.

Hourly forecast picks and the any-market selector read the latest scan file. A missing scan shows no picks and an explicit unavailable state; sample rows exist only in test fixtures, never as production results. Kalshi placement from this section records a dry run and does not send an order. Polymarket auto-execution is parked: those markets stay on screen with price, spread, edge, warnings, and a link, badged **Manual Review Only — Auto-Execution Parked**. Scanning uses public keyless endpoints only. No Polymarket API key is required or requested. A pick with a missing or empty `clob_token_ids` list stays on screen as scan-only. Samuel places Polymarket trades himself. The server rejects Polymarket auto-placement.

## Command plane

The Alfonzo kernel lives in [`alfonzo/`](./alfonzo/). The Command section classifies a request and shows the merged project registry. A classification does not place an order, deploy, or delete a file. Blink starts only when `VITE_BLINK_PROJECT_ID` and `VITE_BLINK_PUBLISHABLE_KEY` are set in the environment. The AlfonzoCore GitHub repo is the untouched backup. The registry is [PROJECTS.md](./PROJECTS.md).

## Architectural recommendation

AlfonzoCore's control plane is now this repo's `alfonzo/` module. The earlier written plan is [docs/alfonzocore-migration-plan.md](./docs/alfonzocore-migration-plan.md). A separate written recommendation for Underdog, Fliff, Rebet, Doghouse Casino, DraftKings, and Polymarket is in [docs/consolidation-migration-plan.md](./docs/consolidation-migration-plan.md). Those betting apps are not added to this desk.

## Replit

`.replit` runs `npm run dev`, which keeps the Node process up so the hourly scanner runs on a Reserved VM. This change does not deploy.
