import type { IncomingMessage, ServerResponse } from "node:http";
import { blinkStatus, openBlinkClient } from "../alfonzo/blink.js";
import { BOOT_LOG, GOALS, INITIAL_CARDS } from "../alfonzo/cards.js";
import { evaluateCommand, initialInsight, runGroundskeeper } from "../alfonzo/engine.js";
import { PROJECTS } from "../alfonzo/projects.js";
import { classifyDomain } from "../alfonzo/s3.js";

type Body = Record<string, unknown>;

function send(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

export async function handleAlfonzo(
  req: IncomingMessage,
  res: ServerResponse,
  env: Record<string, string | undefined>,
  readBody: () => Promise<Body>,
): Promise<boolean> {
  const url = new URL(req.url || "/", "http://localhost");
  if (!url.pathname.startsWith("/api/desk/alfonzo")) return false;

  if (req.method === "GET" && (url.pathname === "/api/desk/alfonzo" || url.pathname === "/api/desk/alfonzo/status")) {
    send(res, 200, {
      projects: PROJECTS,
      cards: INITIAL_CARDS,
      goals: GOALS,
      boot: BOOT_LOG,
      insight: initialInsight(),
      health: runGroundskeeper(),
      blink: blinkStatus(env),
      orders: false,
      deploy: false,
      sample: true,
    });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/desk/alfonzo/route") {
    const body = await readBody();
    const command = String(body.command ?? "").slice(0, 500);
    send(res, 200, {
      plan: evaluateCommand(command),
      domain: classifyDomain(command),
      orders: false,
      deploy: false,
      effect: "none",
    });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/desk/alfonzo/blink") {
    const result = await openBlinkClient(env);
    const status = blinkStatus(env);
    send(res, 200, result.ok ? { ok: true, ...status } : { ok: false, reason: result.reason, ...status });
    return true;
  }

  send(res, 404, { error: "Unknown command center route" });
  return true;
}
