# AlfonzoCore → Sophia Command Center: provenance and per-source checklist

Date: 2026-12-03 (UTC). Target: this Replit project (Sophia Command Center). No other app was created.
Status (truth directive terms): GitHub sources **implemented and tested locally**; three Replit sources **blocked**. The AlfonzoCore consolidation is **not complete** until those are read.
No source project was deleted, archived, overwritten, pushed to, or published. No trading setting was changed.

## Sources

| Source | Access | Version read | Outcome |
|---|---|---|---|
| GitHub `samuelkreitl-wq/AlfonzoCore` | Read (GitHub connector, read-only API) | `b968ffb951ac5b725c6e3d539501c82f93e7335a`, 2026-10-22 | Migrated (below) |
| GitHub `samuelkreitl-wq/alfonzcore` | Read | `20719f463d6948aa8a2fa619d9479829d16065a5`, 2026-09-05 | Nothing unique. By blob hash: 113 files identical to AlfonzoCore, 7 older versions of AlfonzoCore files, 0 files only in alfonzcore. |
| GitLab `samuelkreitl-wq/alfonzcore` | Read | `5817495c` | README-only initial commit. Nothing to migrate. |
| Replit **AlfonzoCore** | **Blocked** | — | This workspace has no access to other Replit projects. |
| Replit **AlfonzoCore-1** / "AlfonzoCore (1)" | **Blocked** | — | Same. |
| Replit **AlfonzoCore-2** / "AlfonzoCore (2)" | **Blocked** | — | Same. |

Unverified assumption: the Replit AlfonzoCore projects may be copies of the GitHub repo (the GitHub repo was edited through OnSpace/Blink, not Replit). That is not checked, and nothing is treated as migrated from them.

### Authorized ways to unblock the three Replit projects
Any one per project, done by the owner:
1. In that Replit project, open the **Git** pane and push to a new or existing GitHub repo under `samuelkreitl-wq` (a separate branch is fine). I can then read it through the GitHub connection already authorized here.
2. Or download that project as a zip (Replit file menu → **Download as zip**) and upload the zip into this project's chat. It will be read from `attached_assets/` only, not run.
3. Or share the project's GitHub URL if it is already connected to one.
Please don't paste secrets; `.env` files inside a zip are skipped and reported by name only.

## What was migrated (from GitHub AlfonzoCore `b968ffb`)

| Priority | AlfonzoCore source | Now in this app | Changes made while migrating |
|---|---|---|---|
| Project registry | `src/lib/projects.ts`, `PROJECTS.md` | `server/project-registry.ts`; `GET /api/desk/projects`; Architecture / status → "Project registry" | 14 records with per-record provenance. The source's status is kept as `sourceClaim` and every record except this app is marked **not verified**. "Replit Command Center — needs URL" now points to this app. The list is frozen (the source's `bindReplit` mutated it). No module-registry entries were added, so Money Bot is not cluttered. |
| Routing | `PROJECTS.md` routing rule; keyword lists in `src/lib/alfonzoEngine.ts`; `classifyDomain` in `src/lib/s3.ts` | `server/routing.ts`; each DocBot preview shows "Routing" | Same precedence as the source. Now matches whole words; the source's substring matching put "special" under coding (`ci`) and "start" under art. Adds the "retrieval is not a new subject" rule. Label only: it never changes DocBot's category, navigation, confirmation or ACE gate. |
| Shared durable memory and logging | `S3.md` failure rule; memory-first cycle in `src/lib/s3.ts` | `server/continuity.ts`; DocBot preview/confirm/decline; `GET /api/desk/continuity`; Architecture / status → "Memory and logging" | Uses the existing Command Center event log (no new database). DocBot logs received → recalls earlier outcomes in the same area → logs result. Logged fields are metadata only (domain, intent, category, status, ACE outcome); request text is never written to the server, so DocBot history stays browser-only as before. Creation Bot already followed this rule. |
| Governance kernel | `S3.md` failure rule and DNA | `S3_INVARIANTS` in `server/continuity.ts`; `assessGovernanceClaimWithContinuity` in `server/governance.ts`; ACE blocker in `server/command-center.ts` | If logging fails: DocBot's ACE decision becomes **wait**, the confirm note says the decision was not recorded, and no claim can be accepted as verified. Sits under the existing Constitution and truth directive; adds checks only. |
| (Earlier) Historical odds parser | `src/lib/historicalOdds.ts` | `money-os-desk/src/lib/historical-odds.ts` | Library only; no screen. Fixed a bug that rejected every CSV. |

## What was deliberately not migrated

| AlfonzoCore item | Reason |
|---|---|
| `runGroundskeeper`, `generateInsight` (Mentor Mirror) | Use `Math.random`; would fake system health and personal insights. |
| `evaluateCommand` phases and timelines ("14 Days", "Executing", "Preparing DAW bridge") | Invented progress; nothing runs behind them. |
| `src/constants/alfonzoData.ts`, `MemoryPage.tsx` stores (creator, goals, decisions, lessons) | Hard-coded sample data presented as memory. |
| `src/lib/construct.ts` spiral classifier, `S3.md` DNA philosophy text | The source says the spiral "is not a separate module to implement". No consumer here; kept as reference only. |
| `src/blink/client.ts` | Contains a hard-coded publishable-key fallback (not repeated here). |
| UI shell, routes, Tailwind/TanStack setup, Vercel Speed Insights, Discord matchup workflow | Duplicates this app's UI or needs other services. |
| `BTC15_MVP_BLUEPRINT.md` | A plan document, not functionality; BTC work already lives in Money Bot. |

## Per-source checklist

**GitHub AlfonzoCore (`b968ffb`)**
- [x] Read full tree (124 files) through the read-only API
- [x] Project registry migrated with provenance
- [x] Routing rule migrated (label only)
- [x] Memory-first logging and recall migrated onto the existing event log
- [x] Failure rule added to governance and ACE
- [x] Historical odds parser migrated (earlier)
- [x] Unsafe or simulated parts excluded (listed above)
- [x] Tests added (`server/alfonzo-migration.test.ts`)
- [ ] Owner review of the excluded list

**GitHub alfonzcore (`20719f4`)**
- [x] Read full tree (120 files)
- [x] Compared by blob hash: strict older subset of AlfonzoCore
- [x] Nothing to migrate

**GitLab alfonzcore (`5817495c`)**
- [x] Read: README only
- [x] Nothing to migrate

**Replit AlfonzoCore / AlfonzoCore-1 / AlfonzoCore-2**
- [ ] Owner exports each project (see "Authorized ways to unblock")
- [ ] Compare each with GitHub `b968ffb` by file hash
- [ ] Migrate only unique, compatible parts; update this checklist

## Verification (2026-12-03, about 20:00–20:10 UTC)
- `npm test`: 80/80 pass (5 new tests for the registry, routing, memory-first logging, logging failure and governance).
- `npm run build`: TypeScript check and Vite build pass.
- `npm run test:browser`: 24/24 pass against the restarted app, re-run at 20:12 UTC after the final edits.
- Browser capture at desktop (1280px) and phone (390px) widths: DocBot shows the Routing and Memory rows; Architecture / status shows the 14-record registry with no sideways scrolling.
- Running app: `GET /api/desk/continuity` reports normal; `GET /api/desk/projects` returns 14 records; a DocBot preview of "get me the Ableton stuff" was labeled retrieve/music, ACE decline, and wrote two metadata-only events to the existing log.
- Not tested: behavior on a read-only disk in the running app (only simulated in unit tests); the Replit sources.
