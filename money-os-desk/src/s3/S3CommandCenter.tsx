import { useCallback, useEffect, useMemo, useState } from "react";
import type { S3RegistryModule } from "./registry";
import { createS3Registry, formatS3Timestamp, MONEY_DESK_ID } from "./registry";
import "./s3.css";

type HealthState = "checking" | "online" | "offline";
type HealthCheck = { state: HealthState; checkedAt: string | null; verifiedAt: string | null; error: string };

export type S3CommandCenterProps = {
  onOpenMoneyDesk: () => void;
  onOpenModule: (module: S3RegistryModule) => void;
  modules?: readonly S3RegistryModule[];
  initialModuleId?: string | null;
};

export type S3HomeProps = {
  modules: readonly S3RegistryModule[];
  health: HealthCheck;
  checking: boolean;
  onOpenMoneyDesk: () => void;
  onOpenModule: (module: S3RegistryModule) => void;
  onRecheck: () => void;
};

export type S3ModuleDetailProps = {
  module: S3RegistryModule;
  health: HealthCheck;
  onBack: () => void;
  onOpenMoneyDesk: () => void;
  onRecheck: () => void;
};

const errorText = (error: unknown) => error instanceof Error ? error.message : "The health check could not be completed.";

function statusLabel(status: S3RegistryModule["status"]) {
  if (status === "available") return "Available";
  if (status === "offline") return "Offline";
  if (status === "checking") return "Checking";
  return "Not linked";
}

