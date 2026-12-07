import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { deskAuthHeaders } from "./lib/desk-auth";
import { readJson } from "./lib/read-json";

type ProjectRow = {
  id: string;
  name: string;
  domain: string;
  status: string;
  url?: string;
  notes: string;
};

type CardRow = {
  id: string;
  name: string;
  purpose: string;
  status: string;
  sample: boolean;
};

type Plan = {
  status: string;
  routedTo?: string;
  action?: string;
  spiralMovement?: string;
  constructBrief?: string;
};

type StatusPayload = {
  projects: ProjectRow[];
  cards: CardRow[];
  blink: { configured: boolean; projectIdEnv: string; publishableKeyEnv: string };
  health: { status: string; storageUsedPercent: string; sample: boolean };
  orders: boolean;
};

export function CommandCenterSection() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [error, setError] = useState("");
  const [command, setCommand] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [domain, setDomain] = useState("");
  const [blinkNote, setBlinkNote] = useState("");

  useEffect(() => {
    void readJson<StatusPayload>("/api/desk/alfonzo").then(setStatus).catch((err) => {
      setError(err instanceof Error ? err.message : "Command center unavailable");
    });
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const res = await fetch("/api/desk/alfonzo/route", {
        method: "POST",
        headers: deskAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ command }),
      });
      const data = await res.json() as { plan?: Plan; domain?: string; error?: string; orders?: boolean };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setPlan(data.plan ?? null);
      setDomain(data.domain || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Route failed");
    }
  };

  const checkBlink = async () => {
    setBlinkNote("");
    try {
      const res = await fetch("/api/desk/alfonzo/blink", { method: "POST", headers: deskAuthHeaders() });
      const data = await res.json() as { ok?: boolean; reason?: string; configured?: boolean };
      setBlinkNote(data.ok ? "Blink client started from the central env." : (data.reason || "Blink is not configured."));
    } catch (err) {
      setBlinkNote(err instanceof Error ? err.message : "Blink check failed");
    }
  };

  return (
    <main className="main">
      <div className="page-heading">
        <div>
          <div className="eyebrow">Alfonzo kernel</div>
          <h1>Command center</h1>
          <p>One registry. A route is a label. It does not place an order, deploy, or delete a file.</p>
        </div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      <div className="grid reveal">
        <div className="column">
          <section className="panel">
            <div className="panel-head"><div><div className="panel-title">Route a request</div><div className="panel-kicker">Intent, then domain, then organ</div></div></div>
            <form className="settle-panel" onSubmit={(event) => void submit(event)}>
              <div className="settle-row">
                <label>
                  <span className="size-label">Directive</span>
                  <input aria-label="Directive" className="input settle-select" value={command} onChange={(event) => setCommand(event.target.value)} placeholder="Trade, build, song, or Sophia" />
                </label>
                <button className="button-secondary" type="submit">Classify</button>
              </div>
              {plan && <div className="settle-help" data-testid="route-result">{plan.status}{plan.routedTo ? ` · ${plan.routedTo}` : ""}{domain ? ` · ${domain}` : ""}. {plan.action} {plan.constructBrief}</div>}
            </form>
          </section>
          <section className="panel">
            <div className="panel-head"><div><div className="panel-title">Projects</div><div className="panel-kicker">Merged registry</div></div></div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Surface</th><th>Status</th><th>Notes</th></tr></thead>
                <tbody>
                  {(status?.projects ?? []).map((project) => (
                    <tr key={project.id}>
                      <td className="table-primary">{project.name}<br /><span style={{ color: "#8a958e" }}>{project.domain}</span></td>
                      <td>{project.status}</td>
                      <td>{project.notes}{project.url ? <div><a href={project.url}>{project.url}</a></div> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="column">
          <section className="panel">
            <div className="panel-head"><div><div className="panel-title">Blink</div><div className="panel-kicker">Env reference only</div></div></div>
            <div className="contract-body">
              <p>{status?.blink.configured ? "Both Blink env vars are set." : "Blink is not configured."}</p>
              <p className="ticker">{status?.blink.projectIdEnv} and {status?.blink.publishableKeyEnv}</p>
              <button className="button-secondary" type="button" onClick={() => void checkBlink()}>Check Blink client</button>
              {blinkNote && <p className="data-note" data-testid="blink-note">{blinkNote}</p>}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><div><div className="panel-title">Cards</div><div className="panel-kicker">Sample status · not balances</div></div></div>
            <div className="contract-body">
              {(status?.cards ?? []).map((card) => (
                <p key={card.id}><strong>{card.name}</strong> · {card.status}<br /><span className="ticker">{card.purpose}</span></p>
              ))}
              {status?.health.sample && <p className="data-note">Groundskeeper sample {status.health.status}, storage {status.health.storageUsedPercent}. No files are removed.</p>}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
