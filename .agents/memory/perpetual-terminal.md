---
name: Perpetual trading terminal
description: Durable scope for integrating perpetual trading into the Command Center.
---

The user wants a GoodCrypto X-style perpetual DEX terminal integrated into the existing Command Center, not a separate app. Preserve useful Command Center functionality. Hyperliquid is the first venue reference; paper execution is the default unless live execution is explicitly configured. The product is an independent foundation toward feature parity, not an official or complete GoodCrypto X replacement.

**Why:** The trading system is risk-sensitive, and the user explicitly requested a paper-first MVP with a later adapter boundary rather than an immediate live exchange connection.

**How to apply:** Keep live execution disabled until the user explicitly requests and configures it; keep the product integrated into Command Center and label simulation clearly.
