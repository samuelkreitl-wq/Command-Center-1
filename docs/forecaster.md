# Hourly crypto forecaster

Forecasting and measurement only. Public Kraken market data, no API keys, no orders. Ported from the original `samuelkreitl-wq/crypto-hourly-forecaster` (disabled by GitHub on 2026-11-23). The model is the same transparent heuristic, `heuristic-v1`, and a test checks the port against the original Python output on the same candles. It is not financial advice.

## What it does

Each ET hour, for BTC (`XBTUSD`), ETH (`ETHUSD`), SOL (`SOLUSD`) and HYPE (`HYPEUSD`):

1. Scores any earlier forecast whose hour has ended, against that hour's completed Kraken candle close. Missed scoring is caught up on the next run.
2. Logs any of the past 48 hours with no forecast as a `missed_run` gap.
3. Forecasts the close at the next :00 ET: start price (Kraken spot), predicted close, a ~1-sigma range, UP/DOWN/SIDEWAYS, confidence and the main factors.
4. If an asset's feed fails or is stale, logs a gap for that asset only and still forecasts the others. It never fills in a number it could not fetch.

One forecast exists per asset and ET hour. Re-runs skip the duplicate.

## Where it runs

In the server's own scheduler (`server/forecaster-routes.ts`, `startForecasterScheduler`): at each :00 ET after a 20 second settle, once 5 seconds after boot to catch up, and one retry ten minutes later if the run had a gap or error. There is no GitHub Actions workflow. If the host sleeps, hours are missed and logged as gaps.

## Storage

Append-only JSONL under `FORECASTER_DATA_DIR`, default `<MONEY_DESK_DATA_DIR or data/money-desk>/forecaster/`: `forecasts/`, `actuals/`, `scores/` (one file per asset), plus `scheduler_runs.jsonl` and `gaps.jsonl`. The `data/` folder is git-ignored. Rows are only appended.

## Routes (read-only, same desk auth as the other routes)

- `GET /api/forecaster/latest` — latest forecast, latest score and 24h/7d/30d metrics per asset, plus the last run.
- `GET /api/forecaster/history?asset=BTC&limit=48` — newest first, each forecast joined to its score when scored.

Any other method gets 405.

## Run it once by hand

`npm run forecast` fetches live Kraken data, writes the forecasts and prints them.
