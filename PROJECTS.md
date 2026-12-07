# Project registry

Command-Center-1 is the Command Center. AlfonzoCore (`samuelkreitl-wq/AlfonzoCore`) is the untouched backup. Its `PROJECTS.md` called that repo the Command Center. This file is the merged registry. Code for the kernel is in [`alfonzo/`](./alfonzo/).

Replit is an organ. It is not a second Command Center. No Replit App URL is on file. Do not invent one.

## Command Center

| Surface | Role | Status |
| --- | --- | --- |
| Command-Center-1 GitHub | Canonical Command Center | Live — samuelkreitl-wq/Command-Center-1 |
| `alfonzo/` in this repo | Control-plane kernel | Live in this tree |
| AlfonzoCore GitHub | Backup architecture | Live and untouched — samuelkreitl-wq/AlfonzoCore |
| Vercel `alfonzo-core` | Old published skin | Still linked to AlfonzoCore. This change does not retarget or deploy it. |
| Onspace | Alternate builder | https://onspace.ai |
| Replit Command Center | Builder organ | **Needs URL** |

## Intelligence

| Surface | Role |
| --- | --- |
| Sophia Notion instructions | Intelligence spec. Pointer only. |
| Transformation Engine DB | Living memory of change. Not copied into this repo. |
| Sophia Daily Review 09:00 ET | Spiral on people |
| Sophia Kalshi Review 09:15 ET | Spiral on the bot |

## Trading

| Surface | Role |
| --- | --- |
| Money OS desk in this repo | Kalshi paper desk and Money Bot. The command router does not place an order. |
| BTC 15M desk | Change arc for the bot. Rules stay the ones already in `money-os-desk/`. |
| Webull | Ground — holdings. Not connected. |
| Daily Stock Tracker | Ground — TSLA NVDA PLTR BTC ETH. Not connected. |

## Forecasting

| Surface | Role |
| --- | --- |
| Forecaster module in this repo | Hourly BTC, ETH, SOL and HYPE close forecast from Kraken public data, scored against the completed candle. Forecasting only. It cannot place an order and needs no key. Code: [`server/forecaster.ts`](./server/forecaster.ts), routes `GET /api/forecaster/latest` and `GET /api/forecaster/history`, panel `Forecaster` in the desk. Hourly Kalshi crypto markets are priced from it in the scan and the order gate. Docs: [docs/forecaster.md](./docs/forecaster.md). |
| `samuelkreitl-wq/crypto-hourly-forecaster` | **Disabled by GitHub on 2026-11-23 (terms of service).** Original home of the forecaster and its GitHub Actions cron. Do not rely on it. This module replaces it and runs on the server's in-process scheduler, not on a GitHub Actions cron. |

## Other surfaces

| Surface | Domain |
| --- | --- |
| Album Vol.03 / Fonzie / Ableton | Music |
| Children's books / Shopify / Artlist | Art |
| Language Practice automation | Evolution |
| Daily Planner / Task Extractor / Weekly Review | Practicality |
| Meal Planner | Ground |

Underdog, Fliff, Rebet, Doghouse Casino, and DraftKings stay out of this desk. See [docs/consolidation-migration-plan.md](./docs/consolidation-migration-plan.md).

## Routing rule

Intent → remember → classify domain → pick organ.

- Trade / Kalshi → Finance card. The label does not send an order. Polymarket stays manual review.
- Build / ship / Replit / Vercel → Coding card. The label does not deploy.
- Song / stems → Music card
- Teach / change / emotion → Sophia + Transformation Engine
- "Ableton stuff" → memory retrieve, do not start a new subject

## Blink

The client reads `VITE_BLINK_PROJECT_ID` and `VITE_BLINK_PUBLISHABLE_KEY` from the environment. Both empty means Blink is not configured. Values stay in the central env store. This file has no key.
