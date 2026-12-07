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

## Kalshi scan wiring

Hourly crypto markets (`KXBTCD`, `KXETHD`, `KXSOLD`) are priced from the forecast in the same edge check the scan, the Money Bot suggestions and the order gate (`serverFairFor` and `serverEdgeFor`) all use (`server/crypto-fair.ts`). There is no flat fallback for these markets. 15-minute crypto markets keep the flat lognormal model. HYPE has no Kalshi series, so it is forecast but not traded.

- The scan makes sure this ET hour's forecast exists (idempotent), then prices only markets that close at the forecast's :00 ET target. A market that closes later is not priced and the scan reports how many.
- Fair value: P(close above strike) = Φ((ln(spot/strike) + forecast expected return × share of horizon left) / (forecast 1-sigma half-width × √share of horizon left)). Spot is the live Kraken price, so the part of the hour already traded is observed, not forecast.
- Variants: Kraken and Coinbase spot × sigma at 0.8, 1.0 and 1.25. The YES fair value is the worst case. The NO fair value is one minus the highest variant. Every variant must clear the edge bar for a PASS.
- Fees are in the edge (`ceil(0.07 × C × P × (1−P))`). Quarter-Kelly sizing, the 5% cap under 25¢, the weather block and the duplicate-position block are unchanged.
- No minimum stake: the floor list now includes $0 and the default is $0. A pick that sizes to 0 contracts is WATCH, never PASS.

## Calibration (live Kraken backtest, 2026-12-07)

The model was replayed over the last 660 completed hourly candles per asset, using each hour's open as the start price.

| Asset | Close inside the stated ~1-sigma range | Direction hit when UP/DOWN was called |
| --- | --- | --- |
| BTC | 81.7% | 41.9% (136 calls) |
| ETH | 82.7% | 46.9% (113 calls) |
| SOL | 82.0% | 43.8% (146 calls) |
| HYPE | 81.1% | 42.6% (148 calls) |

Two consequences. The stated "~1-sigma" band covers about 82% of closes, so it is about 1.3 sigma wide; the 0.8 sigma variant is the calibrated one and is why it must clear the edge bar. And the directional drift shows no skill in this window (under 50% on called directions), so an edge that exists only because of the forecast's drift should be treated as unproven.
