# Crash and recovery early warning (Money Bot)

A read-only BTC market monitor inside the Command Center's Money Bot group. It cannot place, change or cancel orders, does not touch order execution, and needs no API keys or paid services.

## What it watches

| Signal | Source (free, public) | Notes |
|---|---|---|
| Price shocks (1h, 4h, 24h), relative volume | Coinbase BTC-USD hourly candles; Kraken XBT/USD as fallback and spot cross-check | 4h shock is also measured against the past 7 days' volatility (z-score). |
| Liquidity / spread | Coinbase level-1 book (spread); Kraken order book (depth within ±1%) | Depth needs 12 of this monitor's own snapshots in the past 24h before it is compared. |
| Volatility jump | Deribit BTC DVOL (hourly) | |
| Open interest, funding | OKX BTC-USDT-SWAP | One venue. Binance (HTTP 451) and Bybit (HTTP 403) are blocked from this server. |
| Liquidations | OKX published liquidation orders, last 60 min, up to 8 pages | OKX only, not market-wide; marked partial if the page cap is reached. |
| Headlines | RSS: Cointelegraph, The Block, Decrypt, CoinDesk; primary: Federal Reserve press releases, SEC press releases | Keyword matches on titles, deduplicated by normalized title. Not verified facts. CoinDesk often returns HTTP 429 and then backs off. |
| ETF flows | Farside all-data table | Currently blocked (HTTP 403 / bot-protection page). Shown as unavailable; never counted. |
| Sentiment | alternative.me Crypto Fear & Greed | Extreme greed adds crash points; extreme fear is context for recovery only. |

Every source records the URL, when it was attempted, when data was fetched, the timestamp of the newest data point, its age and a status (`ok`, `stale`, `rate-limited`, `error`, `blocked`). Each source has a minimum refetch interval; HTTP 429 doubles a backoff up to 60 minutes. A missing or stale input is shown as **unavailable** and contributes nothing; the number of available inputs is shown next to the score. If no price is available the state is **Unknown**, not Normal.

## States

Crash score: heuristic points 0–100 from the rules listed in the panel (each rule shows its threshold, value and points). It is **not a probability** and has not been calibrated.

- **Crash-risk watch**: score ≥ 30.
- **Crash warning**: score ≥ 60; stays until the score falls below 45.
- After a crash state, crash-risk watch is kept while the score is ≥ 20 or for 3 hours after the last score ≥ 30 (prevents flicker).
- **Recovery watch**: within 7 days of the last crash state once the above clears. Recovery score (also heuristic): higher low after the crash low, higher high, reclaim of a broken level on a 4h close, DVOL easing, leverage reset, selling volume normal, recovery headlines, extreme fear.
- Levels: 4h swing highs to reclaim, broken pre-episode swing lows, the breakdown level (72h low before the episode), nearest swing low and the crash low to retest.
- **$65,000 recovery target (user-set)**: distance from price, progress from the crash low, highest price since the low. It is a tracking line, not a forecast.

An alert is recorded when the state escalates (normal → watch → warning) or when a crash episode turns into recovery watch. Outcomes are recorded later, append-only:
- crash alerts at 24h and 72h: *confirmed* (fell ≥5% further), *partial* (3–5%), *false alarm* (<3%);
- recovery alerts at 72h: *failed* (new low under the crash low), *held* (no new low and ≥3% gain), *inconclusive*;
- *insufficient data* when fewer than 90% of the hourly candles in the window are available.

## Storage

`data/money-desk/early-warning/` (or `$MONEY_DESK_DATA_DIR/early-warning/`), git-ignored:

- `snapshots/YYYY-MM-DD.jsonl` — append-only, one full assessment plus source provenance per check
- `runs.jsonl` — append-only, every attempt with success/failure, error and duration
- `alerts.jsonl`, `outcomes.jsonl`, `headlines.jsonl` — append-only
- `memory.json` — current episode state (derived; overwritten)
- `backtest.json` — latest backtest report (overwritten)

## Schedule, heartbeat and availability

The server starts the monitor on boot (`npm run dev` or `npm start`): one check 5 seconds after start, then every 5 minutes on the clock (:00, :05, …). Runs never overlap. The monitor runs **only while the server process is running**. On the free Replit development preview the server stops after about 10 idle minutes, so checks pause then; every pause shows up as an uptime gap. This is not a 24/7 service.

`GET /api/desk/early-warning` (read-only; never fetches market data or triggers a check) returns the latest assessment, last successful check, consecutive failures, gaps longer than 12 minutes, the last 48h of states, warning history with outcomes, sources and the backtest summary. Heartbeat alerts are raised when there has been no successful check for more than 15 minutes, two or more checks in a row failed, the monitor isn't running in this process, or price data is unavailable.

Commands:

```
npm run early-warning:check      # one live check, same code as the monitor
npm run early-warning:backtest   # no-lookahead replay; writes docs/EARLY_WARNING_BACKTEST.md
```

### Free scheduler option (documented, not enabled)

If you want checks while the Replit server is asleep, a free option is a GitHub Actions scheduled workflow in a repository you control. It is **not set up** here. Limits: GitHub's minimum cron interval is 5 minutes and scheduled runs are often delayed by several minutes or skipped under load; scheduled workflows are disabled after 60 days without repository activity; files written on the runner disappear unless committed or uploaded as artifacts. A sketch:

```yaml
# .github/workflows/early-warning.yml  (example only; not added to this project)
on:
  schedule: [{ cron: "*/5 * * * *" }]
  workflow_dispatch: {}
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci
      - run: MONEY_DESK_DATA_DIR=$PWD/ew-data npm run early-warning:check
      - uses: actions/upload-artifact@v4
        with: { name: early-warning-${{ github.run_id }}, path: ew-data/early-warning }
```

That runner would keep separate records from this server; merging them is not built.

## Known limits

- ETF flows: blocked. Binance and Bybit derivatives data: blocked. CoinDesk RSS: frequently rate-limited.
- Liquidations, order book and headlines have no free history, so the backtest cannot score them.
- Headlines in the feeds lagged the Dec 3 2026 drop (earliest crash headline seen 10:12 UTC, after the break began).
- Thresholds were chosen by hand and checked against six periods; see `docs/EARLY_WARNING_BACKTEST.md`. That is not enough to calibrate a probability.
