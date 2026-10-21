---
name: Perpetual trading terminal
description: Durable scope for integrating perpetual trading into the Command Center.
---

The user wants a GoodCrypto X-style perpetual DEX terminal integrated into the existing Command Center, not a separate app. Preserve useful Command Center functionality. Hyperliquid is the first venue reference; paper execution is the default unless live execution is explicitly configured. The product is an independent foundation toward feature parity, not an official or complete GoodCrypto X replacement.

Market displays must use only verified live Hyperliquid data. Never seed or synthesize visible quotes, order-book levels, or price history. If the feed fails, show stale or unavailable status and pause price-dependent paper actions. Paper simulation is limited to execution, not market data.

**Why:** The trading system is risk-sensitive, and the user explicitly requested paper-first execution while rejecting false or simulated market data.

**How to apply:** Keep live execution disabled until explicitly requested and configured; keep live data and paper execution visibly distinct; only allow price-dependent actions against fresh verified quotes. Keep the product integrated into Command Center and label simulation clearly.
