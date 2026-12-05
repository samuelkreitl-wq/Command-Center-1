# Early-warning backtest

Generated 2026-12-05 11:03 UTC by `npm run early-warning:backtest`. This file is overwritten on each run.

**What this is.** An hourly replay of the same scoring rules the live monitor uses, fed only data that existed at each hour (closed candles; DVOL at bar close; open interest one hour after its bucket; funding at its funding time; Fear & Greed only after its day ended).

**What this is not.** The scores are heuristic points (0–100), not probabilities. Six periods are far too few to calibrate anything, so no hit rate here should be read as a probability. Liquidations, the order book, headlines and ETF flows have no free history, so they are unavailable in every replayed hour: the live monitor can score up to 35 points more than the replay.

Outcome rules: a crash alert is *confirmed* if BTC fell a further 5% or more below the alert price within the horizon, *partial* for 3–5%, otherwise a *false alarm*. A recovery-watch alert *failed* if price made a new low under the crash low within 72h, *held* if it did not and gained at least 3%, otherwise *inconclusive*.

## Summary

- Crash-side alerts across all periods: 22
- Scored at 24h: 19; false alarms at 24h: 6 (32% of scored, small sample)

| Period | Largest decline | First watch | First warning | Crash alerts (24h: confirmed / partial / false) | Hours in watch / warning |
|---|---|---|---|---|---|
| Dec 1–5 2026 (the crash being studied) | -32.2% ($61,435 → $41,679, low 2026-12-04 23:00 UTC) | 2026-12-03 06:00 UTC at $56,732 (41h before low, 24% of the decline already done) | 2026-12-03 09:00 UTC at $55,786 (38h before low, 29% of the decline already done) | 6 (3 / 0 / 0, 3 not yet scorable) | 31 / 13 of 108 |
| Aug 2–7 2024 (yen carry unwind) | -25.2% ($65,558 → $49,050, low 2024-08-05 06:00 UTC) | 2024-08-02 18:00 UTC at $63,025 (60h before low, 15% of the decline already done) | 2024-08-05 02:00 UTC at $54,427 (4h before low, 67% of the decline already done) | 7 (3 / 2 / 2) | 20 / 6 of 144 |
| Apr 4–10 2025 (tariff shock) | -12.2% ($84,721 → $74,421, low 2025-04-07 07:00 UTC) | 2025-04-06 19:00 UTC at $79,037 (12h before low, 55% of the decline already done) | none | 2 (1 / 0 / 1) | 9 / 0 of 168 |
| Oct 9–13 2025 (Oct 10 liquidation cascade) | -13.6% ($123,822 → $107,000, low 2025-10-10 21:00 UTC) | 2025-10-10 18:00 UTC at $117,656 (3h before low, 37% of the decline already done) | none | 1 (1 / 0 / 0) | 11 / 0 of 120 |
| July 2025 (false-alarm check) | -6.9% ($123,231 → $114,750, low 2025-07-25 07:00 UTC) | none | none | 0 (0 / 0 / 0) | 0 / 0 of 744 |
| Nov 2026 (month before; not calm — see largest decline) | -32.1% ($81,131 → $55,111, low 2026-11-21 06:00 UTC) | 2026-11-05 16:00 UTC at $75,929 (374h before low, 20% of the decline already done) | 2026-11-20 19:00 UTC at $58,338 (11h before low, 88% of the decline already done) | 6 (2 / 1 / 3) | 26 / 4 of 720 |

## Dec 1–5 2026 (the crash being studied)

Kind: target. Hours evaluated: 108. Max crash score: 95. Recovery-watch alerts: 2 (72h: 0 held, 0 failed, 0 inconclusive, 2 not yet scorable).

Input availability (share of hours): price-shock-4h 100%, price-shock-1h 100%, drawdown-24h 100%, relative-volume 100%, volatility-jump 100%, oi-unwind 100%, leverage-buildup 100%, liquidations 0%, liquidity 0%, news-burst 0%, primary-announcement 0%, etf-flows 0%, sentiment-complacency 100%.

