import { useState } from "react";
import type { FormEvent } from "react";
import type { HourlyForecastSnapshot } from "../../../../server/hourly-forecast";
import type { ProjectSurface } from "../../../../server/project-registry";
import type { RouteLabel } from "../../../../server/routing";
import type { DomainRecall } from "../../../../server/continuity";
import { CreationWorkspace } from "./CreationWorkspace";
import { HourlyForecastPanel } from "./HourlyForecastPanel";
import { EarlyWarningPanel } from "./EarlyWarningPanel";
import { SophiaChat } from "./SophiaChat";
import "./command-center-workspace.css";

export type WorkspaceModuleStatus = "Available" | "Offline" | "Planned" | "Not connected";
export type WorkspaceIntegrationStatus = "Configured" | "Not configured" | "Hosting active" | "Unavailable";
export type ExistingTarget = "money-desk" | "sports-analyzer" | "kalshi" | "orders" | "journal" | "paper-trades" | "assistant" | "moneybot-scan" | "guide";

/** Configuration flags from /api/desk/status. Booleans only; never key values. */
export type DeskConfig = { xai: boolean; kalshiKey: boolean; approvalPassword: boolean; odds: boolean };
export type CommandTarget = ExistingTarget | "home" | "modules" | "integrations" | "architecture";
export type PreviewCategory = "internal" | "external" | "financial" | "unsupported";
export type PreviewStatus = "pending" | "confirmed" | "declined" | "blocked" | "expired";

export type WorkspaceModule = {
  id: string;
  name: string;
  purpose: string;
  status: WorkspaceModuleStatus;
  explanation: string;
  capabilities?: readonly string[];
  lastCheckedAt?: string | null;
  supportedTarget?: ExistingTarget;
};

export type WorkspaceIntegration = {
  name: string;
  status: WorkspaceIntegrationStatus;
  explanation: string;
};

export type WorkspaceArchitecture = {
  checkedAt?: string | null;
  appRuntime?: string;
  appRuntimeExplanation?: string;
  notes?: readonly { label: string; value: string; explanation?: string }[];
};

export type DeveloperAccessState = "checking" | "signed-out" | "denied" | "authorized" | "unavailable";
export type DeveloperDiagnosticsSnapshot = {
  generatedAt: string;
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
    rssBytes: number;
    heapUsedBytes: number;
  };
  continuity: {
    logging: "ok" | "failed";
    memory: "ok" | "degraded";
    state: "normal" | "degraded";
    detail: string[];
  };
  activityLog: {
    fileBytes: number;
    serverOutputRetained: boolean;
    recentEvents: Array<{
      id: string | null;
      eventType: string;
      recordedAt: string | null;
      phase: string | null;
      domain: string | null;
      intent: string | null;
      status: string | null;
      aceOutcome: string | null;
    }>;
  };
};

export type WorkspaceStatusSnapshot = {
  checkedAt: string | null;
  modules: readonly WorkspaceModule[];
  integrations: readonly WorkspaceIntegration[];
  architecture: WorkspaceArchitecture;
};

export type WorkspaceScanSnapshot = {
  finishedAt?: string;
  stale?: boolean;
  pass?: unknown[];
  watch?: unknown[];
  errors?: string[];
};

export type WorkspaceNextAction = {
  title: string;
  detail: string;
  label: string;
};

export type WorkspaceMoneyBotSnapshot = {
  feedStatus: "connecting" | "live" | "stale";
  hasActionableSignal: boolean;
  currentCallLocked: boolean;
  currentCallMissed: boolean;
  paperReady: boolean;
  openPaperTrades: number;
  unverifiedSettlements: number;
};

export type CommandPreview = {
  id: string;
  createdAt: string;
  input: string;
  interpretation: string;
  proposedAction: string;
  category: PreviewCategory;
  requiresConfirmation: boolean;
  status: PreviewStatus;
  navigationTarget?: CommandTarget | null;
  resolutionNote?: string;
  ace?: { outcome: "act" | "wait" | "investigate" | "decline"; reasons: string[]; nextStep: string };
  route?: RouteLabel;
  continuity?: { logging: "ok" | "failed"; memory: DomainRecall };
};

export type CommandCenterWorkspaceProps = {
  snapshot: WorkspaceStatusSnapshot | null;
  moneyBot: WorkspaceMoneyBotSnapshot;
  scan: WorkspaceScanSnapshot | null;
  hourlyForecast: HourlyForecastSnapshot | null;
  hourlyForecastLoading: boolean;
  scanBusy: boolean;
  scanMessage: string;
  nextAction: WorkspaceNextAction;
  history: readonly CommandPreview[];
  pendingPreview: CommandPreview | null;
  projects?: readonly ProjectSurface[] | null;
  deskConfig?: DeskConfig | null;
  developerAccess: DeveloperAccessState;
  developerDiagnostics: DeveloperDiagnosticsSnapshot | null;
  developerDiagnosticsError: string | null;
  busy: boolean;
  error: string | null;
  onRefresh: () => void;
  onRunScan: () => void;
  onNextAction: () => void;
  onBackupJournal: () => void;
  onRefreshHourlyForecast: () => void;
  onPreview: (text: string) => void;
  onConfirm: (id: string) => Promise<CommandPreview | null>;
  onDecline: (id: string) => Promise<CommandPreview | null>;
  onOpenExisting: (target: ExistingTarget) => void;
  onDeveloperSignIn: () => void;
  onDeveloperSignOut: () => void;
  onRefreshDeveloperAccess: () => void;
  onRefreshDeveloperDiagnostics: () => void;
};

