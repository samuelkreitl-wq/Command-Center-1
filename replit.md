# Sophia Command Center

## Highest project-local directive: mandatory consolidation — S3 authorized

This is the highest-priority project-local directive. It remains subject to Replit platform controls, the existing Constitution, safety requirements, and actual source access.

**MANDATORY CONSOLIDATION — S3 AUTHORIZED**

The final result must be **one existing Command Center project named Sophia Command Center**. Consolidate every existing Command Center and AlfonzoCore implementation, regardless of naming variations or version numbers.

1. Retrieve and audit every available source codebase.
2. Back up all original source code, data, and configurations.
3. Compare implementations and eliminate duplicate code.
4. Preserve every unique, functional capability.
5. Merge everything into one authoritative existing project.
6. Build, test, and verify the consolidated application.
7. Delete redundant Replit projects only after confirming their unique functionality and data have been preserved.

S3 explicitly authorizes deletion of verified redundant Command Center and AlfonzoCore projects after successful consolidation. Do not request repetitive approval for those specific verified duplicates unless Replit requires it.

- Do not delete unrelated projects.
- Do not create another Command Center.
- Do not substitute links to separate applications for actual code integration.
- If a source cannot be accessed, identify it immediately. Do not silently exclude it or claim consolidation is complete.

**Final acceptance criteria**

- One Command Center.
- One authoritative codebase.
- Sophia as the operating system.
- AlfonzoCore as Sophia's kernel.
- User Workspace as the default mode, with Money Desk, Creation, Palette, and Vessel.
- Developer Console available only to accounts with a verified Developer or admin role.
- Developer Console areas: System Architecture, Integrations, Logs and Diagnostics, and Testing and Configuration.
- All departmental bots integrated.
- No duplicate implementations.
- No mock production data.
- No lost functionality.
- Verified working application.

## Command Center operating modes
- The existing Command Center remains the only application; do not create a second Command Center.
- User Workspace is the default. Money Desk and Creation use existing app capabilities; Palette and Vessel remain visibly planned until real tools are integrated.
- The Developer Console is gated server-side by Clerk account role, not just hidden in the interface. Only `developer` and `admin` roles may read its protected diagnostics.
- Never claim a connection, test runner, configuration editor, server log, database, model, or bot exists unless the application can verify and use it. Replit workflow logs are separate from app-retained logs.

## Truth, accountability, and verification
- Follow [`docs/SOFIA_TRUTH_ACCOUNTABILITY_EXECUTION.md`](./docs/SOFIA_TRUTH_ACCOUNTABILITY_EXECUTION.md) for every material progress or completion claim. It is subordinate to the existing Constitution and does not make this project canonical or authoritative.
- Use the directive’s distinct states: planned, attempted, blocked, implemented untested, failed, verified operational, and verified complete. Do not describe work as verified without the required evidence.
- Surface failures, stale or simulated data, assumptions, blockers, and next actions; keep unresolved work in the existing task/history system rather than silently dropping it.

## Run
- Node.js 20, React, TypeScript and Vite. Install with `npm install`.
- Replit workflow: **Start application**, command `npm run dev`.
- That command is the long-running Node server on `0.0.0.0:5000`. Leave it up on a Reserved VM so the hourly ET scan keeps running. The scan never places an order.
- `npm run build` checks TypeScript and builds `dist/`. `npm start` serves that build with the same scanner (`NODE_ENV=production`).
- `npm test` checks the desk rules plus the order password gate.
- `npm run test:browser` checks the BTC desk with explicit test-only feed fixtures. Start the app first. Uses Replit's Chromium (or set `CHROMIUM_PATH`).
- Secrets are environment variables only. See the root README. Do not put key values in the repo.

## Structure and data
- The imported TypeScript modules remain in `money-os-desk/src/lib/`.
- The basic React interface is in `money-os-desk/src/`; root Vite config points to that existing directory.
- Public Kraken and Kalshi requests use fixed same-origin proxies `/api/kraken` and `/api/kalshi` in both development and build preview. No API keys or additional secrets required.
- The BTC journal and paper book stay in this browser. A live order is a separate Place bet action and is refused without the approval password.
- Journal, paper trades and custom reference persist in this browser's localStorage only; they are not synced or backed up to a server.
- Only the listed 15-minute series is supported. Missing/unavailable feeds must be displayed explicitly, never replaced with sample market data.
- Settlement is manual, after expiry, against the recorded strike. The user supplies the final price; Kraken spot is not the official Kalshi settlement index (Kalshi uses a CF Benchmarks average).
- Signals are heuristic, not calibrated probabilities or financial advice.

