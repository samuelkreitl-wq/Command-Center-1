import { createReadStream, existsSync, statSync } from "node:fs";
import { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";
import express from "express";
import { clerkClient, clerkMiddleware, getAuth } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware.js";
import { findArbs } from "./arb.js";
import { handleChat } from "./chat.js";
import { fetchMarket, fetchOrderbook } from "./kalshi-public.js";
import { keysConfigured } from "./kalshi-private.js";
import { passwordConfigured } from "./password.js";
import { placeConfirmedOrder, previewOrder, type OrderRequest } from "./orders.js";
import { runScan, serverEdgeFor } from "./scan.js";
import { startHourlyScanner } from "./scheduler.js";
import { deskRoot, readCommandCenterEvents, readHistory, readOrderLog } from "./store.js";
import { createProject, CreationError, listProjectViews, updateProject } from "./creation.js";
import { buildCommandCenterStatus, persistCommandCenterStatus, previewCommand, transitionCommand } from "./command-center.js";
import { loadHourlyForecast } from "./hourly-forecast.js";
import { listProjectSurfaces } from "./project-registry.js";
import { checkContinuity, S3_INVARIANTS } from "./continuity.js";
import { readFileSync } from "node:fs";
import { handleMoneybot, readStakeFloor } from "./moneybot.js";
import { buildEarlyWarningPayload, startEarlyWarningMonitor } from "./early-warning.js";
import { chatWithSophia, checkSophiaProviders } from "./sophia-chat.js";
import { canAccessDeveloperConsole } from "./developer-auth.js";

const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || 5000);
const DIST = path.join(process.cwd(), "dist");

type Body = Record<string, unknown>;

async function readBody(req: IncomingMessage): Promise<Body> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1_000_000) throw new Error("Body too large");
    chunks.push(buf);
  }
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString("utf8");
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON object required");
  return parsed as Body;
}

