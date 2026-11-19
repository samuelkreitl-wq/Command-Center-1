import { useCallback, useEffect, useState } from "react";
import type { CommandRecord, CommandCenterStatus } from "../../../server/command-center";
import { expirePendingCommandHistory, saveCommandRecord } from "../lib/command-center-storage";
import {
  CommandCenterWorkspace,
  type CommandPreview as WorkspaceCommand,
  type ExistingTarget,
  type WorkspaceStatusSnapshot,
} from "./consolidation-ui/CommandCenterWorkspace";

export type S3CommandCenterProps = {
  onOpenExisting: (target: ExistingTarget) => void;
};

type JsonResponse<T> = T & { error?: string };

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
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
      ],
    },
  };
}

export function S3CommandCenter({ onOpenExisting }: S3CommandCenterProps) {
  const [snapshot, setSnapshot] = useState<WorkspaceStatusSnapshot | null>(null);
  const [history, setHistory] = useState<WorkspaceCommand[]>([]);
  const [pendingPreview, setPendingPreview] = useState<WorkspaceCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    void refresh();
    try {
      setHistory(expirePendingCommandHistory().map(mapCommand));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Browser command history could not be loaded.");
    }
  }, [refresh]);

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
      history={history}
      pendingPreview={pendingPreview}
      busy={busy}
      error={error}
      onRefresh={() => void refresh()}
      onPreview={(text) => void preview(text)}
      onConfirm={(id) => decide(id, "confirm")}
      onDecline={(id) => decide(id, "decline")}
      onOpenExisting={onOpenExisting}
    />
  );
}

export default S3CommandCenter;
