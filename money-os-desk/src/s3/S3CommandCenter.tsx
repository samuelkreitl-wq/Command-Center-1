import { useCallback, useEffect, useState } from "react";
import { useAuthSession } from "../lib/auth-session";
import { useLocation } from "wouter";
import type { CommandRecord, CommandCenterStatus } from "../../../server/command-center";
import type { HourlyForecastSnapshot } from "../../../server/hourly-forecast";
import type { ProjectSurface } from "../../../server/project-registry";
import { expirePendingCommandHistory, saveCommandRecord } from "../lib/command-center-storage";
import { downloadJournalBackup } from "../lib/journal-backup";
import {
  CommandCenterWorkspace,
  type CommandPreview as WorkspaceCommand,
  type DeskConfig,
  type DeveloperAccessState,
  type DeveloperDiagnosticsSnapshot,
  type ExistingTarget,
  type WorkspaceMoneyBotSnapshot,
  type WorkspaceNextAction,
  type WorkspaceScanSnapshot,
  type WorkspaceStatusSnapshot,
} from "./consolidation-ui/CommandCenterWorkspace";
import { deskAuthHeaders } from "../lib/desk-auth";

export type S3CommandCenterProps = {
  onOpenExisting: (target: ExistingTarget) => void;
  moneyBot: WorkspaceMoneyBotSnapshot;
};

type ScanSnapshot = WorkspaceScanSnapshot;

type JsonResponse<T> = T & { error?: string };

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: deskAuthHeaders((init?.headers as Record<string, string> | undefined) ?? {}) });
  const payload = await response.json().catch(() => ({})) as JsonResponse<T>;
  if (!response.ok) throw new Error(payload.error || `Request failed (HTTP ${response.status}).`);
  return payload;
}

function mapCommand(record: CommandRecord): WorkspaceCommand {
  return {
    id: record.id,
    createdAt: record.createdAt,
    input: record.request,
    interpretation: record.interpretation,
    proposedAction: record.resolutionNote
      ? `${record.proposedAction} ${record.resolutionNote}`
      : record.proposedAction,
    category: record.category,
    requiresConfirmation: record.confirmationRequired,
    status: record.status === "proposed" ? "pending" : record.status,
    navigationTarget: record.navigationTarget,
    resolutionNote: record.resolutionNote,
    ace: record.ace,
    route: record.route,
    continuity: record.continuity,
  };
}

function mapStatus(status: CommandCenterStatus): WorkspaceStatusSnapshot {
  const modules: WorkspaceStatusSnapshot["modules"] = status.modules.map((module) => ({
    id: module.id,
    name: module.name,
    purpose: module.purpose,
    status: module.status === "available"
      ? "Available"
      : module.status === "offline"
        ? "Offline"
        : module.status === "planned"
          ? "Planned"
          : "Not connected",
    explanation: module.connectionDescription,
    capabilities: module.capabilities,
    lastCheckedAt: module.lastVerifiedHealthAt,
    supportedTarget: module.route ?? undefined,
  }));
  const integrations: WorkspaceStatusSnapshot["integrations"] = status.integrations.map((item) => ({
    name: item.name,
    status: item.status === "configured"
      ? "Configured"
      : item.status === "hosting-active"
        ? "Hosting active"
        : item.status === "unavailable"
          ? "Unavailable"
          : "Not configured",
    explanation: item.detail,
  }));
  return {
    checkedAt: status.checkedAt,
    modules,
    integrations,
    architecture: {
      checkedAt: status.checkedAt,
      appRuntime: status.architecture.replitHosting === "active" ? "Replit hosting active" : "Hosting not detected",
      appRuntimeExplanation: "Hosting status does not mean Replit APIs or workspace connectors are available to this application.",
      notes: [
        { label: "Existing persistence", value: "File store + this browser", explanation: status.architecture.persistence },
        { label: "DocBot", value: "Deterministic preview", explanation: status.architecture.commandProcessor },
        { label: "Local ThinkPad gateway", value: "Not connected", explanation: "No local inference route is configured." },
        { label: "Local models", value: "Not verified", explanation: "No model installation or health check is claimed." },
        { label: "Paid AI", value: "Optional · not invoked", explanation: "S3 and DocBot do not call paid AI providers." },
        ...(status.architecture.continuity ? [{
          label: "Memory and logging",
          value: status.architecture.continuity.state === "normal" ? "Normal" : "Degraded",
          explanation: `${status.architecture.continuity.detail.join(" ")} DocBot logs each step (metadata only, never your request text) and recalls earlier outcomes in the same area.`,
        }] : [{ label: "Memory and logging", value: "Not checked", explanation: "The status response did not include a continuity check." }]),
      ],
    },
  };
}