function useMoneyDeskHealth() {
  const [health, setHealth] = useState<HealthCheck>({
    state: "checking",
    checkedAt: null,
    verifiedAt: null,
    error: "",
  });
  const [checking, setChecking] = useState(false);
  const recheck = useCallback(async () => {
    setChecking(true);
    try {
      const response = await fetch("/api/desk/status", { method: "GET" });
      if (!response.ok) throw new Error(`Health request failed (HTTP ${response.status}).`);
      const checkedAt = new Date().toISOString();
      setHealth({ state: "online", checkedAt, verifiedAt: checkedAt, error: "" });
    } catch (error) {
      setHealth((previous) => ({
        state: "offline",
        checkedAt: new Date().toISOString(),
        verifiedAt: previous.verifiedAt,
        error: errorText(error),
      }));
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => { void recheck(); }, [recheck]);
  return { health, checking, recheck };
}

function Header() {
  return (
    <header className="s3-topbar">
      <div className="s3-brand">
        <div className="s3-brand-mark" aria-hidden="true">S3</div>
        <div>
          <div className="s3-brand-title">Samuel's Command Center</div>
          <div className="s3-brand-subtitle">S3 · personal workspace</div>
        </div>
      </div>
      <div className="s3-topnote">A clear view of what is connected</div>
    </header>
  );
}

export function S3Home({
  modules,
  health,
  checking,
  onOpenMoneyDesk,
  onOpenModule,
  onRecheck,
}: S3HomeProps) {
  const rows = modules.map((module) => module.id === MONEY_DESK_ID ? {
    ...module,
    status: health.state === "online" ? "available" as const : health.state === "offline" ? "offline" as const : "checking" as const,
    connectionDescription: health.state === "online"
      ? "The existing Money Desk backend answered its health request."
      : health.state === "checking"
        ? "Checking the existing Money Desk backend."
        : "The existing Money Desk backend did not answer its health request.",
    lastVerifiedHealthAt: health.verifiedAt,
  } : module);
  const moneyDesk = rows.find((module) => module.id === MONEY_DESK_ID);

  return (
    <main className="s3-frame">
      <div className="s3-heading">
        <div>
          <div className="s3-eyebrow">Personal system map / Samuel</div>
          <h1>One clear<br />command center.</h1>
          <p>See what is here, what is connected, and what still needs a real connection. Nothing is presented as live unless it has been checked.</p>
        </div>
        <div className="s3-health-summary" aria-live="polite">
          <span>Money Desk endpoint</span>
          <strong data-state={health.state === "online" ? "available" : health.state === "offline" ? "offline" : "not-linked"}>
            {health.state === "checking" ? "Checking" : health.state === "online" ? "Reachable" : "Offline"}
          </strong>
          <span>{health.checkedAt ? `Checked ${formatS3Timestamp(health.checkedAt)}` : "No successful check yet"}</span>
        </div>
      </div>
      <div className="s3-rule" />
      <div className="s3-section-head">
        <h2>Application registry</h2>
        <span>{rows.length} {rows.length === 1 ? "known module" : "known modules"} · confirmed state only</span>
      </div>
      <section className="s3-registry" aria-label="Application registry">
        {rows.map((module, index) => {
          const isMoneyDesk = module.id === MONEY_DESK_ID;
          return (
            <article className="s3-module-row" key={module.id}>
              <span className="s3-module-index">{String(index + 1).padStart(2, "0")}</span>
              <div>
                <div className="s3-module-name">{module.name}</div>
                <div className="s3-module-purpose">{module.purposeVerified ? module.purpose : "Purpose not yet verified."}</div>
                {module.planned && <div className="s3-planned-label">Planned module</div>}
                <div className="s3-module-state" data-state={module.status}>{statusLabel(module.status)}</div>
              </div>
              <div className="s3-module-actions">
                <button type="button" className="s3-inline-action" onClick={() => onOpenModule(module)}>Details</button>
                {isMoneyDesk && <button type="button" className="s3-launch" onClick={onOpenMoneyDesk}>Open Money Desk</button>}
              </div>
              <span className="s3-module-chevron" aria-hidden="true">›</span>
            </article>
          );
        })}
      </section>

      <section className="s3-ai-band" aria-labelledby="s3-ai-heading">
        <div>
          <div className="s3-eyebrow">Private by default / no model invoked</div>
          <h2 className="s3-ai-title" id="s3-ai-heading">AI stays outside the connection map.</h2>
          <p className="s3-ai-copy">Local ThinkPad AI is not connected. Paid AI providers are optional and are never called by this hub. This page does not send prompts, test credentials, or imply local inference is working.</p>
          <div className="s3-truth-note">A status label here reflects the boundary we can verify, not a promise about an unconnected service.</div>
        </div>
        <div className="s3-ai-status-wrap">
          <div className="s3-ai-status"><span>Local ThinkPad AI</span><span>Not connected</span></div>
          <div className="s3-ai-status"><span>Paid AI providers</span><span>Optional · not invoked</span></div>
          <div className="s3-ai-status"><span>Prompt or inference activity</span><span>None from S3</span></div>
        </div>
      </section>

      <div className="s3-section-head">
        <h2>Connection check</h2>
        <span>One endpoint · no configuration details shown</span>
      </div>
      <section className="s3-registry" aria-label="Money Desk health check">
        <div className="s3-module-row">
          <span className="s3-module-index">↻</span>
          <div>
            <div className="s3-module-name">Money Desk backend</div>
            <div className="s3-module-purpose">{health.state === "online" ? "The existing endpoint responded successfully." : health.state === "offline" ? "The endpoint could not be reached. Money Desk is offline." : "Checking reachability. No credentials or configuration values are displayed."}</div>
            <div className="s3-module-state" data-state={health.state === "online" ? "available" : health.state === "offline" ? "offline" : "not-linked"}>
              {health.state === "checking" ? "Checking" : health.state === "online" ? "Reachable" : "Offline"}
              {health.checkedAt ? ` · ${formatS3Timestamp(health.checkedAt)}` : ""}
            </div>
            {health.error && <div className="s3-health-error" role="status">{health.error}</div>}
          </div>
          <button type="button" className="s3-inline-action s3-recheck" onClick={onRecheck} disabled={checking}>
            <span className={`s3-refresh-mark ${checking ? "is-busy" : ""}`} aria-hidden="true">↻</span>
            {checking ? "Checking" : "Recheck"}
          </button>
          <span className="s3-module-chevron" aria-hidden="true" />
        </div>
      </section>
      {moneyDesk && <div className="s3-footer-note">Money Desk is the only module currently marked as available for launch. Other modules appear here only when explicitly supplied to the registry.</div>}
    </main>
  );
}

export function S3ModuleDetail({ module, health, onBack, onOpenMoneyDesk, onRecheck }: S3ModuleDetailProps) {
  const isMoneyDesk = module.id === MONEY_DESK_ID;
  const status = isMoneyDesk
    ? health.state === "online" ? "available" : health.state === "offline" ? "offline" : "checking"
    : module.status === "available" ? "not-linked" : module.status;
  const checked = isMoneyDesk ? health.verifiedAt : null;
  const description = isMoneyDesk
    ? health.state === "online"
      ? "The existing Money Desk backend answered GET /api/desk/status."
      : health.state === "checking"
        ? "The existing Money Desk endpoint is being checked."
        : "The endpoint did not respond successfully. This is distinct from an app that has never been linked."
    : module.connectionDescription;
  const capabilities = isMoneyDesk ? module.capabilities : [];

  return (
    <main className="s3-frame">
      <div className="s3-detail-head">
        <button type="button" className="s3-back" onClick={onBack}>← Return to S3 home</button>
        <div className="s3-eyebrow" style={{ marginTop: 26 }}>Module record / {module.id}</div>
        <h1>{module.name}</h1>
        <p>{module.purposeVerified ? module.purpose : "Purpose not yet verified."}</p>
      </div>
      <div className="s3-detail-grid">
        <section className="s3-detail-panel">
          <h2>Connection record</h2>
          <dl>
            <div className="s3-fact"><dt>Current state</dt><dd><span className="s3-module-state" data-state={status}>{statusLabel(status)}</span></dd></div>
            <div className="s3-fact"><dt>Connection detail</dt><dd>{description}</dd></div>
            <div className="s3-fact"><dt>Last verified health</dt><dd>{isMoneyDesk ? formatS3Timestamp(checked) : "Not linked; no health check is available."}</dd></div>
            {isMoneyDesk && <div className="s3-fact"><dt>Last request</dt><dd>{formatS3Timestamp(health.checkedAt)}</dd></div>}
            <div className="s3-fact"><dt>Purpose</dt><dd>{module.purposeVerified ? "Verified" : "Purpose not yet verified."}</dd></div>
            {module.planned && <div className="s3-fact"><dt>Roadmap</dt><dd>Planned module; no connection or capabilities are claimed.</dd></div>}
          </dl>
          {isMoneyDesk && health.error && <div className="s3-health-error" role="status">{health.error}</div>}
        </section>
        <section className="s3-detail-panel">
          <h2>Confirmed capabilities</h2>
          {capabilities.length
            ? <ul className="s3-capabilities">{capabilities.map((capability) => <li key={capability}>{capability}</li>)}</ul>
            : <p className="s3-empty-cap">No capabilities are confirmed for this module. It is not linked and has no verified health timestamp.</p>}
        </section>
      </div>
      <section className="s3-ai-band" aria-label="AI connection status" style={{ marginTop: 15 }}>
        <div>
          <div className="s3-eyebrow">AI connection boundary</div>
          <h2 className="s3-ai-title">No local inference is connected.</h2>
          <p className="s3-ai-copy">Local ThinkPad AI is not connected. Paid AI providers are optional. This detail page does not invoke either local or paid AI.</p>
        </div>
        <div className="s3-ai-status-wrap">
          <div className="s3-ai-status"><span>Local ThinkPad AI</span><span>Not connected</span></div>
          <div className="s3-ai-status"><span>Paid AI providers</span><span>Optional · not invoked</span></div>
        </div>
      </section>
      <div className="s3-detail-footer">
        {isMoneyDesk && <button type="button" className="s3-launch" onClick={onOpenMoneyDesk}>Open Money Desk</button>}
        {isMoneyDesk && <button type="button" className="s3-inline-action s3-recheck" onClick={onRecheck} disabled={health.state === "checking"}>
          <span className={`s3-refresh-mark ${health.state === "checking" ? "is-busy" : ""}`} aria-hidden="true">↻</span>
          {health.state === "checking" ? "Checking" : "Recheck endpoint"}
        </button>}
        <button type="button" className="s3-inline-action" onClick={onBack}>Return to home</button>
      </div>
    </main>
  );
}

export function S3CommandCenter({
  onOpenMoneyDesk,
  onOpenModule,
  modules: inputModules,
  initialModuleId = null,
}: S3CommandCenterProps) {
  const { health, checking, recheck } = useMoneyDeskHealth();
  const modules = useMemo(
    () => createS3Registry(inputModules ?? []),
    [inputModules],
  );
  const [selectedId, setSelectedId] = useState<string | null>(initialModuleId);
  const selectedModule = selectedId ? modules.find((item) => item.id === selectedId) : null;
  const backHome = () => setSelectedId(null);
  const goToDetail = (module: S3RegistryModule) => {
    setSelectedId(module.id);
    onOpenModule(module);
  };

  return (
    <div className="s3-root">
      <Header />
      {selectedModule
        ? <S3ModuleDetail
            module={selectedModule}
            health={health}
            onBack={backHome}
            onOpenMoneyDesk={onOpenMoneyDesk}
            onRecheck={() => void recheck()}
          />
        : <S3Home
            modules={modules}
            health={health}
            checking={checking}
            onOpenMoneyDesk={onOpenMoneyDesk}
            onOpenModule={goToDetail}
            onRecheck={() => void recheck()}
          />}
    </div>
  );
}

export default S3CommandCenter;
