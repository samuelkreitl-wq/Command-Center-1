# Consolidation, 2026-12-07

Command-Center-1 `main` (at `85d1c08`, after PR #12) is the foundation. This change folds in:

1. **Replit S3 side branch** `replit-s3-rescue-2026-12-07` (`d107196`, 19 commits from merge-base `4bfd2ad`): the S3 Command Center home, Sophia chat, early-warning monitor and backtest, Creation workspace, governance, continuity, project registry, journal backup, and their tests.
2. **Crypto hourly forecaster original** (disabled GitHub repo, only surviving copy on Samuel's box), kept under `archive/crypto-hourly-forecaster/`. Its 4-per-hour GitHub Actions schedule is kept disabled. See that folder's `ARCHIVE.md`.
3. **Replit monorepos** c522f316 and 5dbce3ab, kept as source under `replit-apps/`. See `replit-apps/README.md`.

## How conflicts were resolved

- Main's forecaster wiring stays: `forecastFairYes` in the scan, the forecaster scheduler, routes, CLI, and desk panel.
- The S3 hourly forecast panel read the disabled repo's `dashboard.json`, which can no longer load. `/api/desk/hourly-forecast` now reads the in-app forecaster store (`loadLocalHourlyForecast`).
- Main's desk auth (`DESK_API_TOKEN` or Clerk owner) gates every S3 route except `GET /api/desk/status`. The S3 browser calls now send the saved desk token.
- Clerk is optional. The server mounts Clerk middleware only when `CLERK_SECRET_KEY` is set. The browser uses Clerk only when `VITE_CLERK_PUBLISHABLE_KEY` or `VITE_CLERK_PROXY_URL` is set. Before this change the merged app returned HTTP 500 on every page when Clerk keys were missing.
- Money Bot picks follow the S3 branch's no-sample rule: with no scan file, the hourly picks are empty and labeled unavailable. The sample rows were removed. Tests now use explicit fixture scan files.
- Main's newer Money Bot server code stays: the $0 default floor, auth, the settings audit log, and shared rules.
- The S3 Playwright suite was written for an earlier S3 layout and failed 22 of 24 tests on its own branch (run on 2026-12-07 with Clerk made optional so the page could load). The tests were updated to the current layout: "Money Desk" instead of "Money Bot", the User Workspace and Developer Console navigation, and a desk token loaded from `DESK_API_TOKEN`.