type View = "home" | "detail" | "integrations" | "docbot" | "architecture" | "configuration" | "sophia";
type WorkspaceGroup = "vessel" | "creation" | "palette" | "money-bot" | "code-bot" | "research";
type OperatingMode = "user" | "developer";

const PRIMARY_TABS: { id: WorkspaceGroup; label: string; description: string; planned?: true }[] = [
  { id: "money-bot", label: "Money Desk", description: "Existing financial tools in one place. Bitcoin Money Bot opens the existing Money Desk BTC functionality; it is not a newly connected external bot. Trading safeguards remain in their existing destinations." },
  { id: "creation", label: "Creation", description: "Creation Bot with Electronic Alchemy: reflection, a meaning-first poem, your own lyric bank and arrangement, optional visual direction and money planning. Every line is yours; nothing is generated." },
  { id: "palette", label: "Palette", planned: true, description: "Visual references and style exploration. This is a planned workspace; no design tools are connected." },
  { id: "vessel", label: "Vessel", planned: true, description: "Body, movement and recovery. These modules are planned; no tracking or health connection is available yet." },
];

const NON_FINANCIAL_IDS = ["vessel", "creation", "palette", "code-bot", "research", "poker-assistant"];

const MODULE_ORDER = [
  "Bitcoin Money Bot",
  "Sports Betting Analyzer",
  "Kalshi",
  "Polymarket",
  "Bitcoin Predictor",
  "Kalshi BTC 15M bot",
  "Kalshi Capitalizer",
  "Poker Assistant",
  "Palette",
  "Creation",
  "Vessel",
  "Research",
  "Code Bot",
];

const DEVELOPER_NAV: { id: View; label: string; description: string }[] = [
  { id: "architecture", label: "System Architecture", description: "Architecture, status provenance and supplied project records." },
  { id: "integrations", label: "Integrations", description: "Only integration records supplied by the application are shown." },
  { id: "docbot", label: "Logs and Diagnostics", description: "Deterministic command previews and browser-local command history." },
  { id: "configuration", label: "Testing and Configuration", description: "Available configuration flags and status checks; no tests are run here." },
];

