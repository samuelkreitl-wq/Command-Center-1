/** One local forecaster run against live public Kraken data. `npm run forecast`. No keys, no orders. */
import { ASSET_LIST, forecasterRoot, readLatest, runForecast } from "./forecaster.js";

const run = await runForecast({ trigger: "cli" });
const latest = readLatest(forecasterRoot()) as { assets: Record<string, { latest_forecast: Record<string, unknown> | null }> };
console.log(JSON.stringify({ run, forecasts: ASSET_LIST.map((a) => latest.assets[a].latest_forecast) }, null, 1));
process.exit(run.status === "failed" ? 1 : 0);
