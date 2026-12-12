# BTC hourly shadow research

The evaluator reads the existing scheduler's BTC forecast, actual and score archives. Run against a frozen copy of FORECASTER_DATA_DIR. No network, scheduler registration, forecast generation or file writes occur in the evaluator.

    node money-os-desk/research/hourly-btc/evaluate.mjs ROOT AUDIT_START AUDIT_END TEST_START TEST_END SNAPSHOT

Use full ISO timestamps with UTC offsets. Ranges are start-inclusive, end-exclusive and aligned to whole hours. SNAPSHOT is the archive capture time. Keep the JSON output, source commit, SHA-256 hashes of input files, and all five timestamps with every run. Supply forecasts/BTC.jsonl, actuals/BTC.jsonl and scores/BTC.jsonl, plus scheduler_runs.jsonl and gaps.jsonl for manual reconciliation. Include 175 hours or more before test start for feature warm-up. Never put private archives in GitHub.

## Frozen design before outcome review

Use the exact original audit window, including any skipped hours. Audit results require reconciliation against the original list of 22 scored IDs and all excluded hours. Recompute mean absolute percentage error with the finalized close as denominator. Direction uses the original stored sideways band. Retain late flags in the historical audit. The four minute-based ledger horizons have their own targets and are excluded.

Reserve the first 168 consecutive hourly starts after protocol registration and after the audit as a prospective holdout. Record actual registration UTC before starting. Earlier later-than-audit archived windows may be evaluated separately as retrospective if previously inspected. Freeze one model version or report version changes separately. Record every scheduled slot, including data gaps. Cross-check eligible IDs against scheduler and gap logs. A later-fetched historical feature is ineligible even if its candle predates the target. Compare archive checksums across runs to detect revisions; an export alone cannot prove original publication times.

1. A large move is an absolute start-to-close return of at least 1%. Recent volatility is the root mean square of six completed hourly log returns. Classify quiet/volatile using the historical median. Compare the smoothed event frequency for that regime to the smoothed unconditional frequency on the same trailing history. Use the preceding 168 slots, excluding the audit; require at least 48 eligible observations. The fixed alarm cutoff is 50%. Examine missed moves, false alarms, event count, Brier score and reliability bins. Volatility produces no UP/DOWN call.
2. Use the issued Mac forecast unchanged. Score closing price against an unchanged starting quote and direction against the historical modal realized class with the same stored sideways rules. Report directional call coverage separately. Score all metrics on paired eligible rows and report by regime. Keep rows without usable history visible.

For inference, resample complete 24-hour blocks of paired hourly losses, preserving gaps and regime labels. Report 95% intervals and independent day count for candidate minus baseline Brier, price loss and direction accuracy. With fewer than 14 complete days, label intervals exploratory and continue collecting shadow evidence. One week alone cannot qualify a candidate for promotion. No financial result can be inferred from forecast scoring.

## Initial registration record

No Mac snapshot was available when this branch was prepared. The supplied audit summary is 22 scored hours, model 0.683%, no change 0.620%, explicit calls 0/5. Independent replication and holdout samples are pending. The JSON evaluator returns row-level results and summaries. No archive rows were reconstructed from these rounded aggregates.