function timestamp(value?: string | null) {
  if (!value) return "Not checked";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "Timestamp unavailable"
    : parsed.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function humanStatus(status: string) {
  return status.replace(/-/g, " ");
}

type ToolState = { label: string; tone: "ok" | "limited" | "locked" | "unknown" };

/** Every existing Money Desk screen, reachable from the Command Center. No new tools. */
function MoneyBotTools({ config, onOpen }: { config: DeskConfig | null; onOpen: (target: ExistingTarget) => void }) {
  const known = config !== null;
  const state = (ok: boolean, okLabel: string, notLabel: string, notTone: ToolState["tone"] = "limited"): ToolState =>
    !known ? { label: "Setup not checked", tone: "unknown" } : ok ? { label: okLabel, tone: "ok" } : { label: notLabel, tone: notTone };
  const tools: Array<{ target: ExistingTarget; name: string; detail: string; state: ToolState }> = [
    { target: "money-desk", name: "BTC 15", detail: "15-minute Bitcoin desk: public Kraken and Kalshi feeds, call journal and paper trades (kept in this browser).", state: { label: "Works without keys", tone: "ok" } },
    { target: "kalshi", name: "Hourly picks", detail: "Reads the saved hourly scan. An empty scan shows as empty.", state: { label: "Works without keys", tone: "ok" } },
    { target: "moneybot-scan", name: "Money Bot scan", detail: "Quarter-Kelly suggestions from a scan file. Dry run only; nothing is sent.", state: { label: "Dry run only", tone: "ok" } },
    { target: "sports-analyzer", name: "Sports arb", detail: "Sportsbook line comparison.", state: state(Boolean(config?.odds), "Odds key set", "Unavailable: odds key not set") },
    { target: "assistant", name: "Sophia chat", detail: "General Command Center conversation with Grok or a local Ollama model.", state: { label: "Open Sophia", tone: "ok" } },
    { target: "orders", name: "Place bet", detail: "Kalshi order screen. Needs Kalshi keys and the approval password; refuses orders otherwise.", state: state(Boolean(config?.kalshiKey && config?.approvalPassword), "Gated by password", "Locked: keys or password not set", "locked") },
    { target: "guide", name: "How to use", detail: "Step-by-step guide to the desk.", state: { label: "Available", tone: "ok" } },
  ];
  return (
    <section className="ccw-tools" aria-label="Money Bot tools">
      <div className="ccw-section-head"><h2>All Money Bot tools</h2><span>{known ? "Setup checked on load" : "Setup not checked"}</span></div>
      <div className="ccw-tools-grid">
        {tools.map((tool) => (
          <article className="ccw-tool" key={tool.target}>
            <div className="ccw-tool-top"><strong>{tool.name}</strong><span className="ccw-tool-state" data-tone={tool.state.tone}>{tool.state.label}</span></div>
            <p>{tool.detail}</p>
            <button type="button" className="ccw-button ccw-compact" onClick={() => onOpen(tool.target)}>Go to {tool.name}</button>
          </article>
        ))}
      </div>
    </section>
  );
}

function Status({ value }: { value: string }) {
  return <span className="ccw-status" data-state={value}>{value}</span>;
}

function CommandPreviewCard({
  preview,
  busy,
  onConfirm,
  onDecline,
}: {
  preview: CommandPreview;
  busy: boolean;
  onConfirm: (id: string) => Promise<CommandPreview | null>;
  onDecline: (id: string) => Promise<CommandPreview | null>;
}) {
  const externalOrFinancial = preview.category === "external" || preview.category === "financial";
  const isPending = preview.status === "pending";
  return (
    <section className="ccw-panel ccw-preview" aria-label="Command review">
      <div className="ccw-panel-head">
        <h2>Review before proceeding</h2>
        <span className="ccw-tag" data-state={preview.status}>{humanStatus(preview.status)}</span>
      </div>
      <div className="ccw-panel-body ccw-preview-grid">
        <div className="ccw-preview-field"><label>Request</label><p>{preview.input}</p></div>
        <div className="ccw-preview-field"><label>Plain-language interpretation</label><p>{preview.interpretation}</p></div>
        <div className="ccw-preview-field"><label>Proposed action</label><p>{preview.proposedAction}</p></div>
        <div className="ccw-fact">
          <dt>Category</dt><dd>{preview.category}</dd>
        </div>
        {preview.ace && (
          <div className="ccw-fact" data-testid="ace-decision">
            <dt>ACE decision</dt><dd><strong>{preview.ace.outcome}</strong> — {preview.ace.nextStep}</dd>
          </div>
        )}
        {preview.route && (
          <div className="ccw-fact" data-testid="route-label">
            <dt>Routing</dt>
            <dd>
              {preview.route.intent === "retrieve" ? "Retrieve" : "Act"} · {preview.route.domain} · {preview.route.path.join(" › ")}
              {preview.route.relatedProjects.length ? ` · related records: ${preview.route.relatedProjects.map((p) => p.name).join(", ")}` : ""}
              <br /><span className="ccw-helper">{preview.route.rule} Routed by Sophia's AlfonzoCore kernel. Label only; nothing runs.</span>
            </dd>
          </div>
        )}
        {preview.continuity && (
          <div className="ccw-fact" data-testid="memory-recall">
            <dt>Memory</dt>
            <dd>
              {preview.continuity.logging === "failed"
                ? "Degraded: this step could not be logged."
                : preview.continuity.memory.status === "degraded"
                  ? "Degraded: earlier outcomes could not be read."
                  : preview.continuity.memory.priorCount
                    ? `${preview.continuity.memory.priorCount} earlier ${preview.route?.domain ?? ""} request${preview.continuity.memory.priorCount === 1 ? "" : "s"}; last: ${preview.continuity.memory.recent[0]?.status ?? "unknown"}${preview.continuity.memory.recent[0]?.aceOutcome ? ` (ACE ${preview.continuity.memory.recent[0].aceOutcome})` : ""}.`
                    : "No earlier requests in this area. Logged."}
            </dd>
          </div>
        )}
        <div className="ccw-fact">
          <dt>Confirmation</dt><dd>{preview.requiresConfirmation ? "Required" : "Not required by this preview"}</dd>
        </div>
        {externalOrFinancial && (
          <div className="ccw-review-alert">
            DocBot cannot execute external or financial requests. Confirming this review does not place an order or bet.
            Any action must use the existing destination and its safeguards.
          </div>
        )}
        {!externalOrFinancial && preview.category === "unsupported" && (
          <div className="ccw-review-alert">This request is unsupported. Confirmation cannot make it executable.</div>
        )}
        <div className="ccw-review-actions">
          {isPending && <button type="button" className="ccw-button ccw-button-primary" disabled={busy} onClick={() => onConfirm(preview.id)}>Confirm review</button>}
          {isPending && <button type="button" className="ccw-button ccw-button-danger" disabled={busy} onClick={() => onDecline(preview.id)}>Decline</button>}
        </div>
        <p className="ccw-helper">Confirmation records your decision only. It never implies an order or bet was placed.</p>
      </div>
    </section>
  );
}

export function CommandCenterWorkspace({
  snapshot,
  moneyBot,
  scan,
  hourlyForecast,
  hourlyForecastLoading,
  scanBusy,
  scanMessage,
  nextAction,
  history,
  pendingPreview,
  projects = null,
  deskConfig = null,
  developerAccess,
  developerDiagnostics,
  developerDiagnosticsError,
  busy,
  error,
  onRefresh,
  onRunScan,
  onNextAction,
  onBackupJournal,
  onRefreshHourlyForecast,
  onPreview,
  onConfirm,
  onDecline,
  onOpenExisting,
  onDeveloperSignIn,
  onDeveloperSignOut,
  onRefreshDeveloperAccess,
  onRefreshDeveloperDiagnostics,
}: CommandCenterWorkspaceProps) {
  const [view, setView] = useState<View>("home");
  const [mode, setMode] = useState<OperatingMode>("user");
  const [group, setGroup] = useState<WorkspaceGroup>("money-bot");
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [request, setRequest] = useState("");
  const modules = snapshot?.modules ?? [];
  const integrations = snapshot?.integrations ?? [];
  // Keep the existing record/route even when an older snapshot still calls it Money Desk.
  const displayModules = modules.map((module) => module.id === "money-desk"
    ? { ...module, name: "Bitcoin Money Bot" }
    : module);
  const groupModules = displayModules.filter((module) => group === "money-bot"
    ? !NON_FINANCIAL_IDS.includes(module.id)
    : module.id === group);
  const orderedModules = [...groupModules].sort((a, b) => {
    const rank = (name: string) => {
      const index = MODULE_ORDER.indexOf(name);
      return index < 0 ? MODULE_ORDER.length : index;
    };
    return rank(a.name) - rank(b.name);
  });
  const selectedModule = displayModules.find((module) => module.id === selectedModuleId) ?? null;
  const groupLabel = PRIMARY_TABS.find((tab) => tab.id === group)?.label ?? "Research";
  const groupDescription = PRIMARY_TABS.find((tab) => tab.id === group)?.description
    ?? "Research is a secondary workspace. Planned records do not imply connected research tools.";

  const submitRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = request.trim();
    if (!text || busy) return;
    onPreview(text);
  };

  const confirmAndNavigate = async (id: string) => {
    const updated = await onConfirm(id);
    if (!updated || updated.status !== "confirmed" || !updated.navigationTarget) return updated;
    const target = updated.navigationTarget;
    if (target === "home" || target === "modules") {
      setGroup("money-bot");
      setSelectedModuleId(null);
      setView("home");
    } else if (target === "integrations" || target === "architecture") {
      setMode("developer");
      setSelectedModuleId(null);
      setView(target);
    } else {
      onOpenExisting(target);
    }
    return updated;
  };

  const showModule = (id: string) => {
    setSelectedModuleId(id);
    setView("detail");
  };

  const title: Record<View, string> = {
    home: groupLabel,
    detail: selectedModule?.name ?? "Module details",
    integrations: "Integrations",
    docbot: "Logs and Diagnostics",
    architecture: "System Architecture",
    configuration: "Testing and Configuration",
    sophia: "Sophia",
  };

  return (
    <div className="ccw">
      <header className="ccw-topbar">
        <div className="ccw-brand">
          <div className="ccw-mark" aria-hidden="true">S3</div>
          <div><div className="ccw-brand-name">Sophia Command Center</div><div className="ccw-brand-sub">Sophia operates · AlfonzoCore kernel</div></div>
        </div>
        <div className="ccw-top-meta">
          <div className="ccw-checked">{snapshot ? `STATUS CHECKED · ${timestamp(snapshot.checkedAt)}` : "STATUS SNAPSHOT · NOT AVAILABLE"}</div>
          <button type="button" className="ccw-button ccw-compact" onClick={onRefresh} disabled={busy}>Refresh status</button>
          {mode === "developer" && developerAccess === "authorized" && (
            <button type="button" className="ccw-button ccw-compact" onClick={onDeveloperSignOut}>Sign out</button>
          )}
        </div>
      </header>

      <nav className="ccw-mode-switch" aria-label="Operating modes">
        <button type="button" aria-current={mode === "user" ? "page" : undefined} onClick={() => { setMode("user"); setView("home"); setGroup("money-bot"); setSelectedModuleId(null); }}>
          <span className="ccw-mode-index">01</span><span><strong>User Workspace</strong><small>Everyday tools</small></span>
        </button>
        <button type="button" aria-current={mode === "developer" ? "page" : undefined} onClick={() => { setMode("developer"); setView("architecture"); setSelectedModuleId(null); }}>
          <span className="ccw-mode-index">02</span><span><strong>Developer Console</strong><small>System operations</small></span>
        </button>
      </nav>
      <nav className="ccw-nav" aria-label={mode === "user" ? "User Workspace" : "Developer Console"}>
        {mode === "user" ? PRIMARY_TABS.map((item) => (
          <button type="button" key={item.id} aria-current={(view === "home" || view === "detail") && group === item.id ? "page" : undefined} onClick={() => { setGroup(item.id); setSelectedModuleId(null); setView("home"); }}>
            {item.label}{item.planned && <span className="ccw-nav-planned"> · planned</span>}
          </button>
        )) : DEVELOPER_NAV.map((item) => (
          <button type="button" key={item.id} aria-current={view === item.id ? "page" : undefined} onClick={() => { setSelectedModuleId(null); setView(item.id); }} title={item.description}>
            {item.label}
          </button>
        ))}
      </nav>

      {mode === "developer" && developerAccess !== "authorized" ? (
        <main className="ccw-wrap ccw-access-gate">
          <section className="ccw-panel">
            <div className="ccw-panel-head">
              <h1>Developer Console access</h1>
              <Status value={developerAccess === "checking" ? "Checking" : developerAccess === "denied" ? "Not authorized" : developerAccess === "signed-out" ? "Sign-in required" : "Unavailable"} />
            </div>
            <div className="ccw-panel-body">
              <p>
                {developerAccess === "checking" && "Checking the signed-in account's Developer role with the server."}
                {developerAccess === "signed-out" && "Sign in with the authorized account to open system architecture, integrations, diagnostics, and configuration."}
                {developerAccess === "denied" && "This signed-in account does not have the Developer role. User Workspace remains available."}
                {developerAccess === "unavailable" && "Developer access cannot be verified right now. No developer data is shown."}
              </p>
              <div className="ccw-actions">
                {developerAccess === "signed-out" && <button type="button" className="ccw-button ccw-button-primary" onClick={onDeveloperSignIn}>Sign in</button>}
                {developerAccess === "denied" && <button type="button" className="ccw-button" onClick={onDeveloperSignOut}>Sign out</button>}
                {developerAccess !== "checking" && <button type="button" className="ccw-button" onClick={onRefreshDeveloperAccess}>Check access again</button>}
              </div>
            </div>
          </section>
        </main>
      ) : (
      <main className="ccw-wrap ccw-reveal">
        <div className="ccw-heading">
          <div>
            <div className="ccw-eyebrow">{mode === "user" ? "User Workspace / Personal system" : "Developer Console / Operational records"}</div>
            <h1>{title[view]}</h1>
            <p>
              {view === "home" && groupDescription}
              {view === "detail" && "Module record from the current status snapshot. Details are informational unless an existing destination is explicitly available."}
              {view === "integrations" && "App-side connection state only. This inventory includes only records supplied by the current status snapshot."}
              {view === "docbot" && "Deterministic command previews and browser-local history. This view does not execute commands or invoke an AI model."}
              {view === "architecture" && "Boundaries and verified status, without implying that a tool or model is connected when it is not."}
              {view === "configuration" && "Configuration flags supplied by the parent application. No test runner, configuration editor, or new connection is provided here."}
              {view === "sophia" && "Chat with Sophia using an available Grok or local Ollama model. ACE is the decision framework; AlfonzoCore is the kernel."}
            </p>
          </div>
          {view === "detail" && <button type="button" className="ccw-button" onClick={() => setView("home")}>Back to {groupLabel}</button>}
        </div>

        {error && <div className="ccw-error" role="alert"><span>{error}</span><button type="button" className="ccw-button ccw-compact" onClick={onRefresh} disabled={busy}>Retry status</button></div>}

        {view === "home" && (
          <>
            {group === "money-bot" && (
              <section className="ccw-next-action" aria-label="Next action">
                <div className="ccw-next-copy">
                  <div className="ccw-eyebrow">Next action</div>
                  <h2>{nextAction.title}</h2>
                  <p>{nextAction.detail}</p>
                  {scanMessage && <p className="ccw-next-message" role="status">{scanMessage}</p>}
                </div>
                <button
                  type="button"
                  className="ccw-button ccw-button-primary"
                  onClick={onNextAction}
                  disabled={scanBusy && nextAction.label.includes("Scanning")}
                >
                  {nextAction.label}
                </button>
              </section>
            )}
            {group === "money-bot" && (
              <section className="ccw-workflow" aria-label="Money Bot workflow">
                <div className="ccw-workflow-step">
                  <span>01 · Research</span>
                  <strong>{scan?.finishedAt ? `${(scan.pass ?? []).length} PASS · ${(scan.watch ?? []).length} WATCH` : "No completed scan"}</strong>
                  <button type="button" className="ccw-button ccw-compact" onClick={onRunScan} disabled={scanBusy}>{scanBusy ? "Scanning…" : "Run market scan"}</button>
                </div>
                <div className="ccw-workflow-step">
                  <span>02 · Review</span>
                  <strong>{moneyBot.feedStatus === "live" ? (moneyBot.currentCallMissed ? "Missed · no signal backfilled" : moneyBot.currentCallLocked ? "Call already locked" : moneyBot.hasActionableSignal ? "Fresh call available" : "No valid signal") : "Feed is not fresh"}</strong>
                  <button type="button" className="ccw-button ccw-compact" onClick={() => onOpenExisting("money-desk")}>Review BTC signal</button>
                </div>
                <div className="ccw-workflow-step">
                  <span>03 · Paper</span>
                  <strong>{moneyBot.openPaperTrades ? `${moneyBot.openPaperTrades} open position${moneyBot.openPaperTrades === 1 ? "" : "s"}` : moneyBot.paperReady ? "Paper entry available" : "Waiting for valid inputs"}</strong>
                  <button type="button" className="ccw-button ccw-compact" onClick={() => onOpenExisting(moneyBot.openPaperTrades ? "paper-trades" : "money-desk")}>
                    {moneyBot.openPaperTrades ? "Review paper log" : "Open paper entry"}
                  </button>
                </div>
                <div className="ccw-workflow-backup">
                  <span>Browser-local records · export before clearing browser data</span>
                  <button type="button" className="ccw-button ccw-compact" onClick={onBackupJournal}>Backup Journal</button>
                </div>
              </section>
            )}
            {group === "creation" && <CreationWorkspace />}
            {group === "money-bot" && <MoneyBotTools config={deskConfig} onOpen={(target) => {
              if (target === "assistant") setView("sophia");
              else onOpenExisting(target);
            }} />}
            {group === "money-bot" && <EarlyWarningPanel />}
            {group === "money-bot" && (
              <HourlyForecastPanel
                snapshot={hourlyForecast}
                loading={hourlyForecastLoading}
                onRefresh={onRefreshHourlyForecast}
              />
            )}
            <section className="ccw-overview">
              <div className="ccw-overview-copy">
                <div className="ccw-eyebrow">{groupLabel} / Operating picture</div>
                <h2>{group === "money-bot" ? "Know what works. Keep the boundary visible." : "Planned modules. Clear boundaries."}</h2>
                <p>{group === "money-bot" ? "Only data supplied by the application is shown as current. Existing destinations retain their own confirmation and trading safeguards." : "Select a module record below to inspect its planned scope. No connection, model readiness or executable capability is implied."}</p>
              </div>
              <div className="ccw-signal-list">
                <div className="ccw-signal"><span>Workspace modules</span><strong>{snapshot ? groupModules.length : "—"}</strong></div>
                <div className="ccw-signal"><span>Integration records</span><strong>{snapshot ? integrations.length : "—"}</strong></div>
                <div className="ccw-signal"><span>Last status check</span><strong>{snapshot ? timestamp(snapshot.checkedAt) : "Not available"}</strong></div>
              </div>
            </section>

            <div className="ccw-section-head"><h2>{groupLabel} available modules</h2><span>{snapshot ? `${groupModules.filter((module) => module.status === "Available").length} available` : "Waiting for status snapshot"}</span></div>
            <section className="ccw-module-list" aria-label={`${groupLabel} modules`}>
              {!snapshot ? <><div className="ccw-skeleton" /><div className="ccw-skeleton" /><div className="ccw-skeleton" /></> :
                orderedModules.filter((module) => module.status === "Available").length ? orderedModules.filter((module) => module.status === "Available").map((module, index) => (
                  <article className="ccw-module" key={module.id}>
                    <span className="ccw-index">{String(index + 1).padStart(2, "0")}</span>
                    <div><div className="ccw-module-name">{module.name}</div><div className="ccw-module-copy">{module.purpose}</div></div>
                    <Status value={module.status} />
                    <div className="ccw-row-actions">
                      <button type="button" className="ccw-button ccw-compact" onClick={() => showModule(module.id)}>Details</button>
                      {module.supportedTarget && <button type="button" className="ccw-button ccw-compact ccw-launch" onClick={() => onOpenExisting(module.supportedTarget!)}>Open {module.name}</button>}
                    </div>
                  </article>
                )) : <div className="ccw-empty">No available module records for {groupLabel} were supplied in the current status snapshot.</div>}
            </section>
            {snapshot && orderedModules.some((module) => module.status !== "Available") && (
              <details className="ccw-planned-drawer">
                <summary>Not connected / planned <span>{orderedModules.filter((module) => module.status !== "Available").length}</span></summary>
                <section className="ccw-module-list" aria-label="Not connected or planned modules">
                  {orderedModules.filter((module) => module.status !== "Available").map((module, index) => (
                    <article className="ccw-module" key={module.id}>
                      <span className="ccw-index">{String(index + 1).padStart(2, "0")}</span>
                      <div><div className="ccw-module-name">{module.name}</div><div className="ccw-module-copy">{module.purpose}</div></div>
                      <Status value={module.status} />
                      <div className="ccw-row-actions"><button type="button" className="ccw-button ccw-compact" onClick={() => showModule(module.id)}>Details</button></div>
                    </article>
                  ))}
                </section>
              </details>
            )}
            {group === "money-bot" && (
              <section className="ccw-unavailable" aria-label="Other planned workspaces">
                <div className="ccw-section-head"><h2>Other planned departments</h2><span>Unavailable · not connected</span></div>
                <div className="ccw-unavailable-list">
                  <div><strong>Poker</strong><span>Planned poker study and hand review. No connected functionality.</span><Status value="Planned" /></div>
                  <div><strong>Research</strong><span>Planned research organization. No connected functionality.</span><Status value="Planned" /></div>
                  <div><strong>Code Bot</strong><span>Planned coding assistance. No AI model, repository connection, or code execution.</span><Status value="Planned" /></div>
                </div>
              </section>
            )}
            <div className="ccw-footer">Working status is supplied by the parent application. Planned, offline, and unconnected modules are not launch claims.</div>
          </>
        )}

        {view === "detail" && (
          selectedModule ? <div className="ccw-detail-grid">
            <section className="ccw-panel">
              <div className="ccw-panel-head"><h2>Connection record</h2><Status value={selectedModule.status} /></div>
              <div className="ccw-panel-body"><dl className="ccw-facts">
                <div className="ccw-fact"><dt>Purpose</dt><dd>{selectedModule.purpose}</dd></div>
                <div className="ccw-fact"><dt>Current explanation</dt><dd>{selectedModule.explanation}</dd></div>
                <div className="ccw-fact"><dt>Last checked</dt><dd>{timestamp(selectedModule.lastCheckedAt)}</dd></div>
                <div className="ccw-fact"><dt>Module status</dt><dd>{selectedModule.status}</dd></div>
              </dl>
                {selectedModule.supportedTarget && <div className="ccw-actions" style={{ marginTop: 16 }}><button type="button" className="ccw-button ccw-button-primary" onClick={() => onOpenExisting(selectedModule.supportedTarget!)}>Open existing destination</button></div>}
              </div>
            </section>
            <section className="ccw-panel">
              <div className="ccw-panel-head"><h2>Confirmed capabilities</h2></div>
              <div className="ccw-panel-body">{selectedModule.capabilities?.length
                ? <ul className="ccw-capabilities">{selectedModule.capabilities.map((capability) => <li key={capability}>{capability}</li>)}</ul>
                : <div className="ccw-empty">No capabilities were supplied for this module.</div>}
              </div>
            </section>
          </div> : <div className="ccw-empty">This module is not present in the latest snapshot. Return to the registry to choose a supplied module.</div>
        )}

        {view === "integrations" && (
          <>
            <div className="ccw-runtime-note"><strong>App-runtime boundary.</strong> A Replit workspace connector may be available to the Replit workspace or its agent, but it is not automatically available to this running application. No credential values are displayed here.</div>
            <div className="ccw-section-head"><h2>Integration inventory</h2><span>{snapshot ? `${integrations.length} supplied records` : "Waiting for status snapshot"}</span></div>
            {!snapshot ? <div className="ccw-module-list"><div className="ccw-skeleton" /><div className="ccw-skeleton" /><div className="ccw-skeleton" /></div> :
              <section className="ccw-integration-grid" aria-label="Integration inventory">
                {integrations.length ? integrations.map((item) => (
                  <article className="ccw-integration" key={item.name}>
                    <div className="ccw-integration-name">{item.name}</div>
                    <Status value={item.status} />
                    <div className="ccw-integration-copy">{item.explanation}</div>
                  </article>
                )) : <div className="ccw-empty">No integration records were supplied in the current status snapshot.</div>}
              </section>}
            <p className="ccw-footer">Status is specific to this app runtime. No connection is created from this screen.</p>
          </>
        )}

        {view === "configuration" && (
          <div className="ccw-configuration-grid">
            <section className="ccw-panel">
              <div className="ccw-panel-head"><h2>Money Desk configuration checks</h2><span className="ccw-tag">{deskConfig ? "Supplied status" : "Not checked"}</span></div>
              <div className="ccw-panel-body">
                {deskConfig ? <dl className="ccw-config-list">
                  <div><dt>xAI key</dt><dd>{deskConfig.xai ? "Configured" : "Not configured"}</dd></div>
                  <div><dt>Kalshi key</dt><dd>{deskConfig.kalshiKey ? "Configured" : "Not configured"}</dd></div>
                  <div><dt>Order approval password</dt><dd>{deskConfig.approvalPassword ? "Configured" : "Not configured"}</dd></div>
                  <div><dt>Odds provider</dt><dd>{deskConfig.odds ? "Configured" : "Not configured"}</dd></div>
                </dl> : <div className="ccw-empty">Configuration status was not supplied. No credential values are displayed.</div>}
              </div>
            </section>
            <section className="ccw-panel">
              <div className="ccw-panel-head"><h2>Verification boundary</h2></div>
              <div className="ccw-panel-body">
                <p className="ccw-config-note">This screen reads the parent-supplied status only. It does not execute tests, edit configuration, reveal secrets, or make network connections.</p>
                <div className="ccw-config-meta"><span>Workspace snapshot</span><strong>{snapshot ? timestamp(snapshot.checkedAt) : "Not available"}</strong></div>
              </div>
            </section>
          </div>
        )}

        {view === "docbot" && (
          <>
          <div className="ccw-doc-layout">
            <div>
              <section className="ccw-panel">
                <div className="ccw-panel-head"><h2>Describe what you want done</h2><span className="ccw-tag">Deterministic preview</span></div>
                <div className="ccw-panel-body">
                  <form onSubmit={submitRequest}>
                    <label className="ccw-eyebrow" htmlFor="ccw-request">Natural-language request</label>
                    <textarea id="ccw-request" className="ccw-textarea" value={request} onChange={(event) => setRequest(event.target.value)} placeholder="Describe a request for the command preview to interpret." disabled={busy} />
                    <div className="ccw-form-actions">
                      <button type="button" className="ccw-example" onClick={() => setRequest("Open the existing Money Desk.")}>Example request: “Open the existing Money Desk.”</button>
                      <button type="submit" className="ccw-button ccw-button-primary" disabled={busy || !request.trim()}>{busy ? "Preparing preview" : "Preview request"}</button>
                    </div>
                  </form>
                  <p className="ccw-helper">The example only fills the input. Preview uses deterministic rules and does not execute a command. Command history is saved only in this browser; do not enter passwords, API keys, or private keys.</p>
                </div>
              </section>
              {pendingPreview && <CommandPreviewCard preview={pendingPreview} busy={busy} onConfirm={confirmAndNavigate} onDecline={onDecline} />}
            </div>

            <section className="ccw-panel">
                <div className="ccw-panel-head"><h2>Command history</h2><span className="ccw-tag">{history.length} in this browser</span></div>
              <div className="ccw-panel-body">
                {history.length ? <div className="ccw-history">
                  {history.map((item) => <article className="ccw-history-row" key={item.id}>
                    <div className="ccw-history-top"><div className="ccw-history-text">{item.input}</div><span className="ccw-tag" data-state={item.status}>{humanStatus(item.status)}</span></div>
                    <div className="ccw-history-meta">{timestamp(item.createdAt)} · {item.category} · {item.requiresConfirmation ? "confirmation required" : "no confirmation required"}</div>
                    <div className="ccw-history-copy">{item.interpretation}</div>
                      {item.resolutionNote && <div className="ccw-history-copy">{item.resolutionNote}</div>}
                  </article>)}
                </div> : <div className="ccw-empty">No command history is saved in this browser yet.</div>}
              </div>
            </section>
          </div>
          <section className="ccw-panel ccw-diagnostics-panel" aria-label="Application diagnostics">
            <div className="ccw-panel-head">
              <h2>Application diagnostics</h2>
              <div className="ccw-actions">
                <span className="ccw-tag">{developerDiagnostics ? `Updated ${timestamp(developerDiagnostics.generatedAt)}` : "Not loaded"}</span>
                <button type="button" className="ccw-button ccw-compact" onClick={onRefreshDeveloperDiagnostics}>Refresh diagnostics</button>
              </div>
            </div>
            <div className="ccw-panel-body">
              {developerDiagnosticsError && <div className="ccw-error" role="alert">{developerDiagnosticsError}</div>}
              {!developerDiagnostics ? <div className="ccw-empty">Diagnostics have not been loaded from the protected server endpoint.</div> : (
                <>
                  <dl className="ccw-diagnostics-grid">
                    <div><dt>Runtime</dt><dd>{developerDiagnostics.runtime.nodeVersion}</dd></div>
                    <div><dt>Uptime</dt><dd>{Math.floor(developerDiagnostics.runtime.uptimeSeconds / 60)} min</dd></div>
                    <div><dt>Memory in use</dt><dd>{(developerDiagnostics.runtime.rssBytes / 1024 / 1024).toFixed(1)} MB</dd></div>
                    <div><dt>Activity log</dt><dd>{developerDiagnostics.activityLog.fileBytes.toLocaleString()} bytes</dd></div>
                    <div><dt>Continuity</dt><dd>{developerDiagnostics.continuity.state}</dd></div>
                    <div><dt>Recent events</dt><dd>{developerDiagnostics.activityLog.recentEvents.length}</dd></div>
                  </dl>
                  <div className="ccw-diagnostic-detail">
                    <strong>Shared activity and memory</strong>
                    {developerDiagnostics.continuity.detail.map((detail) => <p key={detail}>{detail}</p>)}
                  </div>
                  <div className="ccw-section-head"><h3>Recent command activity</h3><span>Metadata only</span></div>
                  {developerDiagnostics.activityLog.recentEvents.length ? (
                    <div className="ccw-diagnostic-events">
                      {developerDiagnostics.activityLog.recentEvents.map((event, index) => (
                        <article key={event.id ?? `${event.eventType}-${index}`}>
                          <strong>{event.eventType}{event.phase ? ` · ${event.phase}` : ""}</strong>
                          <span>{timestamp(event.recordedAt)}</span>
                          <small>{[event.domain, event.intent, event.status, event.aceOutcome ? `ACE ${event.aceOutcome}` : null].filter(Boolean).join(" · ") || "No additional event metadata"}</small>
                        </article>
                      ))}
                    </div>
                  ) : <div className="ccw-empty">No command activity is recorded in the server event log.</div>}
                  <p className="ccw-helper">Request text and secrets are excluded. This app does not retain server stdout or stderr; Replit workflow logs remain separate.</p>
                </>
              )}
            </div>
          </section>
          </>
        )}

        {view === "sophia" && <SophiaChat />}

        {view === "architecture" && (
          <>
            <div className="ccw-architecture-grid">
              <section className="ccw-architecture-card">
                <h2>ThinkPad gateway</h2><strong>Not connected</strong>
                <p>The local gateway is not connected to this application. No local inference route is claimed.</p>
              </section>
              <section className="ccw-architecture-card">
                <h2>Local models</h2><strong>Not verified</strong>
                <p>Local models are not verified. This workspace does not treat their availability as established.</p>
              </section>
              <section className="ccw-architecture-card">
                <h2>DocBot execution model</h2><strong>Deterministic preview</strong>
                <p>DocBot parses a request into a reviewable preview in this release. It does not invoke OpenAI, Grok, Claude, or a local model.</p>
              </section>
              <section className="ccw-architecture-card">
                <h2>Application runtime</h2><strong>{snapshot?.architecture.appRuntime ?? "Status not supplied"}</strong>
                <p>{snapshot?.architecture.appRuntimeExplanation ?? "The parent has not supplied an app-runtime connection description."}</p>
              </section>
              {snapshot?.architecture.notes?.map((note) => (
                <section className="ccw-architecture-card" key={note.label}>
                  <h2>{note.label}</h2><strong>{note.value}</strong>{note.explanation && <p>{note.explanation}</p>}
                </section>
              ))}
              <section className="ccw-architecture-card ccw-architecture-wide" aria-label="Project registry">
                <h2>How it fits together</h2>
                <strong>Command Center › Sophia › AlfonzoCore kernel</strong>
                <p>The Command Center (this app) is the container. Sophia runs inside it. AlfonzoCore is Sophia's kernel. Everything else is an outside project record. Migrated from AlfonzoCore on GitHub (commit b968ffb). The three Replit AlfonzoCore projects could not be read and are not merged.</p>
                {projects && <ul className="ccw-registry ccw-hierarchy">
                  {projects.filter((project) => project.layer !== "surface").map((project) => (
                    <li key={project.id} data-layer={project.layer}>
                      <span className="ccw-registry-name">{project.name}</span>
                      <span className="ccw-registry-meta">{project.layer === "container" ? "container" : project.layer === "sophia" ? "inside Command Center" : "inside Sophia"} · {project.verification === "this-app" ? "this app" : "partly in this app"}</span>
                      <span className="ccw-registry-notes">{project.inApp} {project.notes}</span>
                    </li>
                  ))}
                </ul>}
                <h2 style={{ marginTop: 22 }}>Outside projects</h2>
                <strong>{projects ? `${projects.filter((project) => project.layer === "surface").length} records, none connected` : "Not loaded"}</strong>
                <p>Every status below is AlfonzoCore's last claim, not a connection or health check.</p>
                {projects && <ul className="ccw-registry">
                  {projects.filter((project) => project.layer === "surface").map((project) => (
                    <li key={project.id}>
                      <span className="ccw-registry-name">{project.name}</span>
                      <span className="ccw-registry-meta">{project.domain} · source said: {project.sourceClaim === "none" ? "no status" : project.sourceClaim.replace("_", " ")} · not verified</span>
                      <span className="ccw-registry-notes">{project.notes}</span>
                    </li>
                  ))}
                </ul>}
              </section>
              <section className="ccw-architecture-card ccw-architecture-wide">
                <h2>Status provenance</h2><strong>{snapshot ? "Parent-supplied snapshot" : "No current snapshot"}</strong>
                <p>Last status check: {timestamp(snapshot?.architecture.checkedAt ?? snapshot?.checkedAt)}. Missing records remain missing; this view does not run health checks or create connections.</p>
              </section>
            </div>
            <p className="ccw-footer">No fabricated health, model readiness, external access, or trading outcome is shown.</p>
          </>
        )}
      </main>
      )}
    </div>
  );
}

export default CommandCenterWorkspace;
