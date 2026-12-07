import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { ArrangementSection, ProjectView } from "../../../../server/creation";
import { deskAuthHeaders } from "../../lib/desk-auth";

type ListPayload = { projects: ProjectView[]; notice: string; prompts: string[]; sectionKinds: string[] };
type ActionPayload = { project: ProjectView; memory: "logged" | "degraded"; crisisNotice?: string };

const API = "/api/desk/creation/projects";

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? { headers: deskAuthHeaders() } : {
    method: "POST",
    headers: deskAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new Error(payload.error || `Request failed (HTTP ${res.status}).`);
  return payload;
}

function when(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function CreationWorkspace() {
  const [data, setData] = useState<ListPayload | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [crisis, setCrisis] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const load = useCallback(async () => {
    try {
      const payload = await call<ListPayload>(API);
      setData(payload);
      setError(null);
      setSelectedId((current) => current ?? payload.projects[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Creation projects.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const project = data?.projects.find((p) => p.id === selectedId) ?? null;

  const act = async (action: string, body: Record<string, unknown>, done: string): Promise<boolean> => {
    if (!project) return false;
    setBusy(true);
    try {
      const result = await call<ActionPayload>(`${API}/${project.id}/${action}`, body);
      setData((current) => current && { ...current, projects: current.projects.map((p) => p.id === result.project.id ? result.project : p) });
      setStatus(result.memory === "degraded" ? `${done} Shared history could not be written; the project itself was saved.` : done);
      if (result.crisisNotice) setCrisis(result.crisisNotice);
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That change was not saved.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    try {
      const result = await call<ActionPayload>(API, { title: newTitle });
      setNewTitle("");
      setData((current) => current && { ...current, projects: [result.project, ...current.projects] });
      setSelectedId(result.project.id);
      setStatus("Project created.");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Project was not created.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ccw-creation" aria-label="Creation Bot">
      <div className="ccw-creation-intro">
        <div className="ccw-eyebrow">Creation Bot · Electronic Alchemy</div>
        <h2>Feeling first. Meaning next. Every line is yours.</h2>
        <p>The bot never writes or completes lines. It keeps your reflections, your meaning, your lyric bank, and shows where an arrangement still needs your words.</p>
        <p className="ccw-creation-notice" role="note">{data?.notice ?? "Reflection here is personal journaling, not therapy. In a crisis, call or text 988."}</p>
      </div>
      {crisis && (
        <div className="ccw-review-alert" role="alert">
          {crisis} <button type="button" className="ccw-button ccw-compact" onClick={() => setCrisis(null)}>Dismiss</button>
        </div>
      )}
      {error && <div className="ccw-error" role="alert"><span>{error}</span></div>}
      <p className="ccw-helper" role="status" aria-live="polite">{status}</p>

      <div className="ccw-creation-layout">
        <aside className="ccw-panel" aria-label="Creation projects">
          <div className="ccw-panel-head"><h2>Projects</h2><span className="ccw-tag">{data ? data.projects.length : "…"}</span></div>
          <div className="ccw-panel-body">
            <form onSubmit={create} className="ccw-creation-row">
              <label className="ccw-sr" htmlFor="creation-new">New project title</label>
              <input id="creation-new" className="ccw-input" value={newTitle} maxLength={120} onChange={(e) => setNewTitle(e.target.value)} placeholder="New project title" />
              <button type="submit" className="ccw-button ccw-button-primary ccw-compact" disabled={busy || !newTitle.trim()}>Create</button>
            </form>
            {!data ? <div className="ccw-skeleton" /> : data.projects.length === 0
              ? <div className="ccw-empty">No projects yet. Create one to start.</div>
              : <ul className="ccw-creation-list">
                  {data.projects.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="ccw-creation-project" aria-current={p.id === selectedId ? "true" : undefined} onClick={() => setSelectedId(p.id)}>
                        <strong>{p.title}</strong>
                        <span>{p.status === "complete" ? "Complete" : `${p.completion.percent}% · ${p.completion.done}/${p.completion.total} milestones`}</span>
                      </button>
                    </li>
                  ))}
                </ul>}
          </div>
        </aside>

        {project ? <ProjectPanels key={project.id} project={project} prompts={data?.prompts ?? []} kinds={data?.sectionKinds ?? []} busy={busy} act={act} /> : (
          <div className="ccw-empty">Select or create a project.</div>
        )}
      </div>
    </section>
  );
}

function ProjectPanels({ project, kinds, busy, act }: {
  project: ProjectView;
  prompts: string[];
  kinds: string[];
  busy: boolean;
  act: (action: string, body: Record<string, unknown>, done: string) => Promise<boolean>;
}) {
  const [reflection, setReflection] = useState("");
  const [feeling, setFeeling] = useState("");
  const [meaning, setMeaning] = useState(project.poem.meaning);
  const [poemLines, setPoemLines] = useState(project.poem.lines.join("\n"));
  const [lyric, setLyric] = useState("");
  const [sections, setSections] = useState<ArrangementSection[]>(project.arrangement);
  const [visual, setVisual] = useState(project.visual);
  const [money, setMoney] = useState({
    enabled: project.monetization.enabled,
    costs: String(project.monetization.costs || ""),
    notes: project.monetization.notes,
    revenue: project.monetization.revenue.map((r) => ({ channel: r.channel, unitPrice: String(r.unitPrice), units: String(r.units) })),
  });
  const [milestone, setMilestone] = useState("");
  const usedIds = new Set(sections.flatMap((s) => s.lineIds));

  const toggleLine = (sectionIndex: number, lineId: string) => setSections((all) => all.map((s, i) => i !== sectionIndex ? s : {
    ...s,
    lineIds: s.lineIds.includes(lineId) ? s.lineIds.filter((l) => l !== lineId) : [...s.lineIds, lineId],
  }));

  return (
    <div className="ccw-creation-main">
      <div className="ccw-creation-head">
        <div>
          <div className="ccw-eyebrow">{project.status === "complete" ? `Complete · ${when(project.completedAt)}` : "Active project"}</div>
          <h2>{project.title}</h2>
        </div>
        <div className="ccw-creation-progress" aria-label={`Completion ${project.completion.percent} percent`}>
          <div style={{ width: `${project.completion.percent}%` }} />
        </div>
      </div>

      <section className="ccw-panel" aria-labelledby="cr-reflect">
        <div className="ccw-panel-head"><h2 id="cr-reflect">1 · Conversation &amp; reflection</h2><span className="ccw-tag">Fixed prompts · no AI</span></div>
        <div className="ccw-panel-body">
          <form onSubmit={async (e) => { e.preventDefault(); if (await act("reflect", { text: reflection, feeling, prompt: project.nextReflectionPrompt }, "Reflection saved.")) { setReflection(""); setFeeling(""); } }}>
            <label className="ccw-eyebrow" htmlFor="cr-reflection">{project.nextReflectionPrompt}</label>
            <textarea id="cr-reflection" className="ccw-textarea" value={reflection} maxLength={4000} onChange={(e) => setReflection(e.target.value)} />
            <div className="ccw-creation-row">
              <label className="ccw-sr" htmlFor="cr-feeling">One word for the feeling (optional)</label>
              <input id="cr-feeling" className="ccw-input" value={feeling} maxLength={60} placeholder="One word for the feeling (optional)" onChange={(e) => setFeeling(e.target.value)} />
              <button type="submit" className="ccw-button ccw-button-primary ccw-compact" disabled={busy || !reflection.trim()}>Save reflection</button>
            </div>
          </form>
          {project.reflections.length > 0 && <ol className="ccw-creation-log">
            {project.reflections.slice(-5).reverse().map((r) => <li key={r.id}><span>{when(r.at)} · {r.prompt}{r.feeling ? ` · ${r.feeling}` : ""}</span>{r.text}</li>)}
          </ol>}
        </div>
      </section>

      <section className="ccw-panel" aria-labelledby="cr-poem">
        <div className="ccw-panel-head"><h2 id="cr-poem">2 · Meaning-first poem</h2><span className="ccw-tag">{project.poem.meaning ? "Meaning set" : "Meaning needed"}</span></div>
        <div className="ccw-panel-body">
          <label className="ccw-eyebrow" htmlFor="cr-meaning">What is this piece about, in one or two sentences?</label>
          <textarea id="cr-meaning" className="ccw-textarea ccw-short" value={meaning} maxLength={1000} onChange={(e) => setMeaning(e.target.value)} />
          <label className="ccw-eyebrow" htmlFor="cr-lines">Your poem lines (one per line)</label>
          <textarea id="cr-lines" className="ccw-textarea" value={poemLines} disabled={!meaning.trim()} onChange={(e) => setPoemLines(e.target.value)} placeholder={meaning.trim() ? "" : "Write the meaning first"} />
          <button type="button" className="ccw-button ccw-button-primary ccw-compact" disabled={busy || !meaning.trim()} onClick={() => act("poem", { meaning, lines: poemLines.split("\n") }, "Poem saved.")}>Save poem</button>
        </div>
      </section>

      <section className="ccw-panel" aria-labelledby="cr-bank">
        <div className="ccw-panel-head"><h2 id="cr-bank">3 · Lyric bank</h2><span className="ccw-tag">{project.lyricBank.length} of your lines</span></div>
        <div className="ccw-panel-body">
          <form className="ccw-creation-row" onSubmit={async (e) => { e.preventDefault(); if (await act("lyric", { text: lyric }, "Line added to your bank.")) setLyric(""); }}>
            <label className="ccw-sr" htmlFor="cr-lyric">Add one of your lines</label>
            <input id="cr-lyric" className="ccw-input" value={lyric} maxLength={400} placeholder="Add one of your lines" onChange={(e) => setLyric(e.target.value)} />
            <button type="submit" className="ccw-button ccw-button-primary ccw-compact" disabled={busy || !lyric.trim()}>Add line</button>
          </form>
          {project.lyricBank.length ? <ul className="ccw-creation-bank">
            {project.lyricBank.map((line) => <li key={line.id}>
              <span>{line.text}</span>
              <button type="button" className="ccw-button ccw-compact" disabled={busy} onClick={() => { if (window.confirm(`Remove “${line.text}” from the bank and any section?`)) void act("remove-lyric", { lineId: line.id, confirm: true }, "Line removed."); }}>Remove</button>
            </li>)}
          </ul> : <div className="ccw-empty">Your bank is empty. Lines you add here are the only lines an arrangement can use.</div>}
        </div>
      </section>

      <section className="ccw-panel" aria-labelledby="cr-arrange">
        <div className="ccw-panel-head"><h2 id="cr-arrange">4 · Song arrangement</h2><span className="ccw-tag">Uses bank lines only</span></div>
        <div className="ccw-panel-body">
          {project.arrangementView.some((s) => s.needsLines) && <p className="ccw-review-alert">Needs lines: {project.arrangementView.filter((s) => s.needsLines).map((s) => s.label).join(", ")}. The bot will not fill these in.</p>}
          {sections.map((section, i) => (
            <fieldset key={section.id} className="ccw-creation-section">
              <legend>{section.label || section.kind}{section.lineIds.length === 0 ? " · needs lines" : ""}</legend>
              <div className="ccw-creation-row">
                <label className="ccw-sr" htmlFor={`cr-kind-${i}`}>Section type</label>
                <select id={`cr-kind-${i}`} className="ccw-input" value={section.kind} onChange={(e) => setSections((all) => all.map((s, j) => j === i ? { ...s, kind: e.target.value as ArrangementSection["kind"] } : s))}>
                  {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <label className="ccw-sr" htmlFor={`cr-label-${i}`}>Section label</label>
                <input id={`cr-label-${i}`} className="ccw-input" value={section.label} maxLength={60} onChange={(e) => setSections((all) => all.map((s, j) => j === i ? { ...s, label: e.target.value } : s))} />
                <button type="button" className="ccw-button ccw-compact" onClick={() => setSections((all) => all.filter((_, j) => j !== i))}>Remove section</button>
              </div>
              {project.lyricBank.length === 0 ? <p className="ccw-helper">Add lines to the bank to place them here.</p> : project.lyricBank.map((line) => (
                <label key={line.id} className="ccw-creation-check">
                  <input type="checkbox" checked={section.lineIds.includes(line.id)} onChange={() => toggleLine(i, line.id)} />
                  <span>{line.text}{!section.lineIds.includes(line.id) && usedIds.has(line.id) ? " (used elsewhere)" : ""}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="ccw-creation-row">
            <button type="button" className="ccw-button ccw-compact" onClick={() => setSections((all) => [...all, { id: crypto.randomUUID(), kind: "verse", label: `Section ${all.length + 1}`, lineIds: [] }])}>Add section</button>
            <button type="button" className="ccw-button ccw-button-primary ccw-compact" disabled={busy} onClick={() => act("arrange", { sections }, "Arrangement saved.")}>Save arrangement</button>
          </div>
        </div>
      </section>

      <section className="ccw-panel" aria-labelledby="cr-visual">
        <div className="ccw-panel-head"><h2 id="cr-visual">5 · Visual-art direction</h2><span className="ccw-tag">Optional</span></div>
        <div className="ccw-panel-body">
          <label className="ccw-creation-check"><input type="checkbox" checked={visual.enabled} onChange={(e) => setVisual({ ...visual, enabled: e.target.checked })} /><span>Include visual direction</span></label>
          {visual.enabled && <>
            <label className="ccw-eyebrow" htmlFor="cr-palette">Palette</label>
            <input id="cr-palette" className="ccw-input ccw-wide" value={visual.palette} maxLength={300} onChange={(e) => setVisual({ ...visual, palette: e.target.value })} />
            <label className="ccw-eyebrow" htmlFor="cr-imagery">Imagery</label>
            <textarea id="cr-imagery" className="ccw-textarea ccw-short" value={visual.imagery} maxLength={1000} onChange={(e) => setVisual({ ...visual, imagery: e.target.value })} />
            <label className="ccw-eyebrow" htmlFor="cr-vnotes">Notes</label>
            <textarea id="cr-vnotes" className="ccw-textarea ccw-short" value={visual.notes} maxLength={1000} onChange={(e) => setVisual({ ...visual, notes: e.target.value })} />
          </>}
          <button type="button" className="ccw-button ccw-compact" disabled={busy} onClick={() => act("visual", visual, "Visual direction saved.")}>Save visual direction</button>
        </div>
      </section>

      <section className="ccw-panel" aria-labelledby="cr-money">
        <div className="ccw-panel-head"><h2 id="cr-money">6 · Monetization plan</h2><span className="ccw-tag">Optional · your numbers only</span></div>
        <div className="ccw-panel-body">
          <label className="ccw-creation-check"><input type="checkbox" checked={money.enabled} onChange={(e) => setMoney({ ...money, enabled: e.target.checked })} /><span>Plan how this could earn</span></label>
          {money.enabled && <>
            {money.revenue.map((r, i) => (
              <div className="ccw-creation-row" key={i}>
                <label className="ccw-sr" htmlFor={`cr-ch-${i}`}>Channel</label>
                <input id={`cr-ch-${i}`} className="ccw-input" placeholder="Channel (e.g. Bandcamp)" value={r.channel} onChange={(e) => setMoney({ ...money, revenue: money.revenue.map((x, j) => j === i ? { ...x, channel: e.target.value } : x) })} />
                <label className="ccw-sr" htmlFor={`cr-pr-${i}`}>Price per unit</label>
                <input id={`cr-pr-${i}`} className="ccw-input" inputMode="decimal" placeholder="Price $" value={r.unitPrice} onChange={(e) => setMoney({ ...money, revenue: money.revenue.map((x, j) => j === i ? { ...x, unitPrice: e.target.value } : x) })} />
                <label className="ccw-sr" htmlFor={`cr-un-${i}`}>Units you expect</label>
                <input id={`cr-un-${i}`} className="ccw-input" inputMode="numeric" placeholder="Units" value={r.units} onChange={(e) => setMoney({ ...money, revenue: money.revenue.map((x, j) => j === i ? { ...x, units: e.target.value } : x) })} />
                <button type="button" className="ccw-button ccw-compact" onClick={() => setMoney({ ...money, revenue: money.revenue.filter((_, j) => j !== i) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="ccw-button ccw-compact" onClick={() => setMoney({ ...money, revenue: [...money.revenue, { channel: "", unitPrice: "", units: "" }] })}>Add channel</button>
            <label className="ccw-eyebrow" htmlFor="cr-costs">Costs $</label>
            <input id="cr-costs" className="ccw-input" inputMode="decimal" value={money.costs} onChange={(e) => setMoney({ ...money, costs: e.target.value })} />
          </>}
          <button type="button" className="ccw-button ccw-compact" disabled={busy} onClick={() => act("monetization", {
            enabled: money.enabled,
            costs: Number(money.costs || 0),
            notes: money.notes,
            revenue: money.revenue.map((r) => ({ channel: r.channel, unitPrice: Number(r.unitPrice), units: Number(r.units) })),
          }, "Plan saved.")}>Save plan</button>
          {project.monetizationSummary && <p className="ccw-helper" data-testid="money-summary">
            Gross ${project.monetizationSummary.grossFromYourNumbers.toFixed(2)} − costs ${project.monetizationSummary.costs.toFixed(2)} = ${project.monetizationSummary.netFromYourNumbers.toFixed(2)}. {project.monetizationSummary.label}
          </p>}
        </div>
      </section>

      <section className="ccw-panel" aria-labelledby="cr-complete">
        <div className="ccw-panel-head"><h2 id="cr-complete">7 · Milestones &amp; completion</h2><span className="ccw-tag">ACE: {project.completionDecision.outcome}</span></div>
        <div className="ccw-panel-body">
          {project.milestones.map((m) => (
            <label key={m.id} className="ccw-creation-check">
              <input type="checkbox" checked={m.done} disabled={busy} onChange={(e) => act("milestone", { milestoneId: m.id, done: e.target.checked }, `Milestone ${e.target.checked ? "done" : "reopened"}.`)} />
              <span>{m.label}{m.doneAt ? ` · ${when(m.doneAt)}` : ""}</span>
            </label>
          ))}
          <form className="ccw-creation-row" onSubmit={async (e) => { e.preventDefault(); if (await act("milestone", { label: milestone }, "Milestone added.")) setMilestone(""); }}>
            <label className="ccw-sr" htmlFor="cr-milestone">New milestone</label>
            <input id="cr-milestone" className="ccw-input" value={milestone} maxLength={120} placeholder="New milestone" onChange={(e) => setMilestone(e.target.value)} />
            <button type="submit" className="ccw-button ccw-compact" disabled={busy || !milestone.trim()}>Add</button>
          </form>
          <p className="ccw-helper">ACE: {project.completionDecision.nextStep}</p>
          {project.status === "complete"
            ? <button type="button" className="ccw-button ccw-compact" disabled={busy} onClick={() => act("reopen", {}, "Project reopened.")}>Reopen project</button>
            : <button type="button" className="ccw-button ccw-button-primary ccw-compact" disabled={busy || project.completionDecision.outcome !== "wait" || project.completionDecision.reasons.some((r) => r.startsWith("Blocker:"))} onClick={() => act("complete", { confirm: true }, "Project marked complete.")}>Confirm complete</button>}
          <details className="ccw-creation-history">
            <summary>Project history ({project.history.length})</summary>
            <ol>{project.history.slice().reverse().map((h, i) => <li key={i}>{when(h.at)} · {h.event}</li>)}</ol>
          </details>
        </div>
      </section>
    </div>
  );
}
