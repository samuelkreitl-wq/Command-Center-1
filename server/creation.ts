import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decideAce, type AceDecision } from "./ace.js";
import { appendCommandCenterEvent } from "./store.js";

/**
 * Creation Bot — Electronic Alchemy.
 *
 * Every line of writing here is authored by the user. The bot never generates,
 * completes, or rewrites lyrics or poem lines; it only stores, orders, and reports
 * what is missing. Reflection prompts are fixed questions, not an AI reply, and
 * nothing here is therapy or clinical advice.
 *
 * Persistence uses the existing Money Desk file store root (no new database), and
 * every change is logged to the shared Command Center event history first
 * (memory-first rule carried over from AlfonzoCore: log → act → log result).
 */

export const NONCLINICAL_NOTICE =
  "Reflection here is personal journaling, not therapy, diagnosis, or crisis support. If you are in crisis or thinking about harming yourself, call or text 988 (US Suicide & Crisis Lifeline) or your local emergency number.";

export const REFLECTION_PROMPTS = [
  "What feeling is closest to the surface right now?",
  "Where did you notice it today — a moment, a place, a person?",
  "What does this feeling want you to remember?",
  "If this feeling were a color or a sound, what would it be?",
  "What part of this do you want to keep in the work?",
] as const;

const CRISIS_PATTERN = /\b(suicid\w*|kill (?:my|him|her)self|end (?:it|my life)|self[- ]harm|hurt myself|don'?t want to (?:live|be here))\b/i;

export const SECTION_KINDS = ["intro", "verse", "pre-chorus", "chorus", "bridge", "outro", "other"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export type Reflection = { id: string; at: string; prompt: string; text: string; feeling?: string };
export type LyricLine = { id: string; at: string; text: string; tags: string[] };
export type ArrangementSection = { id: string; kind: SectionKind; label: string; lineIds: string[] };
export type Milestone = { id: string; label: string; done: boolean; doneAt: string | null };
export type RevenueLine = { id: string; channel: string; unitPrice: number; units: number };

export type CreationProject = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  status: "active" | "complete";
  completedAt: string | null;
  reflections: Reflection[];
  poem: { meaning: string; lines: string[]; updatedAt: string | null };
  lyricBank: LyricLine[];
  arrangement: ArrangementSection[];
  visual: { enabled: boolean; palette: string; imagery: string; notes: string; updatedAt: string | null };
  monetization: { enabled: boolean; revenue: RevenueLine[]; costs: number; notes: string; updatedAt: string | null };
  milestones: Milestone[];
  history: Array<{ at: string; event: string }>;
};

export type ArrangementView = Array<ArrangementSection & { lines: Array<{ id: string; text: string } | { id: string; missing: true }>; needsLines: boolean }>;

export type ProjectView = CreationProject & {
  arrangementView: ArrangementView;
  completion: { done: number; total: number; percent: number };
  monetizationSummary: null | { grossFromYourNumbers: number; costs: number; netFromYourNumbers: number; label: string };
  completionDecision: AceDecision;
  nextReflectionPrompt: string;
};

export type CreationResult = { project: ProjectView; memory: "logged" | "degraded"; crisisNotice?: string };

export class CreationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const MAX_PROJECTS = 200;
const MAX_TEXT = 4_000;
const MAX_LINE = 400;
const MAX_ITEMS = 500;
const DEFAULT_MILESTONES = ["Reflect on what this is about", "Write the meaning first", "Collect your own lines", "Arrange the sections", "Final read-through"];

function file(root: string): string {
  return path.join(root, "creation", "projects.json");
}

function text(value: unknown, field: string, max = MAX_TEXT, required = true): string {
  if (value == null) {
    if (!required) return "";
    throw new CreationError(`${field} is required.`);
  }
  if (typeof value !== "string") throw new CreationError(`${field} must be text.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new CreationError(`${field} is required.`);
  if (trimmed.length > max) throw new CreationError(`${field} is longer than ${max} characters.`);
  return trimmed;
}

function money(value: unknown, field: string): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) throw new CreationError(`${field} must be a non-negative number.`);
  return Math.round(n * 100) / 100;
}

export function readProjects(root: string): CreationProject[] {
  const f = file(root);
  if (!existsSync(f)) return [];
  const parsed = JSON.parse(readFileSync(f, "utf8")) as unknown;
  if (!Array.isArray(parsed)) throw new CreationError("Creation project file is not a list; it was left untouched.", 500);
  return parsed as CreationProject[];
}

function writeProjects(root: string, projects: CreationProject[]): void {
  const dir = path.join(root, "creation");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = file(root);
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(projects, null, 2), { mode: 0o600 });
  renameSync(tmp, target);
  chmodSync(target, 0o600);
}

function logEvent(root: string, event: Record<string, unknown>): boolean {
  try {
    appendCommandCenterEvent(root, { eventType: "creation", id: randomUUID(), ...event });
    return true;
  } catch {
    return false;
  }
}

export function viewProject(project: CreationProject, now = new Date()): ProjectView {
  const bank = new Map(project.lyricBank.map((line) => [line.id, line]));
  const arrangementView: ArrangementView = project.arrangement.map((section) => {
    const lines = section.lineIds.map((id) => {
      const line = bank.get(id);
      return line ? { id, text: line.text } : { id, missing: true as const };
    });
    return { ...section, lines, needsLines: !lines.some((line) => "text" in line) };
  });
  const done = project.milestones.filter((m) => m.done).length;
  const total = project.milestones.length;
  const gross = project.monetization.revenue.reduce((sum, line) => sum + line.unitPrice * line.units, 0);
  const sectionsNeedingLines = arrangementView.filter((s) => s.needsLines).map((s) => s.label);
  const openMilestones = project.milestones.filter((m) => !m.done).map((m) => m.label);
  const blockers = [
    ...(project.poem.meaning ? [] : ["Write what the piece means before marking it complete."]),
    ...(sectionsNeedingLines.length ? [`These sections need your lines: ${sectionsNeedingLines.join(", ")}.`] : []),
    ...(openMilestones.length ? [`Open milestones: ${openMilestones.join(", ")}.`] : []),
  ];
  const completionDecision = decideAce({
    action: `Mark “${project.title}” complete`,
    domain: "creative",
    evidence: [
      { claim: "Milestones are checked off", source: "project milestones", kind: "user-entered", supports: total > 0 && done === total },
      { claim: "Meaning is written", source: "poem", kind: "user-entered", supports: Boolean(project.poem.meaning) },
    ],
    blockers,
    authorization: { required: true, granted: false, gate: "your confirmation" },
  }, now);
  return {
    ...project,
    arrangementView,
    completion: { done, total, percent: total ? Math.round((done / total) * 100) : 0 },
    monetizationSummary: project.monetization.enabled
      ? {
          grossFromYourNumbers: Math.round(gross * 100) / 100,
          costs: project.monetization.costs,
          netFromYourNumbers: Math.round((gross - project.monetization.costs) * 100) / 100,
          label: "Arithmetic on the numbers you entered. This is a planning scenario, not a forecast and not earnings.",
        }
      : null,
    completionDecision,
    nextReflectionPrompt: REFLECTION_PROMPTS[project.reflections.length % REFLECTION_PROMPTS.length],
  };
}

export function listProjectViews(root: string): { projects: ProjectView[]; notice: string; prompts: readonly string[]; sectionKinds: readonly string[] } {
  return {
    projects: readProjects(root).map((p) => viewProject(p)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    notice: NONCLINICAL_NOTICE,
    prompts: REFLECTION_PROMPTS,
    sectionKinds: SECTION_KINDS,
  };
}

export function createProject(root: string, body: Record<string, unknown>, now = new Date()): CreationResult {
  const title = text(body.title, "Title", 120);
  const projects = readProjects(root);
  if (projects.length >= MAX_PROJECTS) throw new CreationError("Project limit reached.");
  const at = now.toISOString();
  const project: CreationProject = {
    id: randomUUID(),
    title,
    createdAt: at,
    updatedAt: at,
    status: "active",
    completedAt: null,
    reflections: [],
    poem: { meaning: "", lines: [], updatedAt: null },
    lyricBank: [],
    arrangement: [],
    visual: { enabled: false, palette: "", imagery: "", notes: "", updatedAt: null },
    monetization: { enabled: false, revenue: [], costs: 0, notes: "", updatedAt: null },
    milestones: DEFAULT_MILESTONES.map((label) => ({ id: randomUUID(), label, done: false, doneAt: null })),
    history: [{ at, event: "Project created" }],
  };
  const memory = logEvent(root, { recordedAt: at, action: "create", projectId: project.id, title });
  writeProjects(root, [...projects, project]);
  return { project: viewProject(project, now), memory: memory ? "logged" : "degraded" };
}

export const CREATION_ACTIONS = ["reflect", "poem", "lyric", "remove-lyric", "arrange", "visual", "monetization", "milestone", "complete", "reopen"] as const;
export type CreationAction = (typeof CREATION_ACTIONS)[number];

export function updateProject(root: string, id: string, action: string, body: Record<string, unknown>, now = new Date()): CreationResult {
  if (!(CREATION_ACTIONS as readonly string[]).includes(action)) throw new CreationError("Unknown Creation action.", 404);
  const projects = readProjects(root);
  const index = projects.findIndex((p) => p.id === id);
  if (index < 0) throw new CreationError("Project not found.", 404);
  const project: CreationProject = structuredClone(projects[index]);
  const at = now.toISOString();
  let event = "";
  let crisisNotice: string | undefined;

  // Memory-first: record the intent before acting.
  const memoryBefore = logEvent(root, { recordedAt: at, action, projectId: id, phase: "received" });

  switch (action as CreationAction) {
    case "reflect": {
      const entry = text(body.text, "Reflection");
      if (project.reflections.length >= MAX_ITEMS) throw new CreationError("Reflection limit reached for this project.");
      const feeling = text(body.feeling, "Feeling", 60, false);
      project.reflections.push({ id: randomUUID(), at, prompt: text(body.prompt, "Prompt", 200, false) || viewProject(project).nextReflectionPrompt, text: entry, ...(feeling ? { feeling } : {}) });
      if (CRISIS_PATTERN.test(entry)) crisisNotice = NONCLINICAL_NOTICE;
      event = "Reflection saved";
      break;
    }
    case "poem": {
      const meaning = text(body.meaning, "Meaning", 1_000);
      const lines = body.lines == null ? project.poem.lines : Array.isArray(body.lines)
        ? body.lines.map((line, i) => text(line, `Poem line ${i + 1}`, MAX_LINE, false)).filter(Boolean)
        : (() => { throw new CreationError("Poem lines must be a list."); })();
      if (lines.length > 200) throw new CreationError("Poem is limited to 200 lines.");
      project.poem = { meaning, lines, updatedAt: at };
      event = "Poem meaning and lines saved";
      break;
    }
    case "lyric": {
      const line = text(body.text, "Lyric line", MAX_LINE);
      if (project.lyricBank.length >= MAX_ITEMS) throw new CreationError("Lyric bank limit reached.");
      const tags = Array.isArray(body.tags) ? body.tags.map((t, i) => text(t, `Tag ${i + 1}`, 40)).slice(0, 10) : [];
      project.lyricBank.push({ id: randomUUID(), at, text: line, tags });
      event = "Lyric line added to bank";
      break;
    }
    case "remove-lyric": {
      if (body.confirm !== true) throw new CreationError("Removing a lyric line needs confirm: true.");
      const lineId = text(body.lineId, "Line id", 64);
      if (!project.lyricBank.some((l) => l.id === lineId)) throw new CreationError("That line is not in the bank.", 404);
      project.lyricBank = project.lyricBank.filter((l) => l.id !== lineId);
      project.arrangement = project.arrangement.map((s) => ({ ...s, lineIds: s.lineIds.filter((l) => l !== lineId) }));
      event = "Lyric line removed";
      break;
    }
    case "arrange": {
      if (!Array.isArray(body.sections)) throw new CreationError("Arrangement needs a list of sections.");
      if (body.sections.length > 40) throw new CreationError("Arrangement is limited to 40 sections.");
      const bankIds = new Set(project.lyricBank.map((l) => l.id));
      project.arrangement = body.sections.map((raw, i) => {
        if (!raw || typeof raw !== "object") throw new CreationError(`Section ${i + 1} is invalid.`);
        const s = raw as Record<string, unknown>;
        const kind = (SECTION_KINDS as readonly string[]).includes(String(s.kind)) ? (s.kind as SectionKind) : (() => { throw new CreationError(`Section ${i + 1} has an unknown kind.`); })();
        const lineIds = Array.isArray(s.lineIds) ? s.lineIds.map(String) : [];
        const unknown = lineIds.filter((l) => !bankIds.has(l));
        if (unknown.length) throw new CreationError(`Section ${i + 1} references lines that are not in your lyric bank. Add them to the bank first; the arrangement never invents lines.`);
        return { id: typeof s.id === "string" && s.id ? s.id.slice(0, 64) : randomUUID(), kind, label: text(s.label, `Section ${i + 1} label`, 60, false) || kind, lineIds };
      });
      event = "Arrangement saved";
      break;
    }
    case "visual": {
      project.visual = {
        enabled: body.enabled === true,
        palette: text(body.palette, "Palette", 300, false),
        imagery: text(body.imagery, "Imagery", 1_000, false),
        notes: text(body.notes, "Visual notes", 1_000, false),
        updatedAt: at,
      };
      event = project.visual.enabled ? "Visual direction saved" : "Visual direction turned off";
      break;
    }
    case "monetization": {
      const revenue = Array.isArray(body.revenue) ? body.revenue.slice(0, 20).map((raw, i) => {
        const r = (raw ?? {}) as Record<string, unknown>;
        return { id: randomUUID(), channel: text(r.channel, `Channel ${i + 1}`, 80), unitPrice: money(r.unitPrice, `Price ${i + 1}`), units: money(r.units, `Units ${i + 1}`) };
      }) : [];
      project.monetization = { enabled: body.enabled === true, revenue, costs: money(body.costs ?? 0, "Costs"), notes: text(body.notes, "Plan notes", 1_000, false), updatedAt: at };
      event = project.monetization.enabled ? "Monetization plan saved" : "Monetization plan turned off";
      break;
    }
    case "milestone": {
      if (typeof body.label === "string" && body.label.trim() && body.milestoneId == null) {
        if (project.milestones.length >= 50) throw new CreationError("Milestone limit reached.");
        project.milestones.push({ id: randomUUID(), label: text(body.label, "Milestone", 120), done: false, doneAt: null });
        event = "Milestone added";
      } else {
        const milestone = project.milestones.find((m) => m.id === body.milestoneId);
        if (!milestone) throw new CreationError("Milestone not found.", 404);
        milestone.done = body.done === true;
        milestone.doneAt = milestone.done ? at : null;
        event = `Milestone ${milestone.done ? "completed" : "reopened"}: ${milestone.label}`;
      }
      break;
    }
    case "complete": {
      const current = viewProject(project, now).completionDecision;
      const decision = decideAce({
        action: current.action,
        domain: "creative",
        evidence: [],
        minSupportingEvidence: 0,
        blockers: current.reasons.filter((r) => r.startsWith("Blocker: ")).map((r) => r.slice("Blocker: ".length)),
        authorization: { required: true, granted: body.confirm === true, gate: "your confirmation" },
      }, now);
      if (decision.outcome !== "act") throw new CreationError(`Not marked complete (ACE: ${decision.outcome}). ${decision.nextStep}`, 409);
      project.status = "complete";
      project.completedAt = at;
      event = "Project marked complete";
      break;
    }
    case "reopen": {
      project.status = "active";
      project.completedAt = null;
      event = "Project reopened";
      break;
    }
  }

  project.updatedAt = at;
  project.history = [...project.history, { at, event }].slice(-200);
  projects[index] = project;
  writeProjects(root, projects);
  const memoryAfter = logEvent(root, { recordedAt: at, action, projectId: id, phase: "result", event });
  return { project: viewProject(project, now), memory: memoryBefore && memoryAfter ? "logged" : "degraded", ...(crisisNotice ? { crisisNotice } : {}) };
}