function send(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  const url = new URL(req.url || "/", "http://localhost");
  if (!url.pathname.startsWith("/api/desk")) return false;
  try {
    if (req.method === "GET" && url.pathname === "/api/desk/status") {
      send(res, 200, {
        kalshiKey: keysConfigured(env),
        approvalPassword: passwordConfigured(env.MONEY_DESK_APPROVAL_PASSWORD),
        xai: Boolean(env.XAI_API_KEY),
        odds: Boolean(env.ODDS_API_KEY),
        weatherCompany: Boolean(env.WEATHER_COMPANY_API_KEY),
        assumedBankroll: Boolean(env.MONEY_DESK_ASSUMED_BANKROLL),
        scanner: "hourly-et",
        min_stake_usd: readStakeFloor(env).min_stake_usd,
      });
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/command-center/status") {
      const status = buildCommandCenterStatus(env, new Date(), deskRoot(env));
      persistCommandCenterStatus(deskRoot(env), status);
      send(res, 200, status);
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/projects") {
      send(res, 200, listProjectSurfaces());
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/continuity") {
      send(res, 200, { ...checkContinuity(deskRoot(env)), invariants: S3_INVARIANTS });
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/sophia/status") {
      send(res, 200, { name: "Sophia", kernel: "AlfonzoCore", decisionFramework: "ACE", providers: await checkSophiaProviders(env) });
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/developer/diagnostics") {
      const root = deskRoot(env);
      const eventFile = path.join(root, "command-center", "events.jsonl");
      const activity = readCommandCenterEvents(root, 50).map((event) => ({
        id: typeof event.id === "string" ? event.id : null,
        eventType: typeof event.eventType === "string" ? event.eventType : "unknown",
        recordedAt: typeof event.recordedAt === "string" ? event.recordedAt : null,
        phase: typeof event.phase === "string" ? event.phase : null,
        domain: typeof event.domain === "string" ? event.domain : null,
        intent: typeof event.intent === "string" ? event.intent : null,
        status: typeof event.status === "string" ? event.status : null,
        aceOutcome: typeof event.aceOutcome === "string" ? event.aceOutcome : null,
      }));
      let activityLogBytes = 0;
      if (existsSync(eventFile)) activityLogBytes = statSync(eventFile).size;
      const memory = process.memoryUsage();
      send(res, 200, {
        generatedAt: new Date().toISOString(),
        runtime: {
          nodeVersion: process.version,
          uptimeSeconds: Math.floor(process.uptime()),
          rssBytes: memory.rss,
          heapUsedBytes: memory.heapUsed,
        },
        continuity: checkContinuity(root),
        activityLog: {
          fileBytes: activityLogBytes,
          recentEvents: activity,
          serverOutputRetained: false,
        },
      });
      return true;
    }
    if (req.method === "POST" && url.pathname === "/api/desk/sophia/chat") {
      const body = await readBody(req);
      send(res, 200, await chatWithSophia({ provider: body.provider, messages: body.messages, env }));
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/hourly-forecast") {
      send(res, 200, await loadHourlyForecast());
      return true;
    }
    if (url.pathname === "/api/desk/creation/projects") {
      if (req.method === "GET") {
        send(res, 200, listProjectViews(deskRoot(env)));
        return true;
      }
      if (req.method === "POST") {
        send(res, 201, createProject(deskRoot(env), await readBody(req)));
        return true;
      }
    }
    const creationAction = url.pathname.match(/^\/api\/desk\/creation\/projects\/([0-9a-f-]{36})\/([a-z-]+)$/i);
    if (req.method === "POST" && creationAction) {
      try {
        send(res, 200, updateProject(deskRoot(env), creationAction[1], creationAction[2], await readBody(req)));
      } catch (error) {
        if (error instanceof CreationError) send(res, error.status, { error: error.message });
        else throw error;
      }
      return true;
    }
    if (req.method === "POST" && url.pathname === "/api/desk/command-center/preview") {
      const body = await readBody(req);
      send(res, 201, { command: previewCommand(body.request, new Date(), deskRoot(env)) });
      return true;
    }
    const commandDecision = url.pathname.match(/^\/api\/desk\/command-center\/([0-9a-f-]{36})\/(confirm|decline)$/i);
    if (req.method === "POST" && commandDecision) {
      const command = transitionCommand(commandDecision[1], commandDecision[2] as "confirm" | "decline", new Date(), deskRoot(env));
      send(res, 200, { command });
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/early-warning") {
      // Read-only: assembles stored snapshots, runs and alerts. Never triggers a fetch or an order.
      send(res, 200, buildEarlyWarningPayload(env));
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/scan/latest") {
      const file = path.join(deskRoot(env), "latest.json");
      if (!existsSync(file)) {
        send(res, 200, { pass: [], watch: [], saved: [], coverage: [], errors: [], empty: true });
        return true;
      }
      const report = JSON.parse(readFileSync(file, "utf8")) as { finishedAt?: string };
      const age = report.finishedAt ? Date.now() - Date.parse(report.finishedAt) : Number.POSITIVE_INFINITY;
      send(res, 200, { ...report, stale: age > 70 * 60_000 });
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/scan/history") {
      send(res, 200, { columns: ["timestamp_et", "tab", "market_title", "ticker", "side", "price", "fair_prob", "edge_cents_after_fees", "stake_suggestion_contracts", "stake_suggestion_dollars", "verdict", "reality_check_verdict", "reality_check_path", "shown_to_samuel", "close_time_et", "record_path"], rows: readHistory(deskRoot(env)) });
      return true;
    }
    if (req.method === "POST" && url.pathname === "/api/desk/scan") {
      const report = await runScan({ env });
      send(res, 200, report);
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/arb") {
      send(res, 200, await findArbs(env));
      return true;
    }
    if (req.method === "POST" && url.pathname === "/api/desk/chat") {
      const body = await readBody(req);
      const result = await handleChat({ message: String(body.message ?? ""), env });
      send(res, 200, result);
      return true;
    }
    if (req.method === "GET" && url.pathname === "/api/desk/orders/log") {
      send(res, 200, { orders: readOrderLog(deskRoot(env)) });
      return true;
    }
    if (req.method === "POST" && url.pathname === "/api/desk/orders/preview") {
      const body = await readBody(req);
      const preview = await previewOrder({
        ticker: String(body.ticker ?? ""),
        side: body.side === "NO" ? "NO" : "YES",
        count: Number(body.count),
        price: Number(body.price),
      }, { env, fetchMarket, fetchBook: fetchOrderbook });
      send(res, 200, preview);
      return true;
    }
    if (req.method === "POST" && url.pathname === "/api/desk/orders") {
      const body = await readBody(req);
      const request: OrderRequest = {
        source: "user-confirm",
        confirm: body.confirm,
        password: body.password,
        ticker: body.ticker,
        side: body.side,
        count: body.count,
        price: body.price,
        acknowledgedPrice: body.acknowledgedPrice,
        acknowledgedEdge: body.acknowledgedEdge,
        serverEdge: null,
      };
      const result = await placeConfirmedOrder(request, {
        env,
        edgeFor: (ticker, side, price, count) => serverEdgeFor(ticker, side, price, count),
      });
      send(res, result.ok ? 200 : result.status, result);
      return true;
    }
    send(res, 404, { error: "Unknown desk route" });
    return true;
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : "Bad request" });
    return true;
  }
}

