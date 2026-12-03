import { randomUUID } from "node:crypto";
import { createS3Registry, type S3ModuleStatus, type S3RegistryModule } from "../money-os-desk/src/s3/registry.js";
import { decideAce, type AceDecision, type AceDomain } from "./ace.js";
import { keysConfigured } from "./kalshi-private.js";
import { appendCommandCenterEvent, readCommandCenterEvents } from "./store.js";
import { checkContinuity, logCycleEvent, recallDomain, type ContinuityState, type DomainRecall } from "./continuity.js";
import { routeRequest, type RouteLabel } from "./routing.js";

export type CommandCategory = "internal" | "external" | "financial" | "unsupported";
export type CommandStatus = "proposed" | "confirmed" | "declined" | "blocked" | "expired";
export type CommandTarget =
  | "home"
  | "modules"
  | "integrations"
  | "architecture"
  | "money-desk"
  | "sports-analyzer"
  | "kalshi"
  | "orders";

export type CommandRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  request: string;
  interpretation: string;
  proposedAction: string;
  category: CommandCategory;
  confirmationRequired: true;
  status: CommandStatus;
  navigationTarget: CommandTarget | null;
  resolutionNote?: string;
  /** Absent on records saved before ACE was added. */
  ace?: AceDecision;
  /** AlfonzoCore routing label (read-only). Absent on older records. */
  route?: RouteLabel;
  /** Memory-first cycle result. Absent when no file store was supplied or on older records. */
  continuity?: { logging: "ok" | "failed"; memory: DomainRecall };
};

export type IntegrationStatus = {
  id: string;
  name: string;
  status: "configured" | "not-configured" | "hosting-active" | "unavailable";
  detail: string;
  checkedAt: string;
};

export type CommandCenterStatus = {
  checkedAt: string;
  modules: Array<S3RegistryModule & { status: S3ModuleStatus }>;
  integrations: IntegrationStatus[];
  architecture: {
    replitHosting: "active" | "not-detected";
    persistence: string;
    commandProcessor: string;
    localGateway: "not-connected";
    localModels: "not-verified";
    paidAi: "optional-not-invoked";
    continuity?: ContinuityState;
  };
};

type CommandEvent = { eventType: "status-snapshot"; id: string; recordedAt: string; status: CommandCenterStatus };

const COMMAND_MAX_LENGTH = 1_000;
const PENDING_COMMAND_TTL_MS = 10 * 60 * 1_000;
const PENDING_COMMAND_LIMIT = 500;
const pendingCommands = new Map<string, CommandRecord>();

function integration(
  id: string,
  name: string,
  configured: boolean,
  detail: string,
  checkedAt: string,
): IntegrationStatus {
  return {
    id,
    name,
    status: configured ? "configured" : "not-configured",
    detail: configured ? `${detail} Configuration is present; provider health has not been checked.` : `${detail} Not configured in this app.`,
    checkedAt,
  };
}

