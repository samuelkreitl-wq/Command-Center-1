---
name: Local Command Center goal
description: User's intended final product and consolidation scope
---
The user wants one final S3 Command Center consolidated from the other apps, running locally, with a Kalshi button, the ability to add items/modules, and its own local AI agent capable of authorized interaction with browsers and other agents.

**Why:** The user wants one canonical system rather than separate apps and does not want required external AI dependencies or credit top-ups.

**How to apply:** Preserve existing Money Desk functionality and safeguards. Distinguish the working hub from unimplemented local inference and orchestration. External providers are optional; verify each module connection rather than treating a registry entry as consolidation.

The user specified only five primary tabs: Vessel (body), Creation, Palette, Money Bot, and Code Bot. Bitcoin Money Bot and Kalshi belong together inside Money Bot.

**Why:** The user explicitly corrected the organization and requested it in both the app and the handoff.

**How to apply:** Add future items within the appropriate primary area; keep system utilities secondary and do not turn individual financial bots into competing top-level tabs.

The consolidated app is named **Sophia Command Center**. One shared ACE rule (act / wait / investigate / decline) governs decisions; it never grants authorization or executes. Creation Bot must never generate lyric or poem lines; arrangements reference only the user's lyric bank.

**Why:** The user asked for a single Sophia hub with one shared decision framework and user-authored creative content only.

**How to apply:** Route new decision logic through ACE rather than adding another rule set. Sibling Replit projects are not readable from this workspace; GitHub (samuelkreitl-wq) and GitLab are readable through connectors. Read remote state through the API, not git fetch. alfonzcore is a strict subset of AlfonzoCore.

Sophia is the name of the Command Center conversational assistant. The user chose both optional Grok and local-model providers. ACE is the decision framework; AlfonzoCore is the kernel.

**Why:** The user clarified the assistant's identity and requested both provider choices.

**How to apply:** Keep Grok optional; prefer local inference when configured. Never describe ACE or AlfonzoCore as the model itself.

## AlfonzoCore consolidation (2026-12-03)
- GitHub AlfonzoCore is migrated (registry, routing, memory-first logging, failure rule). The three Replit AlfonzoCore projects are unreadable from here; the owner must push them to GitHub or upload zips.
- DocBot server logs must stay metadata-only (no request text). **Why:** DocBot history was promised browser-only.
- Project registry statuses are AlfonzoCore's claims, never health checks; keep them separate from the module registry.
- Hierarchy set by the owner (2026-12-03): Command Center = container (this app), Sophia inside it, AlfonzoCore = Sophia's kernel. Keep Superhuman disconnected. **Why:** the user said so.
- Money Bot must show "no scan" instead of sample picks; tests use explicit fixtures only. **Why:** the user asked to remove sample data presented as results.