async function proxyPublic(req: IncomingMessage, res: ServerResponse, prefix: string, target: string): Promise<void> {
  const incoming = new URL(req.url || "/", "http://localhost");
  const upstream = new URL(incoming.pathname.replace(prefix, target) + incoming.search);
  const headers = new Headers();
  headers.set("Accept", "application/json");
  headers.set("User-Agent", "money-os-desk/1.0");
  const response = await fetch(upstream, { headers, signal: AbortSignal.timeout(15000) });
  res.writeHead(response.status, { "Content-Type": response.headers.get("content-type") || "application/json" });
  if (response.body) Readable.fromWeb(response.body as import("stream/web").ReadableStream).pipe(res);
  else res.end();
}

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url || "/", "http://localhost");
  const requested = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  const file = requested.startsWith(DIST) && existsSync(requested) && statSync(requested).isFile()
    ? requested
    : path.join(DIST, "index.html");
  if (!existsSync(file)) {
    res.writeHead(404).end("Build the desk first: npm run build");
    return;
  }
  const ext = path.extname(file);
  const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
  createReadStream(file).pipe(res);
}

export function start(env: Record<string, string | undefined> = process.env): void {
  const production = env.NODE_ENV === "production";
  let vite: { middlewares: (req: IncomingMessage, res: ServerResponse, next: () => void) => void } | null = null;
  const app = express();

  app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
  app.use(
    clerkMiddleware((req) => ({
      publishableKey: publishableKeyFromHost(
        getClerkProxyHost(req) ?? "",
        process.env.CLERK_PUBLISHABLE_KEY,
      ),
    })),
  );

  app.use(async (req, res, next) => {
    if (!req.path.startsWith("/api/desk/developer")) {
      next();
      return;
    }
    if (!env.CLERK_SECRET_KEY) {
      res.status(503).json({ error: "Developer access is unavailable because sign-in is not configured." });
      return;
    }
    const { userId } = getAuth(req);
    if (!userId) {
      res.status(401).json({ error: "Sign in to check Developer Console access." });
      return;
    }
    try {
      const user = await clerkClient.users.getUser(userId);
      const role = user.publicMetadata?.role;
      const canAccess = canAccessDeveloperConsole(role);
      if (req.path === "/api/desk/developer/access") {
        res.status(200).json({ canAccess });
        return;
      }
      if (!canAccess) {
        res.status(403).json({ error: "This account is not authorized for the Developer Console." });
        return;
      }
      next();
    } catch (error) {
      console.error("Developer role check failed", error instanceof Error ? error.message : "unknown error");
      res.status(503).json({ error: "Developer access could not be verified." });
    }
  });

  app.use(async (req, res) => {
    try {
      const url = req.url || "/";
      if (url.startsWith("/api/desk")) {
        const handled = await handleApi(req, res, env);
        if (!handled) res.status(404).json({ error: "Unknown desk route" });
        return;
      }
      if (url.startsWith("/api/moneybot")) {
        await handleMoneybot(req, res, env);
        return;
      }
      if (url.startsWith("/api/kalshi")) {
        await proxyPublic(req, res, "/api/kalshi", "https://api.elections.kalshi.com/trade-api/v2");
        return;
      }
      if (url.startsWith("/api/kraken")) {
        await proxyPublic(req, res, "/api/kraken", "https://api.kraken.com/0/public");
        return;
      }
      if (!production && vite) {
        vite.middlewares(req, res, () => {
          res.writeHead(404).end();
        });
        return;
      }
      serveStatic(req, res);
    } catch (error) {
      res.writeHead(502, { "Content-Type": "text/plain" }).end(error instanceof Error ? error.message : "proxy error");
    }
  });
  const server = app.listen(PORT, HOST, () => {
    console.log(`Money desk listening on ${HOST}:${PORT}`);
  });
  if (!production) {
    void import("vite").then(async ({ createServer: createVite }) => {
      const instance = await createVite({
        root: path.join(process.cwd(), "money-os-desk"),
        server: {
          middlewareMode: true,
          allowedHosts: env.REPLIT_DEV_DOMAIN ? [env.REPLIT_DEV_DOMAIN.split(":")[0]] : undefined,
          hmr: { server },
        },
        appType: "spa",
      });
      vite = instance;
    }).catch((error) => {
      console.error("Vite middleware failed", error);
    });
  }
  const boot = path.join(deskRoot(env), "latest.json");
  let age = Number.POSITIVE_INFINITY;
  if (existsSync(boot)) {
    try {
      const report = JSON.parse(readFileSync(boot, "utf8")) as { finishedAt?: string };
      if (report.finishedAt) age = Date.now() - Date.parse(report.finishedAt);
    } catch {
      age = Number.POSITIVE_INFINITY;
    }
  }
  if (age > 55 * 60_000) {
    setTimeout(() => {
      void runScan({ env }).catch((error) => console.error("boot scan failed", error instanceof Error ? error.message : error));
    }, 2000);
  }
  startHourlyScanner(() => runScan({ env }).then(() => undefined));
  startEarlyWarningMonitor(env);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) start();
