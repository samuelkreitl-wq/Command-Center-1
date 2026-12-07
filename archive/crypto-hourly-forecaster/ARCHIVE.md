# Archived source: crypto-hourly-forecaster

This folder keeps the only surviving copy of the `samuelkreitl-wq/crypto-hourly-forecaster` source. GitHub disabled that repository on 2026-11-23. The copy came from Samuel's box at `/workspace/crypto-forecaster` and was folded in on 2026-12-07.

The live forecaster is the TypeScript port in `server/forecaster.ts`, added by PR #12. It runs in-process from `server/forecaster-routes.ts`, feeds the scan through `forecastFairYes`, and since this consolidation it also feeds the S3 hourly forecast panel (`/api/desk/hourly-forecast`). The Python original here is kept as reference, because the port's parity test was checked against it.

What is here:

- `forecaster/run.py` is the original Python model and scorer (`heuristic-v1`).
- `forecaster/append_only_guard.sh` is the append-only check for the JSONL history.
- `dashboard/` is the old Vercel dashboard and its Kraken proxy.
- `docs/index.html` is the old GitHub Pages dashboard.
- `workflow-disabled/hourly.yml.disabled` is the old GitHub Actions schedule. It is **disabled on purpose**. It fired 4 times an hour (`0`, `10`, `25`, `45` past each hour) and pushed a commit on every run, which is the suspected reason GitHub disabled the repo. It is not under `.github/workflows`, so it cannot run. Do not restore it.

The `data/` history database was not in the surviving copy, so no forecast history was recovered from it.
