---
name: Perpetual trading terminal
description: Durable scope for integrating perpetual trading into the Command Center.
---

The user wants a GoodCrypto X-style perpetual terminal integrated into the existing Command Center, not a separate app. Preserve useful Command Center functionality. Kraken Futures is the selected public perpetual market-data source; execution remains paper-only unless the user explicitly requests and configures live execution. The product is an independent foundation toward feature parity, not an official or complete GoodCrypto X replacement.

Market displays must use only verified live Kraken Futures data. Never seed or synthesize visible quotes, order-book levels, or price history. If the feed fails, show stale or unavailable status and pause price-dependent paper actions. Paper simulation is limited to execution, not market data.

Forecasting and research are advisory and must remain isolated from trade creation and execution. Do not let a forecast trigger a Kalshi or other trading action; any future advisory integration needs an explicit interface and must preserve the bot's independent hard risk gate.

Cross-platform prediction-market odds must remain source-specific unless event, threshold, direction, expiration, settlement source, and resolution rules all match. Do not claim a price edge or arbitrage without verified executable prices, fees, spreads, and settlement terms.

**Why:** The user selected Kraken and explicitly requested real market data with no fabricated values; trading remains risk-sensitive and paper-first. They also require forecasts to stay advisory, and prediction-market odds to remain separate unless contracts and net execution costs are verified.

**How to apply:** Use Kraken's public perpetual tickers only; keep live execution disabled until explicitly requested and configured; keep live data and paper execution visibly distinct; only allow price-dependent actions against fresh verified quotes. Keep the product integrated into Command Center and label simulation clearly. Treat forecast output as research-only; never wire it into trade placement or bot triggers. Only compare prediction contracts after checking all resolution dimensions and fee-adjusted executable quotes.
