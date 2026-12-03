/**
 * Project registry migrated from AlfonzoCore (`PROJECTS.md` + `src/lib/projects.ts`).
 *
 * These are the user's project surfaces outside this app. They are records, not
 * connections: `sourceClaim` is what AlfonzoCore said on its last commit, and
 * nothing here has been health-checked by Sophia Command Center. The only surface
 * verified from this runtime is this app itself.
 *
 * Changes from the source:
 * - The list is frozen. AlfonzoCore's `bindReplit` mutated a shared in-memory list.
 * - "Replit Command Center (needs URL)" is now this app, because this is the
 *   Replit Command Center the consolidation targets.
 * - AlfonzoCore's own "canonical architecture" note is kept as a quote, not as a
 *   status; this app does not treat any project as canonical without evidence.
 */

export const ALFONZO_SOURCE = {
  repo: "github:samuelkreitl-wq/AlfonzoCore",
  commit: "b968ffb951ac5b725c6e3d539501c82f93e7335a",
  committedAt: "2026-10-22T13:26:08Z",
} as const;

export type ProjectDomain = "command" | "trading" | "music" | "art" | "teaching" | "ops" | "builder";
export type ProjectOrgan = "ai" | "browser" | "desktop" | "terminal" | "memory" | "spiral";

export type ProjectSurface = {
  id: string;
  name: string;
  domain: ProjectDomain;
  organ: ProjectOrgan;
  /** What AlfonzoCore recorded. Never treated as current health. */
  sourceClaim: "live" | "paused" | "needs_url" | "none";
  /** What this app can say from its own runtime. */
  verification: "this-app" | "not-verified";
  url: string | null;
  notes: string;
  provenance: { source: string; file: string };
};

const fromProjects = { source: `${ALFONZO_SOURCE.repo}@${ALFONZO_SOURCE.commit.slice(0, 7)}`, file: "src/lib/projects.ts" };
const fromMarkdown = { source: fromProjects.source, file: "PROJECTS.md" };

export const PROJECT_SURFACES: readonly ProjectSurface[] = Object.freeze([
  { id: "sophia-command-center", name: "Sophia Command Center (this app)", domain: "command", organ: "ai", sourceClaim: "needs_url", verification: "this-app", url: null, notes: "AlfonzoCore listed the Replit Command Center as needing a URL. This app is that Command Center.", provenance: fromProjects },
  { id: "alfonzo-core", name: "AlfonzoCore", domain: "command", organ: "ai", sourceClaim: "live", verification: "not-verified", url: "https://github.com/samuelkreitl-wq/AlfonzoCore", notes: "Source of the registry, routing rule and memory-first rule. Its own note calls it canonical architecture; this app does not accept that without evidence.", provenance: fromProjects },
  { id: "vercel-alfonzo-core", name: "Vercel alfonzo-core", domain: "command", organ: "browser", sourceClaim: "none", verification: "not-verified", url: null, notes: "Published AlfonzoCore skin linked to the same repo, per PROJECTS.md.", provenance: fromMarkdown },
  { id: "onspace", name: "Onspace builder", domain: "builder", organ: "browser", sourceClaim: "live", verification: "not-verified", url: "https://onspace.ai", notes: "Alternate construction surface, not a second brain.", provenance: fromProjects },
  { id: "money-os", name: "Money OS terminal", domain: "trading", organ: "browser", sourceClaim: "paused", verification: "not-verified", url: null, notes: "Emergent money-os-terminal, paused on credits in Aug 2026. The working desk is the Money Bot tab here.", provenance: fromProjects },
  { id: "kalshi-bot", name: "BTC 15M Bot — Kalshi", domain: "trading", organ: "spiral", sourceClaim: "live", verification: "not-verified", url: null, notes: "Notion row plus a 09:15 ET Sophia review. Not connected to this app.", provenance: fromProjects },
  { id: "sophia", name: "Sophia intelligence", domain: "teaching", organ: "memory", sourceClaim: "live", verification: "not-verified", url: null, notes: "Notion instructions, Transformation Engine and daily reviews (09:00 and 09:15 ET). Not connected to this app.", provenance: fromProjects },
  { id: "music", name: "Album Vol.03 / Fonzie", domain: "music", organ: "desktop", sourceClaim: "live", verification: "not-verified", url: null, notes: "Ableton / Logic on the desktop. Retrieve, do not reinvent. No Ableton or BandLab connection exists here.", provenance: fromProjects },
  { id: "books", name: "Books / Shopify / Artlist", domain: "art", organ: "browser", sourceClaim: "live", verification: "not-verified", url: null, notes: "Birth = published or listed. Not connected to this app.", provenance: fromProjects },
  { id: "webull", name: "Webull holdings", domain: "trading", organ: "browser", sourceClaim: "none", verification: "not-verified", url: null, notes: "Ground: holdings. Not connected; no balances are read.", provenance: fromMarkdown },
  { id: "daily-stock-tracker", name: "Daily Stock Tracker", domain: "trading", organ: "browser", sourceClaim: "none", verification: "not-verified", url: null, notes: "TSLA, NVDA, PLTR, BTC, ETH. Not connected.", provenance: fromMarkdown },
  { id: "language-practice", name: "Language Practice automation", domain: "teaching", organ: "ai", sourceClaim: "none", verification: "not-verified", url: null, notes: "Evolution. Not connected.", provenance: fromMarkdown },
  { id: "planner", name: "Daily Planner / Task Extractor / Weekly Review", domain: "ops", organ: "ai", sourceClaim: "none", verification: "not-verified", url: null, notes: "Practicality. Not connected.", provenance: fromMarkdown },
  { id: "meal-planner", name: "Meal Planner", domain: "ops", organ: "ai", sourceClaim: "none", verification: "not-verified", url: null, notes: "Ground. Not connected.", provenance: fromMarkdown },
].map((surface) => Object.freeze(surface)) as ProjectSurface[]);

export function listProjectSurfaces(): { source: typeof ALFONZO_SOURCE; surfaces: readonly ProjectSurface[]; note: string } {
  return {
    source: ALFONZO_SOURCE,
    surfaces: PROJECT_SURFACES,
    note: "Records migrated from AlfonzoCore. Only this app is verified from this runtime; every other status is AlfonzoCore's last claim, not a health check.",
  };
}

export function projectsForDomain(domain: ProjectDomain | "general"): ProjectSurface[] {
  if (domain === "general") return [];
  return PROJECT_SURFACES.filter((surface) => surface.domain === domain && surface.verification !== "this-app");
}