export function buildCommandCenterStatus(
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
  root?: string,
): CommandCenterStatus {
  const checkedAt = now.toISOString();
  const replitHosting = Boolean(env.REPL_ID || env.REPLIT_DEV_DOMAIN || env.REPLIT_DOMAINS);
  const modules = createS3Registry().map((module) => {
    if (module.id === "money-desk") {
      return {
        ...module,
        status: "available" as const,
        connectionDescription: "The existing Money Desk interface and API are present. Its independent market feeds are not health-checked here.",
        lastVerifiedHealthAt: checkedAt,
      };
    }
    if (module.id === "sports-betting-analyzer") {
      return {
        ...module,
        connectionDescription: env.ODDS_API_KEY
          ? "The existing analyzer is available. Odds API configuration is present but provider health is not checked here."
          : "The existing analyzer is available, but its odds provider is not configured. It will not invent lines.",
      };
    }
    return module;
  });

  const integrations = [
    integration("grok", "Grok", Boolean(env.XAI_API_KEY), "The existing Money Desk Assistant can use xAI; DocBot does not call it.", checkedAt),
    integration("chatgpt", "ChatGPT", false, "No ChatGPT app adapter is implemented.", checkedAt),
    integration("claude", "Claude", false, "No Claude app adapter is implemented.", checkedAt),
    {
      id: "replit",
      name: "Replit",
      status: replitHosting ? "hosting-active" as const : "unavailable" as const,
      detail: replitHosting
        ? "This project is running in Replit. Hosting does not grant this app a Replit account/API connection."
        : "Replit hosting could not be verified from this app runtime.",
      checkedAt,
    },
    integration("github", "GitHub", false, "No GitHub API adapter is configured for the app; workspace connectors are separate.", checkedAt),
    integration("gitlab", "GitLab", false, "No GitLab app connector is implemented.", checkedAt),
    integration("vercel", "Vercel", false, "No Vercel app connector is implemented.", checkedAt),
    integration("supabase", "Supabase", false, "No Supabase app connector or database is configured.", checkedAt),
    integration("cursor", "Cursor", false, "No Cursor app connector is implemented.", checkedAt),
    integration("runnable", "Runnable", false, "No Runnable app connector is implemented.", checkedAt),
    integration("emergent", "Emergent", false, "No Emergent app connector is implemented.", checkedAt),
    integration("lovable", "Lovable", false, "No Lovable app connector is implemented.", checkedAt),
    integration("draftkings", "DraftKings", false, "No direct DraftKings app connection is implemented.", checkedAt),
    integration("fanduel", "FanDuel", false, "No direct FanDuel app connection is implemented.", checkedAt),
    integration("underdog", "Underdog", false, "No direct Underdog app connection is implemented.", checkedAt),
    integration(
      "kalshi",
      "Kalshi",
      keysConfigured(env),
      keysConfigured(env)
        ? "Existing public market-data and gated order code is present; the page does not test account access."
        : "Existing public market-data code is present; private account/order credentials are not configured.",
      checkedAt,
    ),
    integration("polymarket", "Polymarket", false, "No Polymarket app adapter is implemented.", checkedAt),
    integration("odds-api", "The Odds API", Boolean(env.ODDS_API_KEY), "The Sports Betting Analyzer uses this odds feed.", checkedAt),
  ];

  return {
    checkedAt,
    modules,
    integrations,
    architecture: {
      replitHosting: replitHosting ? "active" : "not-detected",
    persistence: "Module and integration status uses the existing Money Desk file store; command history stays in this browser. No new database.",
      commandProcessor: "Deterministic rules; no model or paid AI provider is called.",
      localGateway: "not-connected",
      localModels: "not-verified",
      paidAi: "optional-not-invoked",
      ...(root ? { continuity: checkContinuity(root) } : {}),
    },
  };
}

