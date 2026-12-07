---
name: Early-warning free data sources
description: Which public crypto data sources work or are blocked from this Replit server (checked Dec 5 2026), and backtest history limits.
---
- Work: Coinbase candles/book, Kraken, Deribit DVOL (history), OKX OI (~1 month history, `end` paging), OKX funding (~3 months, `after` paging), OKX liquidations (recent only, `after` paging), alternative.me F&G (full history), RSS Cointelegraph/The Block/Decrypt/Fed/SEC.
- Blocked: Binance 451, Bybit 403, Farside ETF 403/bot page. CoinDesk RSS often 429.
**Why:** re-probing these wastes time; the backtest can only use price, volume, DVOL, recent OKX and F&G.
**How to apply:** treat blocked sources as "unavailable", never zero; re-check only if the user asks.