| Time | Alert | Price | Score | Outcome | Evidence |
|---|---|---|---|---|---|
| 2026-12-03 06:00 UTC | crash-risk-watch | $56,732 | 55 | 24h confirmed (-10.6%); 72h insufficient data | 4-hour price shock: BTC moved -4.57% over 4 hours, 4.4× its usual 4-hour move.; 1-hour drop: Last hour -3.21%.; Selling volume vs normal: 4-hour volume 3.5× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 13.0 points in 24h to 59.5. |
| 2026-12-03 09:00 UTC | crash-warning | $55,786 | 60 | 24h confirmed (-10.4%); 72h insufficient data | 4-hour price shock: BTC moved -4.83% over 4 hours, 4.6× its usual 4-hour move.; 24-hour drop: 24-hour change -7.04%.; Selling volume vs normal: 4-hour volume 9.3× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 14.1 points in 24h to 60.1. |
| 2026-12-03 20:00 UTC | crash-warning | $51,261 | 85 | 24h confirmed (-5.3%); 72h insufficient data | 4-hour price shock: BTC moved -6.12% over 4 hours, 3.9× its usual 4-hour move.; 24-hour drop: 24-hour change -14.18%.; Selling volume vs normal: 4-hour volume 11.2× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 29.8 points in 24h to 77.8.; Leverage unwind (open intere |
| 2026-12-04 12:00 UTC | recovery-watch | $51,030 | R 5 | 72h insufficient data | Extreme fear (contrarian context): Sentiment at extreme fear. |
| 2026-12-04 19:00 UTC | crash-warning | $48,918 | 60 | 24h insufficient data; 72h insufficient data | 4-hour price shock: BTC moved -4.82% over 4 hours, 2.8× its usual 4-hour move.; 1-hour drop: Last hour -2.32%.; Selling volume vs normal: 4-hour volume 7.4× the 7-day median while price fell.; Leverage unwind (open interest): Open interest -3.71% in 4h as price fell: positions being forced or closed |
| 2026-12-04 23:00 UTC | crash-warning | $45,944 | 95 | 24h insufficient data; 72h insufficient data | 4-hour price shock: BTC moved -6.08% over 4 hours, 3.5× its usual 4-hour move.; 1-hour drop: Last hour -4.22%.; 24-hour drop: 24-hour change -14.33%.; Selling volume vs normal: 4-hour volume 12.3× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 25.0 points in 24h to 98. |
| 2026-12-05 08:00 UTC | recovery-watch | $44,760 | R 15 | 72h insufficient data | Volatility easing: DVOL has eased from its peak.; Extreme fear (contrarian context): Sentiment at extreme fear. |
| 2026-12-05 11:00 UTC | crash-risk-watch | $44,050 | 45 | 24h insufficient data; 72h insufficient data | 24-hour drop: 24-hour change -13.90%.; Selling volume vs normal: 4-hour volume 5.0× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 22.1 points in 24h to 102.5.; Leverage unwind (open interest): Open interest -5.59% in 4h as price fell: positions being forced or closed. |

Data used:

- Coinbase BTC-USD hourly candles: 467 points, 2026-11-16 00:00 UTC → 2026-12-05 10:00 UTC (fetched 2026-12-05 11:03 UTC)
- Deribit DVOL (hourly, stamped at bar close): 467 points, 2026-11-16 01:00 UTC → 2026-12-05 12:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP open interest (stamped ts+1h): 468 points, 2026-11-16 00:00 UTC → 2026-12-05 11:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP realized funding: 59 points, 2026-11-16 00:00 UTC → 2026-12-05 08:00 UTC (fetched 2026-12-05 11:03 UTC)
- alternative.me Fear & Greed (daily, used after day end): 20 points, 2026-11-16 00:00 UTC → 2026-12-05 00:00 UTC (fetched 2026-12-05 11:03 UTC)

## Aug 2–7 2024 (yen carry unwind)

Kind: reference-crash. Hours evaluated: 144. Max crash score: 75. Recovery-watch alerts: 4 (72h: 2 held, 2 failed, 0 inconclusive, 0 not yet scorable).

Input availability (share of hours): price-shock-4h 100%, price-shock-1h 100%, drawdown-24h 100%, relative-volume 100%, volatility-jump 100%, oi-unwind 0%, leverage-buildup 0%, liquidations 0%, liquidity 0%, news-burst 0%, primary-announcement 0%, etf-flows 0%, sentiment-complacency 100%.

| Time | Alert | Price | Score | Outcome | Evidence |
|---|---|---|---|---|---|
| 2024-08-02 18:00 UTC | crash-risk-watch | $63,025 | 35 | 24h partial (-4.4%); 72h confirmed (-22.2%) | 4-hour price shock: BTC moved -3.31% over 4 hours, 3.2× its usual 4-hour move.; Selling volume vs normal: 4-hour volume 4.6× the 7-day median while price fell. |
| 2024-08-02 21:00 UTC | recovery-watch | $62,553 | R 0 | 72h failed (-21.6%) |  |
| 2024-08-04 18:00 UTC | crash-risk-watch | $57,826 | 35 | 24h confirmed (-15.2%); 72h confirmed (-15.2%) | 4-hour price shock: BTC moved -4.89% over 4 hours, 4.3× its usual 4-hour move.; Selling volume vs normal: 4-hour volume 3.2× the 7-day median while price fell. |
| 2024-08-04 21:00 UTC | recovery-watch | $59,123 | R 0 | 72h failed (-17.0%) |  |
| 2024-08-05 01:00 UTC | crash-risk-watch | $56,142 | 45 | 24h confirmed (-12.6%); 72h confirmed (-12.6%) | 4-hour price shock: BTC moved -5.04% over 4 hours, 4.1× its usual 4-hour move.; 1-hour drop: Last hour -3.42%.; 24-hour drop: 24-hour change -7.53%. |
| 2024-08-05 02:00 UTC | crash-warning | $54,427 | 70 | 24h confirmed (-9.9%); 72h confirmed (-9.9%) | 4-hour price shock: BTC moved -6.89% over 4 hours, 5.6× its usual 4-hour move.; 1-hour drop: Last hour -3.06%.; 24-hour drop: 24-hour change -10.36%.; Selling volume vs normal: 4-hour volume 5.5× the 7-day median while price fell. |
| 2024-08-05 07:00 UTC | crash-warning | $51,592 | 75 | 24h partial (-4.0%); 72h partial (-4.0%) | 4-hour price shock: BTC moved -5.68% over 4 hours, 4.1× its usual 4-hour move.; 1-hour drop: Last hour -2.13%.; 24-hour drop: 24-hour change -15.11%.; Selling volume vs normal: 4-hour volume 7.2× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 25.6 points in 24h to 77.4 |
| 2024-08-05 13:00 UTC | crash-warning | $49,804 | 65 | 24h false alarm (-0.5%); 72h false alarm (-0.5%) | 4-hour price shock: BTC moved -5.62% over 4 hours, 3.8× its usual 4-hour move.; 1-hour drop: Last hour -3.00%.; 24-hour drop: 24-hour change -18.40%.; Selling volume vs normal: 4-hour volume 4.4× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 14.6 points in 24h to 68.3 |
| 2024-08-05 17:00 UTC | recovery-watch | $54,088 | R 10 | 72h held (-2.8%) | Volatility easing: DVOL has eased from its peak. |
| 2024-08-05 19:00 UTC | crash-risk-watch | $53,122 | 45 | 24h false alarm (-1.0%); 72h false alarm (-1.0%) | 1-hour drop: Last hour -2.97%.; 24-hour drop: 24-hour change -9.57%.; Selling volume vs normal: 4-hour volume 6.4× the 7-day median while price fell.; Options volatility jump (DVOL): DVOL rose 8.3 points in 24h to 63.6. |
| 2024-08-05 23:00 UTC | recovery-watch | $54,711 | R 35 | 72h held (-1.5%) | Higher low after the crash low: A higher 4h swing low has formed since the crash low.; Volatility easing: DVOL has eased from its peak. |

Data used:

- Coinbase BTC-USD hourly candles: 599 points, 2024-07-18 00:00 UTC → 2024-08-11 22:00 UTC (fetched 2026-12-05 11:03 UTC)
- Deribit DVOL (hourly, stamped at bar close): 600 points, 2024-07-18 01:00 UTC → 2024-08-12 00:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP open interest (stamped ts+1h): 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP realized funding: 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- alternative.me Fear & Greed (daily, used after day end): 25 points, 2024-07-18 00:00 UTC → 2024-08-11 00:00 UTC (fetched 2026-12-05 11:03 UTC)

## Apr 4–10 2025 (tariff shock)

Kind: reference-crash. Hours evaluated: 168. Max crash score: 55. Recovery-watch alerts: 2 (72h: 1 held, 1 failed, 0 inconclusive, 0 not yet scorable).

Input availability (share of hours): price-shock-4h 100%, price-shock-1h 100%, drawdown-24h 100%, relative-volume 100%, volatility-jump 100%, oi-unwind 0%, leverage-buildup 0%, liquidations 0%, liquidity 0%, news-burst 0%, primary-announcement 0%, etf-flows 0%, sentiment-complacency 100%.

| Time | Alert | Price | Score | Outcome | Evidence |
|---|---|---|---|---|---|
| 2025-04-06 19:00 UTC | crash-risk-watch | $79,037 | 45 | 24h confirmed (-5.8%); 72h confirmed (-5.8%) | 4-hour price shock: BTC moved -4.36% over 4 hours, 4.2× its usual 4-hour move.; 1-hour drop: Last hour -2.15%.; Selling volume vs normal: 4-hour volume 4.3× the 7-day median while price fell. |
| 2025-04-07 00:00 UTC | recovery-watch | $78,371 | R 0 | 72h failed (-5.0%) |  |
| 2025-04-07 07:00 UTC | crash-risk-watch | $74,719 | 55 | 24h false alarm (-0.4%); 72h false alarm (-0.4%) | 4-hour price shock: BTC moved -4.68% over 4 hours, 4.1× its usual 4-hour move.; 1-hour drop: Last hour -2.82%.; 24-hour drop: 24-hour change -10.07%.; Selling volume vs normal: 4-hour volume 3.9× the 7-day median while price fell. |
| 2025-04-07 11:00 UTC | recovery-watch | $76,948 | R 0 | 72h held (-3.1%) |  |

Data used:

- Coinbase BTC-USD hourly candles: 623 points, 2025-03-20 00:00 UTC → 2025-04-14 22:00 UTC (fetched 2026-12-05 11:03 UTC)
- Deribit DVOL (hourly, stamped at bar close): 624 points, 2025-03-20 01:00 UTC → 2025-04-15 00:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP open interest (stamped ts+1h): 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP realized funding: 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- alternative.me Fear & Greed (daily, used after day end): 26 points, 2025-03-20 00:00 UTC → 2025-04-14 00:00 UTC (fetched 2026-12-05 11:03 UTC)

## Oct 9–13 2025 (Oct 10 liquidation cascade)

Kind: reference-crash. Hours evaluated: 120. Max crash score: 55. Recovery-watch alerts: 1 (72h: 0 held, 0 failed, 1 inconclusive, 0 not yet scorable).

Input availability (share of hours): price-shock-4h 100%, price-shock-1h 100%, drawdown-24h 100%, relative-volume 100%, volatility-jump 100%, oi-unwind 0%, leverage-buildup 0%, liquidations 0%, liquidity 0%, news-burst 0%, primary-announcement 0%, etf-flows 0%, sentiment-complacency 100%.

| Time | Alert | Price | Score | Outcome | Evidence |
|---|---|---|---|---|---|
| 2025-10-10 18:00 UTC | crash-risk-watch | $117,656 | 40 | 24h confirmed (-9.1%); 72h confirmed (-9.1%) | 4-hour price shock: BTC moved -3.34% over 4 hours, 4.4× its usual 4-hour move.; Selling volume vs normal: 4-hour volume 5.6× the 7-day median while price fell. |
| 2025-10-11 05:00 UTC | recovery-watch | $113,090 | R 30 | 72h inconclusive (-3.0%) | Higher high: Latest 4h swing high is above the previous one.; Volatility easing: DVOL has eased from its peak. |

Data used:

- Coinbase BTC-USD hourly candles: 575 points, 2025-09-24 00:00 UTC → 2025-10-17 22:00 UTC (fetched 2026-12-05 11:03 UTC)
- Deribit DVOL (hourly, stamped at bar close): 576 points, 2025-09-24 01:00 UTC → 2025-10-18 00:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP open interest (stamped ts+1h): 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP realized funding: 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- alternative.me Fear & Greed (daily, used after day end): 24 points, 2025-09-24 00:00 UTC → 2025-10-17 00:00 UTC (fetched 2026-12-05 11:03 UTC)

## July 2025 (false-alarm check)

Kind: comparison. Hours evaluated: 744. Max crash score: 15. Recovery-watch alerts: 0 (72h: 0 held, 0 failed, 0 inconclusive, 0 not yet scorable).

Input availability (share of hours): price-shock-4h 100%, price-shock-1h 100%, drawdown-24h 100%, relative-volume 100%, volatility-jump 100%, oi-unwind 0%, leverage-buildup 0%, liquidations 0%, liquidity 0%, news-burst 0%, primary-announcement 0%, etf-flows 0%, sentiment-complacency 100%.

No alerts in this period.

Data used:

- Coinbase BTC-USD hourly candles: 1199 points, 2025-06-16 00:00 UTC → 2025-08-04 22:00 UTC (fetched 2026-12-05 11:03 UTC)
- Deribit DVOL (hourly, stamped at bar close): 1200 points, 2025-06-16 01:00 UTC → 2025-08-05 00:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP open interest (stamped ts+1h): 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP realized funding: 0 points, — → — (fetched 2026-12-05 11:03 UTC)
- alternative.me Fear & Greed (daily, used after day end): 50 points, 2025-06-16 00:00 UTC → 2025-08-04 00:00 UTC (fetched 2026-12-05 11:03 UTC)

## Nov 2026 (month before; not calm — see largest decline)

Kind: comparison. Hours evaluated: 720. Max crash score: 70. Recovery-watch alerts: 5 (72h: 1 held, 3 failed, 1 inconclusive, 0 not yet scorable).

Input availability (share of hours): price-shock-4h 100%, price-shock-1h 100%, drawdown-24h 100%, relative-volume 100%, volatility-jump 100%, oi-unwind 100%, leverage-buildup 100%, liquidations 0%, liquidity 0%, news-burst 0%, primary-announcement 0%, etf-flows 0%, sentiment-complacency 100%.

| Time | Alert | Price | Score | Outcome | Evidence |
|---|---|---|---|---|---|
| 2026-11-05 16:00 UTC | crash-risk-watch | $75,929 | 55 | 24h false alarm (-1.6%); 72h false alarm (-1.6%) | 4-hour price shock: BTC moved -5.45% over 4 hours, 6.7× its usual 4-hour move.; 1-hour drop: Last hour -2.91%.; Selling volume vs normal: 4-hour volume 4.7× the 7-day median while price fell.; Leverage unwind (open interest): Open interest -8.52% in 4h as price fell: positions being forced or closed |
| 2026-11-05 21:00 UTC | recovery-watch | $76,085 | R 0 | 72h failed (-1.8%) |  |
| 2026-11-13 04:00 UTC | crash-risk-watch | $68,882 | 45 | 24h partial (-3.4%); 72h confirmed (-10.1%) | 4-hour price shock: BTC moved -3.49% over 4 hours, 4.8× its usual 4-hour move.; Selling volume vs normal: 4-hour volume 4.2× the 7-day median while price fell.; Leverage unwind (open interest): Open interest -6.95% in 4h as price fell: positions being forced or closed. |
| 2026-11-13 09:00 UTC | recovery-watch | $68,644 | R 20 | 72h failed (-9.8%) | Higher high: Latest 4h swing high is above the previous one. |
| 2026-11-14 23:00 UTC | crash-risk-watch | $63,495 | 45 | 24h false alarm (-2.4%); 72h false alarm (-2.4%) | 4-hour price shock: BTC moved -3.06% over 4 hours, 3.3× its usual 4-hour move.; Options volatility jump (DVOL): DVOL rose 8.7 points in 24h to 47.7.; Leverage unwind (open interest): Open interest -4.11% in 4h as price fell: positions being forced or closed. |
| 2026-11-15 05:00 UTC | recovery-watch | $64,900 | R 15 | 72h inconclusive (-2.5%) | Volatility easing: DVOL has eased from its peak.; Extreme fear (contrarian context): Sentiment at extreme fear. |
| 2026-11-20 16:00 UTC | crash-risk-watch | $59,396 | 45 | 24h confirmed (-7.2%); 72h confirmed (-7.2%) | 4-hour price shock: BTC moved -3.80% over 4 hours, 3.0× its usual 4-hour move.; 1-hour drop: Last hour -3.74%.; Selling volume vs normal: 4-hour volume 3.4× the 7-day median while price fell. |
| 2026-11-20 19:00 UTC | crash-warning | $58,338 | 60 | 24h confirmed (-5.5%); 72h confirmed (-5.5%) | 4-hour price shock: BTC moved -5.45% over 4 hours, 4.4× its usual 4-hour move.; 24-hour drop: 24-hour change -7.12%.; Selling volume vs normal: 4-hour volume 6.3× the 7-day median while price fell.; Leverage unwind (open interest): Open interest -4.56% in 4h as price fell: positions being forced or  |
| 2026-11-21 00:00 UTC | recovery-watch | $58,815 | R 10 | 72h failed (-6.3%) | Selling volume back to normal: Volume has normalized.; Extreme fear (contrarian context): Sentiment at extreme fear. |
| 2026-11-21 04:00 UTC | crash-warning | $56,642 | 65 | 24h false alarm (-2.7%); 72h false alarm (-2.7%) | 4-hour price shock: BTC moved -3.70% over 4 hours, 2.6× its usual 4-hour move.; 1-hour drop: Last hour -3.16%.; 24-hour drop: 24-hour change -8.76%.; Options volatility jump (DVOL): DVOL rose 10.6 points in 24h to 57.0.; Leverage unwind (open interest): Open interest -4.44% in 4h as price fell: posi |
| 2026-11-21 10:00 UTC | recovery-watch | $57,912 | R 20 | 72h held (-0.3%) | Volatility easing: DVOL has eased from its peak.; Selling volume back to normal: Volume has normalized.; Extreme fear (contrarian context): Sentiment at extreme fear. |

Data used:

- Coinbase BTC-USD hourly candles: 1175 points, 2026-10-17 00:00 UTC → 2026-12-04 22:00 UTC (fetched 2026-12-05 11:03 UTC)
- Deribit DVOL (hourly, stamped at bar close): 1175 points, 2026-10-17 01:00 UTC → 2026-12-05 00:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP open interest (stamped ts+1h): 1176 points, 2026-10-17 00:00 UTC → 2026-12-04 23:00 UTC (fetched 2026-12-05 11:03 UTC)
- OKX BTC-USDT-SWAP realized funding: 147 points, 2026-10-17 00:00 UTC → 2026-12-04 16:00 UTC (fetched 2026-12-05 11:03 UTC)
- alternative.me Fear & Greed (daily, used after day end): 49 points, 2026-10-17 00:00 UTC → 2026-12-04 00:00 UTC (fetched 2026-12-05 11:03 UTC)