function redactRequest(input: string): string {
  return input
    .slice(0, COMMAND_MAX_LENGTH)
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gi, "[private key removed]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [credential removed]")
    .replace(/\b[\w-]*(?:api[_ -]?key|token|password|secret|private[_ -]?key)[\w-]*\b\s*(?:is|:|=)\s*["']?[^,\s"']+/gi, "[credential field removed]");
}

function findTarget(text: string): CommandTarget | null {
  const value = text.toLowerCase();
  if (/\b(?:do not|don't|never|no)\s+(?:open|show|view|check|list|navigate)\b/.test(value)) return null;
  const wantsView = /\b(open|show|view|list|check|see|display|navigate|explain|status|connected|configured)\b/.test(value);
  if (!wantsView) return null;
  if (/\b(integration|integrations|connection|connections|provider|providers|grok|chatgpt|claude|github|gitlab|vercel|supabase|cursor|runnable|emergent|lovable|draftkings|fanduel|underdog|polymarket)\b/.test(value)) return "integrations";
  if (/\b(architecture|thinkpad|local ai|gateway|system status)\b/.test(value)) return "architecture";
  if (/\b(sports|arbitrage|odds)\b/.test(value)) return "sports-analyzer";
  if (/\b(kalshi|polymarket)\b/.test(value)) return "kalshi";
  if (/\b(money desk|money bot|btc|bitcoin)\b/.test(value)) return "money-desk";
  if (/\b(modules|registry|applications|apps)\b/.test(value)) return "modules";
  if (/\b(home|dashboard|command center)\b/.test(value)) return "home";
  return null;
}

function interpretRequest(request: string): Pick<CommandRecord, "interpretation" | "proposedAction" | "category" | "navigationTarget"> {
  const value = request.toLowerCase();
  const financial = /\b(bet|wager|trade|buy|sell|stake|deposit|withdraw|transfer|order|place\s+(?:a\s+)?(?:bet|order))\b/.test(value);
  const external = /\b(connect|authorize|send|email|publish|deploy|post|purchase|checkout|pay|delete)\b/.test(value);
  const target = findTarget(value);

  if (external) {
    return {
      interpretation: "This request would require changing or contacting an external service.",
      proposedAction: "No external action is available through DocBot. Confirmation will only record the request as blocked for review.",
      category: "external",
      navigationTarget: null,
    };
  }
  if (financial) {
    return {
      interpretation: "This request could lead to a financial action. DocBot cannot place bets or trades; it can only open the existing order screen for your separate review.",
      proposedAction: "After confirmation, open the existing Money Desk order screen. No order will be sent; its current confirmation, password, and market checks remain required.",
      category: "financial",
      navigationTarget: "orders",
    };
  }
  if (target) {
    const destinations: Record<CommandTarget, string> = {
      home: "S3 Command Center home",
      modules: "module registry",
      integrations: "System & Integrations",
      architecture: "Architecture status",
      "money-desk": "existing Money Desk",
      "sports-analyzer": "existing Sports Betting Analyzer",
      kalshi: "existing Kalshi surfaces in Money Desk",
      orders: "existing order review screen",
    };
    return {
      interpretation: `This is a request to open the ${destinations[target]}.`,
      proposedAction: `After confirmation, navigate to the ${destinations[target]}.`,
      category: "internal",
      navigationTarget: target,
    };
  }
  return {
    interpretation: "I could not match this request to a supported in-app action.",
    proposedAction: "No action will run. After confirmation, the request will be saved in history for manual review.",
    category: "unsupported",
    navigationTarget: null,
  };
}

const LOGGING_BLOCKER = "Activity logging failed, so this step could not be recorded. Continuity is broken until the log is writable.";

function aceForCommand(
  category: CommandCategory,
  action: string,
  confirmed: boolean,
  now: Date,
  loggingFailed = false,
): AceDecision {
  const domain: AceDomain = category;
  const blockers = loggingFailed ? [LOGGING_BLOCKER] : [];
  if (category === "financial") {
    return decideAce({
      action,
      domain,
      evidence: [],
      blockers,
      minSupportingEvidence: 0,
      authorization: { required: true, granted: false, gate: "the Place bet approval password and market checks on the existing order screen" },
    }, now);
  }
  return decideAce({
    action,
    domain,
    evidence: [],
    blockers,
    prohibitedReason: category === "external" ? "No external connector is available through DocBot." : undefined,
    authorization: { required: true, granted: confirmed, gate: "your confirmation" },
  }, now);
}

function expireOldPreviews(now: Date): void {
  const cutoff = now.getTime() - PENDING_COMMAND_TTL_MS;
  for (const [id, command] of pendingCommands) {
    if (new Date(command.createdAt).getTime() < cutoff) pendingCommands.delete(id);
  }
  while (pendingCommands.size >= PENDING_COMMAND_LIMIT) {
    const oldestId = pendingCommands.keys().next().value as string | undefined;
    if (!oldestId) break;
    pendingCommands.delete(oldestId);
  }
}

/**
 * Preview a request. When `root` (the existing file store) is supplied, the
 * AlfonzoCore memory-first cycle runs: log received → recall same-domain outcomes →
 * interpret → log result. Only metadata is logged, never the request text.
 */
export function previewCommand(
  rawRequest: unknown,
  now = new Date(),
  root?: string,
): CommandRecord {
  if (typeof rawRequest !== "string") throw new Error("A text request is required.");
  const request = redactRequest(rawRequest).trim();
  if (!request) throw new Error("Enter a request before previewing it.");
  expireOldPreviews(now);
  const id = randomUUID();
  const route = routeRequest(request);
  const meta = { eventType: "docbot", recordedAt: now.toISOString(), commandId: id, domain: route.domain, intent: route.intent };
  const loggedReceived = root ? logCycleEvent(root, { ...meta, phase: "received" }) : true;
  const memory = root ? recallDomain(root, route.domain) : null;
  const interpretation = interpretRequest(request);
  const record: CommandRecord = {
    id,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    request,
    ...interpretation,
    confirmationRequired: true,
    status: "proposed",
    route,
  };
  const loggedResult = root
    ? logCycleEvent(root, { ...meta, phase: "result", category: record.category, status: "proposed", aceOutcome: null })
    : true;
  const loggingFailed = !(loggedReceived && loggedResult);
  record.ace = aceForCommand(interpretation.category, interpretation.proposedAction, false, now, loggingFailed);
  if (memory) record.continuity = { logging: loggingFailed ? "failed" : "ok", memory };
  pendingCommands.set(record.id, record);
  return record;
}

export function transitionCommand(
  id: unknown,
  decision: "confirm" | "decline",
  now = new Date(),
  root?: string,
): CommandRecord {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("A valid command id is required.");
  const command = pendingCommands.get(id);
  if (!command) throw new Error("This preview expired or is no longer available. Preview the request again.");
  if (now.getTime() - new Date(command.createdAt).getTime() > PENDING_COMMAND_TTL_MS) {
    pendingCommands.delete(id);
    throw new Error("This preview expired. Preview the request again.");
  }

  const confirmed = decision === "confirm";
  const meta = { eventType: "docbot", commandId: command.id, domain: command.route?.domain ?? "general", intent: command.route?.intent ?? "act" };
  const loggedReceived = root ? logCycleEvent(root, { ...meta, recordedAt: now.toISOString(), phase: "decision-received", decision }) : true;
  const status: CommandStatus = !confirmed
    ? "declined"
    : command.category === "external" || command.category === "unsupported"
      ? "blocked"
      : "confirmed";
  const resolutionNote = status === "blocked"
    ? "No external or unsupported action was executed."
    : status === "declined"
      ? "The request was declined; no action was taken."
      : command.category === "financial"
        ? "Only the existing order review screen may open. No bet or trade was submitted."
        : "Only in-app navigation is permitted.";
  let ace = confirmed
    ? aceForCommand(command.category, command.proposedAction, true, now, !loggedReceived)
    : decideAce({
        action: command.proposedAction,
        domain: command.category,
        evidence: [],
        prohibitedReason: "You declined this request.",
        authorization: { required: true, granted: false, gate: "your confirmation" },
      }, now);
  const loggedResult = root
    ? logCycleEvent(root, { ...meta, recordedAt: now.toISOString(), phase: "result", category: command.category, status, aceOutcome: ace.outcome })
    : true;
  if (confirmed && !loggedResult && loggedReceived) {
    ace = aceForCommand(command.category, command.proposedAction, true, now, true);
  }
  const loggingFailed = !(loggedReceived && loggedResult);
  const updated: CommandRecord = {
    ...command,
    updatedAt: now.toISOString(),
    status,
    resolutionNote: loggingFailed ? `${resolutionNote} Activity logging failed; this decision was not recorded on the server.` : resolutionNote,
    ace,
    ...(command.continuity ? { continuity: { ...command.continuity, logging: loggingFailed ? "failed" as const : command.continuity.logging } } : {}),
  };
  pendingCommands.delete(id);
  return updated;
}

export function persistCommandCenterStatus(root: string, status: CommandCenterStatus): void {
  const previous = readCommandCenterEvents(root, 2_000)
    .reverse()
    .find((event) => event.eventType === "status-snapshot")?.status as CommandCenterStatus | undefined;
  const stableShape = (snapshot: CommandCenterStatus) => JSON.stringify({
    modules: snapshot.modules.map(({ lastVerifiedHealthAt: _checkedAt, ...module }) => module),
    integrations: snapshot.integrations.map(({ checkedAt: _checkedAt, ...integrationRow }) => integrationRow),
    architecture: snapshot.architecture,
  });
  if (previous && stableShape(previous) === stableShape(status)) return;
  appendCommandCenterEvent(root, {
    eventType: "status-snapshot",
    id: randomUUID(),
    recordedAt: status.checkedAt,
    status,
  } satisfies CommandEvent);
}
