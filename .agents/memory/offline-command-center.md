---
name: Offline Command Center
description: The Command Center core is intentionally local-first and must remain usable without AI providers, Supabase, or network adapters.
---

The core workspace should run from browser-local state and treat GitHub, email, calendar, AI, and other external systems as optional adapters. Provider credentials must never enter browser code.

**Why:** The user explicitly wants the Command Center operable with no AI or network, so connectivity cannot be a runtime prerequisite.

**How to apply:** Keep primary navigation, project registry, activity continuity, import/export, and system settings independent of remote services. Add network-backed adapters only behind explicit optional integration boundaries.