export function S3CommandCenter({ onOpenExisting, moneyBot }: S3CommandCenterProps) {
  const [, setLocation] = useLocation();
  const { loaded: clerkLoaded, signedIn: isSignedIn, signOut } = useAuthSession();
  const [snapshot, setSnapshot] = useState<WorkspaceStatusSnapshot | null>(null);
  const [history, setHistory] = useState<WorkspaceCommand[]>([]);
  const [pendingPreview, setPendingPreview] = useState<WorkspaceCommand | null>(null);
  const [scan, setScan] = useState<ScanSnapshot | null>(null);
  const [hourlyForecast, setHourlyForecast] = useState<HourlyForecastSnapshot | null>(null);
  const [hourlyForecastLoading, setHourlyForecastLoading] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<readonly ProjectSurface[] | null>(null);
  const [deskConfig, setDeskConfig] = useState<DeskConfig | null>(null);
  const [developerAccess, setDeveloperAccess] = useState<DeveloperAccessState>("checking");
  const [developerDiagnostics, setDeveloperDiagnostics] = useState<DeveloperDiagnosticsSnapshot | null>(null);
  const [developerDiagnosticsError, setDeveloperDiagnosticsError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const status = await requestJson<CommandCenterStatus>("/api/desk/command-center/status");
      setSnapshot(mapStatus(status));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Status could not be loaded.");
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshDeveloperDiagnostics = useCallback(async () => {
    setDeveloperDiagnosticsError(null);
    try {
      const response = await fetch("/api/desk/developer/diagnostics", { cache: "no-store", headers: deskAuthHeaders() });
      const payload = await response.json().catch(() => ({})) as DeveloperDiagnosticsSnapshot & { error?: string };
      if (response.status === 401) {
        setDeveloperAccess("signed-out");
        setDeveloperDiagnostics(null);
        return;
      }
      if (response.status === 403) {
        setDeveloperAccess("denied");
        setDeveloperDiagnostics(null);
        return;
      }
      if (!response.ok) throw new Error(payload.error || `Diagnostics request failed (HTTP ${response.status}).`);
      setDeveloperDiagnostics(payload);
    } catch (cause) {
      setDeveloperDiagnosticsError(cause instanceof Error ? cause.message : "Diagnostics could not be loaded.");
    }
  }, []);

  const refreshDeveloperAccess = useCallback(async () => {
    setDeveloperAccess("checking");
    try {
      const response = await fetch("/api/desk/developer/access", { cache: "no-store", headers: deskAuthHeaders() });
      const payload = await response.json().catch(() => ({})) as { canAccess?: boolean; error?: string };
      if (response.status === 401) {
        setDeveloperAccess("signed-out");
        setDeveloperDiagnostics(null);
        return;
      }
      if (response.status === 503) {
        setDeveloperAccess("unavailable");
        setDeveloperDiagnosticsError(payload.error || "Developer access is unavailable.");
        return;
      }
      if (!response.ok) throw new Error(payload.error || `Access check failed (HTTP ${response.status}).`);
      if (payload.canAccess) {
        setDeveloperAccess("authorized");
        await refreshDeveloperDiagnostics();
      } else {
        setDeveloperAccess("denied");
        setDeveloperDiagnostics(null);
      }
    } catch (cause) {
      setDeveloperAccess("unavailable");
      setDeveloperDiagnosticsError(cause instanceof Error ? cause.message : "Developer access could not be checked.");
    }
  }, [refreshDeveloperDiagnostics]);

  const refreshHourlyForecast = useCallback(async () => {
    setHourlyForecastLoading(true);
    try {
      setHourlyForecast(await requestJson<HourlyForecastSnapshot>("/api/desk/hourly-forecast"));
    } catch (cause) {
      setHourlyForecast({
        status: "unavailable",
        sourceUrl: "/api/forecaster/latest",
        dashboardUrl: "/api/forecaster/latest",
        checkedAt: new Date().toISOString(),
        staleAfterMinutes: 90,
        message: cause instanceof Error ? cause.message : "Hourly forecast could not be loaded.",
      });
    } finally {
      setHourlyForecastLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void requestJson<ScanSnapshot>("/api/desk/scan/latest")
      .then(setScan)
      .catch(() => setScan(null));
    void refreshHourlyForecast();
    void requestJson<{ surfaces: ProjectSurface[] }>("/api/desk/projects")
      .then((result) => setProjects(result.surfaces))
      .catch(() => setProjects(null));
    void requestJson<DeskConfig>("/api/desk/status")
      .then((status) => setDeskConfig({ xai: Boolean(status.xai), kalshiKey: Boolean(status.kalshiKey), approvalPassword: Boolean(status.approvalPassword), odds: Boolean(status.odds) }))
      .catch(() => setDeskConfig(null));
    try {
      setHistory(expirePendingCommandHistory().map(mapCommand));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Browser command history could not be loaded.");
    }
  }, [refresh, refreshHourlyForecast]);

  useEffect(() => {
    if (clerkLoaded) void refreshDeveloperAccess();
  }, [clerkLoaded, isSignedIn, refreshDeveloperAccess]);

  const runScan = useCallback(async () => {
    setScanBusy(true);
    setScanMessage("");
    try {
      const result = await requestJson<ScanSnapshot>("/api/desk/scan", { method: "POST" });
      setScan(result);
      setScanMessage(
        `Scan finished ${result.finishedAt ? new Date(result.finishedAt).toLocaleString() : "without a reported finish time"} · ${(result.pass ?? []).length} PASS · ${(result.watch ?? []).length} WATCH. Research only; no order was sent.`,
      );
    } catch (cause) {
      setScanMessage(cause instanceof Error ? cause.message : "Market scan could not be completed.");
    } finally {
      setScanBusy(false);
    }
  }, []);

  const scanIsStale = !scan?.finishedAt ||
    scan.stale === true ||
    !Number.isFinite(Date.parse(scan.finishedAt)) ||
    Date.now() - Date.parse(scan.finishedAt) > 70 * 60_000;
  const nextAction = moneyBot.feedStatus !== "live"
    ? {
        title: moneyBot.feedStatus === "connecting" ? "Check the Bitcoin market feed" : "Review the stale Bitcoin feed",
        detail: "The Money Bot call is not actionable until its live inputs are fresh and valid.",
        label: "Open Bitcoin Money Bot",
        run: () => onOpenExisting("money-desk"),
      }
    : moneyBot.currentCallMissed
      ? {
          title: "Review the missed Bitcoin window",
          detail: "No call was recorded before the lock deadline. The app will not back-fill or invent a signal.",
          label: "Open Bitcoin Money Bot",
          run: () => onOpenExisting("money-desk"),
        }
      : !moneyBot.hasActionableSignal && !moneyBot.currentCallLocked
      ? {
          title: "Check the Bitcoin signal inputs",
          detail: "A fresh feed alone is not enough to form a valid call. Review the market, official strike, and signal evidence in Money Bot.",
          label: "Review Bitcoin signal",
          run: () => onOpenExisting("money-desk"),
        }
      : moneyBot.hasActionableSignal && !moneyBot.currentCallLocked && !moneyBot.currentCallMissed
      ? {
          title: "Review and lock the current call",
          detail: "A fresh signal is available. Open Money Bot to inspect the inputs before recording its immutable call.",
          label: "Review Bitcoin signal",
          run: () => onOpenExisting("money-desk"),
        }
      : scanIsStale
        ? {
            title: "Run the Bitcoin market scan",
            detail: "The latest scan is missing or older than 70 minutes. Run a new research scan before reviewing picks.",
            label: scanBusy ? "Scanning markets…" : "Run BTC Market Scan",
            run: () => void runScan(),
          }
        : moneyBot.unverifiedSettlements > 0
            ? {
                title: "Review unverified results",
                detail: "Saved settlements do not include official Kalshi verification in this app.",
                label: "Open verification history",
                run: () => onOpenExisting("journal"),
              }
          : moneyBot.openPaperTrades > 0
            ? {
                title: "Review open paper positions",
                detail: `${moneyBot.openPaperTrades} paper position${moneyBot.openPaperTrades === 1 ? "" : "s"} still need review. Paper records never place orders.`,
                label: "Open paper trade log",
                run: () => onOpenExisting("paper-trades"),
              }
            : moneyBot.paperReady
              ? {
                  title: "Review and record a paper trade",
                  detail: "Live market inputs are valid for paper practice. This creates a browser-local simulation only.",
                  label: "Open paper entry",
                  run: () => onOpenExisting("money-desk"),
                }
              : {
                  title: "Back up your Money Bot journal",
                  detail: "Export the browser-local calls and paper trades before changing devices or clearing browser data.",
                  label: "Download journal backup",
                  run: () => {
                    try {
                      downloadJournalBackup();
                      setScanMessage("Journal backup downloaded. It contains browser-local calls and paper trades only.");
                    } catch (cause) {
                      setScanMessage(cause instanceof Error ? cause.message : "The journal backup could not be downloaded.");
                    }
                  },
                };
  const backupJournal = useCallback(() => {
    try {
      downloadJournalBackup();
      setScanMessage("Journal backup downloaded. It contains browser-local calls and paper trades only.");
    } catch (cause) {
      setScanMessage(cause instanceof Error ? cause.message : "The journal backup could not be downloaded.");
    }
  }, []);
  const nextActionView: WorkspaceNextAction = {
    title: nextAction.title,
    detail: nextAction.detail,
    label: nextAction.label,
  };

  const preview = useCallback(async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await requestJson<{ command: CommandRecord }>("/api/desk/command-center/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: text }),
      });
      const command = mapCommand(result.command);
      const saved = saveCommandRecord(result.command);
      setHistory(saved.map(mapCommand));
      setPendingPreview(command);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The request could not be previewed.");
    } finally {
      setBusy(false);
    }
  }, []);

  const decide = useCallback(async (id: string, decision: "confirm" | "decline") => {
    setBusy(true);
    setError(null);
    try {
      const result = await requestJson<{ command: CommandRecord }>(`/api/desk/command-center/${id}/${decision}`, {
        method: "POST",
      });
      const command = mapCommand(result.command);
      const saved = saveCommandRecord(result.command);
      setHistory(saved.map(mapCommand));
      setPendingPreview(command);
      return command;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The command decision could not be saved.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <CommandCenterWorkspace
      snapshot={snapshot}
      moneyBot={moneyBot}
      scan={scan}
      hourlyForecast={hourlyForecast}
      hourlyForecastLoading={hourlyForecastLoading}
      scanBusy={scanBusy}
      scanMessage={scanMessage}
      nextAction={nextActionView}
      history={history}
      pendingPreview={pendingPreview}
      projects={projects}
      deskConfig={deskConfig}
      developerAccess={developerAccess}
      developerDiagnostics={developerDiagnostics}
      developerDiagnosticsError={developerDiagnosticsError}
      busy={busy}
      error={error}
      onRefresh={() => void refresh()}
      onRunScan={() => void runScan()}
      onNextAction={nextAction.run}
      onBackupJournal={backupJournal}
      onRefreshHourlyForecast={() => void refreshHourlyForecast()}
      onPreview={(text) => void preview(text)}
      onConfirm={(id) => decide(id, "confirm")}
      onDecline={(id) => decide(id, "decline")}
      onOpenExisting={onOpenExisting}
      onDeveloperSignIn={() => setLocation("/sign-in")}
      onDeveloperSignOut={() => signOut(import.meta.env.BASE_URL || "/")}
      onRefreshDeveloperAccess={() => void refreshDeveloperAccess()}
      onRefreshDeveloperDiagnostics={() => void refreshDeveloperDiagnostics()}
    />
  );
}

export default S3CommandCenter;
