import type { IncomingMessage, ServerResponse } from "node:http";
import { authorize } from "./auth.js";
import { ASSET_LIST, forecasterRoot, readHistory, readLatest, runForecast, type Asset, type Env } from "./forecaster.js";
import { startHourlyScanner } from "./scheduler.js";

function send(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

/** Read-only. GET /api/forecaster/latest and GET /api/forecaster/history?asset=BTC&limit=48. */
export async function handleForecaster(req: IncomingMessage, res: ServerResponse, env: Env = process.env): Promise<boolean> {
  const url = new URL(req.url || "/", "http://localhost");
  if (!url.pathname.startsWith("/api/forecaster")) return false;
  const actor = await authorize(req, env);
  if (!actor.ok) {
    send(res, 401, { error: "Unauthorized" });
    return true;
  }
  if (req.method !== "GET") {
    send(res, 405, { error: "The forecaster routes are read-only" });
    return true;
  }
  try {
    const root = forecasterRoot(env);
    if (url.pathname === "/api/forecaster/latest") {
      send(res, 200, readLatest(root));
      return true;
    }
    if (url.pathname === "/api/forecaster/history") {
      const asset = (url.searchParams.get("asset") || "BTC").toUpperCase() as Asset;
      if (!ASSET_LIST.includes(asset)) {
        send(res, 400, { error: `asset must be one of ${ASSET_LIST.join(", ")}` });
        return true;
      }
      const limit = Math.max(1, Math.min(720, Number(url.searchParams.get("limit")) || 48));
      send(res, 200, { asset, rows: readHistory(root, asset, limit) });
      return true;
    }
    send(res, 404, { error: "Unknown forecaster route" });
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : "Bad request" });
  }
  return true;
}

const SETTLE_MS = 20_000; // let Kraken publish the candle that just closed
const RETRY_MS = 10 * 60_000; // backup tick, as the original :10 trigger

/**
 * Runs inside the server's own scheduler: at each :00 ET (after a short settle), plus one catch-up run
 * after boot, plus a backup retry ten minutes later if the run had a gap or error. Duplicates are skipped
 * by the asset + hour key. This module cannot place an order.
 */
export function startForecasterScheduler(env: Env = process.env, log: (msg: string) => void = console.log): () => void {
  let retry: ReturnType<typeof setTimeout> | null = null;
  const tick = async (trigger: string): Promise<void> => {
    try {
      const run = await runForecast({ env, trigger });
      log(`forecaster ${trigger}: ${run.status} created=${run.forecasts_created.join(",") || "-"} scored=${run.scores_created}`);
      if (run.status !== "ok" && trigger !== "retry") {
        if (retry) clearTimeout(retry);
        retry = setTimeout(() => void tick("retry"), RETRY_MS);
      }
    } catch (error) {
      log(`forecaster ${trigger} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const boot = setTimeout(() => void tick("boot"), 5000);
  const stopHourly = startHourlyScanner(async () => {
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    await tick("hourly");
  });
  return () => {
    clearTimeout(boot);
    if (retry) clearTimeout(retry);
    stopHourly();
  };
}

