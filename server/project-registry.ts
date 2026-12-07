/**
 * Project registry migrated from AlfonzoCore (`PROJECTS.md` + `src/lib/projects.ts`).
 *
 * These are the user's project surfaces outside this app. They are records, not
 * connections: `sourceClaim` is what AlfonzoCore said on its last commit, and
 * nothing here has been health-checked by Sophia Command Center. The only surface
 * verified from this runtime is this app itself.
 *
 * Hierarchy (set by the owner on 2026-12-03): Command Center is the container
 * (this app), Sophia lives inside it, and AlfonzoCore is Sophia's kernel. Every
 * other surface hangs off the Command Center as an outside record.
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

export type ProjectLayer = "container" | "sophia" | "kernel" | "surface";

export type ProjectSurface = {
  id: string;
  name: string;
  layer: ProjectLayer;
  /** Id of the record this one sits inside; null only for the container. */
  parent: string | null;
  /** What of this record actually runs inside this app, if anything. */
  inApp: string | null;
  domain: ProjectDomain;
  organ: ProjectOrgan;
  /** What AlfonzoCore recorded. Never treated as current health. */
  sourceClaim: "live" | "paused" | "needs_url" | "none";
  /** What this app can say from its own runtime. */
  verification: "this-app" | "in-app-partial" | "not-verified";
  url: string | null;
  notes: string;
  provenance: { source: string; file: string };
};

const fromProjects = { source: `${ALFONZO_SOURCE.repo}@${ALFONZO_SOURCE.commit.slice(0, 7)}`, file: "src/lib/projects.ts" };
const fromMarkdown = { source: fromProjects.source, file: "PROJECTS.md" };

export const PROJECT_SURFACES: readonly ProjectSurface[] = Object.freeze([
  { id: "command-center", name: "Command Center (this app)", layer: "container", parent: null, domain: "command", organ: "ai", sourceClaim: "needs_url", verification: "this-app", url: null, inApp: "The whole app: Money Bot, Creation, DocBot, System & Integrations, Architecture / status.", notes: "AlfonzoCore listed the Replit Command Center as needing a URL. This app is that Command Center and the container for everything below.", provenance: fromProjects },
  { id: "sophia", name: "Sophia", layer: "sophia", parent: "command-center", domain: "teaching", organ: "memory", sourceClaim: "live", verification: "in-app-partial", url: null, inApp: "DocBot review, ACE decisions, governance checks and Creation reflection run inside this app.", notes: "Sophia's Notion instructions, Transformation Engine and daily reviews (09:00 and 09:15 ET) live in Notion and are not connected to this app.", provenance: fromProjects },
  { id: "alfonzo-core", name: "AlfonzoCore (Sophia's kernel)", layer: "kernel", parent: "sophia", domain: "command", organ: "ai", sourceClaim: "live", verification: "in-app-partial", url: "https://github.com/samuelkreitl-wq/AlfonzoCore", inApp: "Project registry, routing rule, memory-first logging and the logging failure rule, migrated from commit b968ffb.", notes: "The rest of the GitHub repo was reviewed and left out on purpose. The three Replit AlfonzoCore projects could not be read and are not merged.", provenance: fromProjects },
  { id: "vercel-alfonzo-core", name: "Vercel alfonzo-core", layer: "surface", parent: "alfonzo-core", domain: "command", organ: "browser", sourceClaim: "none", verification: "not-verified", url: null, inApp: null, notes: "Published AlfonzoCore skin linked to the same repo, per PROJECTS.md. Not connected.", provenance: fromMarkdown },
  { id: "onspace", name: "Onspace builder", layer: "surface", parent: "command-center", domain: "builder", organ: "browser", sourceClaim: "live", verification: "not-verified", url: "https://onspace.ai", inApp: null, notes: "Alternate construction surface, not a second brain.", provenance: fromProjects },
  { id: "money-os", name: "Money OS terminal", layer: "surface", parent: "command-center", domain: "trading", organ: "browser", sourceClaim: "paused", verification: "not-verified", url: null, inApp: null, notes: "Emergent money-os-terminal, paused on credits in Aug 2026. The working desk is the Money Bot tab here.", provenance: fromProjects },
  { id: "kalshi-bot", name: "BTC 15M Bot — Kalshi", layer: "surface", parent: "command-center", domain: "trading", organ: "spiral", sourceClaim: "live", verification: "not-verified", url: null, inApp: null, notes: "Notion row plus a 09:15 ET Sophia review. Not connected to this app.", provenance: fromProjects },
  { id: "music", name: "Album Vol.03 / Fonzie", layer: "surface", parent: "command-center", domain: "music", organ: "desktop", sourceClaim: "live", verification: "not-verified", url: null, inApp: null, notes: "Ableton / Logic on the desktop. Retrieve, do not reinvent. No Ableton or BandLab connection exists here.", provenance: fromProjects },
  { id: "books", name: "Books / Shopify / Artlist", layer: "surface", parent: "command-center", domain: "art", organ: "browser", sourceClaim: "live", verification: "not-verified", url: null, inApp: null, notes: "Birth = published or listed. Not connected to this app.", provenance: fromProjects },
  { id: "webull", name: "Webull holdings", layer: "surface", parent: "command-center", domain: "trading", organ: "browser", sourceClaim: "none", verification: "not-verified", url: null, inApp: null, notes: "Ground: holdings. Not connected; no balances are read.", provenance: fromMarkdown },
  { id: "daily-stock-tracker", name: "Daily Stock Tracker", layer: "surface", parent: "command-center", domain: "trading", organ: "browser", sourceClaim: "none", verification: "not-verified", url: null, inApp: null, notes: "TSLA, NVDA, PLTR, BTC, ETH. Not connected.", provenance: fromMarkdown },
  { id: "language-practice", name: "Language Practice automation", layer: "surface", parent: "command-center", domain: "teaching", organ: "ai", sourceClaim: "none", verification: "not-verified", url: null, inApp: null, notes: "Evolution. Not connected.", provenance: fromMarkdown },
  { id: "planner", name: "Daily Planner / Task Extractor / Weekly Review", layer: "surface", parent: "command-center", domain: "ops", organ: "ai", sourceClaim: "none", verification: "not-verified", url: null, inApp: null, notes: "Practicality. Not connected.", provenance: fromMarkdown },
  { id: "meal-planner", name: "Meal Planner", layer: "surface", parent: "command-center", domain: "ops", organ: "ai", sourceClaim: "none", verification: "not-verified", url: null, inApp: null, notes: "Ground. Not connected.", provenance: fromMarkdown },
].map((surface) => Object.freeze(surface)) as ProjectSurface[]);

export function listProjectSurfaces(): { source: typeof ALFONZO_SOURCE; surfaces: readonly ProjectSurface[]; note: string } {
  return {
    source: ALFONZO_SOURCE,
    surfaces: PROJECT_SURFACES,
    note: "Command Center contains Sophia; AlfonzoCore is Sophia's kernel. Only what runs in this app is checked here; every other status is AlfonzoCore's last claim, not a health check.",
  };
}

export function projectsForDomain(domain: ProjectDomain | "general"): ProjectSurface[] {
  if (domain === "general") return [];
  return PROJECT_SURFACES.filter((surface) => surface.domain === domain && surface.layer === "surface");
}
