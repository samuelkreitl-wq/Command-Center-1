/**
 * Routing rule migrated from AlfonzoCore (`PROJECTS.md` routing rule, keyword lists
 * from `src/lib/alfonzoEngine.ts` and `classifyDomain` in `src/lib/s3.ts`).
 *
 *   Intent → remember → classify domain → pick organ.
 *
 * This is a read-only label for where a request belongs. It never runs anything and
 * never changes DocBot's category, navigation or confirmation rules; ACE and the
 * existing gates still decide. Left out on purpose: AlfonzoCore's invented phases,
 * 14-day timelines, "Executing" statuses and the random Groundskeeper.
 *
 * Fixed from the source: AlfonzoCore matched substrings, so "ci" matched
 * "special" and "art" matched "start". Matching here uses whole words.
 */
import { projectsForDomain, type ProjectDomain, type ProjectOrgan } from "./project-registry.js";

export type RouteIntent = "retrieve" | "act";

export type RouteLabel = {
  intent: RouteIntent;
  domain: ProjectDomain | "general";
  organ: ProjectOrgan | null;
  /** Where this belongs inside the Command Center, if anywhere. */
  inApp: string | null;
  /** Container → destination, e.g. ["Command Center", "Money Bot"]. */
  path: string[];
  /** Routing is done by Sophia's kernel, which sits inside the Command Center. */
  routedBy: "Command Center › Sophia › AlfonzoCore kernel";
  /** Related project records from the migrated registry. Not connections. */
  relatedProjects: Array<{ id: string; name: string }>;
  rule: string;
  executes: false;
};

const words = (list: string[]) => new RegExp(`\\b(?:${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i");

const TEACHING = words(["sophia", "spiral", "evolve", "learn", "integrate", "transcend", "teach", "change", "emotion", "pattern"]);
const BUILD = words(["build", "ship", "deploy", "launch", "scaffold", "replit", "vercel"]);
const FINANCE = words(["market", "markets", "trade", "trading", "position", "hedge", "backtest", "pnl", "kalshi", "polymarket", "btc", "bitcoin", "bet", "odds"]);
const MUSIC = words(["stem", "stems", "master", "mix", "daw", "ableton", "logic", "bandlab", "sample", "bounce", "song", "album", "lyric", "lyrics"]);
const CODING = words(["repo", "test", "tests", "ci", "commit", "diff", "review", "branch", "code", "github"]);
const ART = words(["book", "books", "shopify", "art", "paint", "artlist", "poem"]);
const OPS = words(["clean", "sweep", "cache", "orphan", "storage", "prune", "planner", "meal", "weekly review"]);
const RETRIEVE = /\b(?:get|find|pull up|bring up|retrieve|recall|where (?:is|are|did)|what did)\b[\s\S]{0,60}\b(?:stuff|things?|files?|notes?|last|previous|earlier|again)\b|\bthe [\w' -]{1,40} stuff\b/i;

const ROUTES: Record<ProjectDomain | "general", { organ: ProjectOrgan | null; inApp: string | null; rule: string }> = {
  trading: { organ: "spiral", inApp: "Money Bot", rule: "Trade / Kalshi → Finance (Money Bot here) + Sophia Kalshi review. Orders still need the Place bet gate." },
  builder: { organ: "desktop", inApp: "Code Bot (planned)", rule: "Build / ship / Replit / Vercel → Coding + this repo." },
  music: { organ: "desktop", inApp: "Creation (your own lines only)", rule: "Song / stems → Music. No DAW is connected; Creation keeps lyrics you write." },
  art: { organ: "browser", inApp: "Creation", rule: "Book / art / Shopify → Art. Nothing is listed or published from here." },
  teaching: { organ: "memory", inApp: "Sophia (Creation reflection)", rule: "Teach / change / emotion → Sophia. Her Notion Transformation Engine is not connected here." },
  ops: { organ: "terminal", inApp: null, rule: "Ground / practicality → operations. No sweep runs from here." },
  command: { organ: "ai", inApp: "Command Center", rule: "Command Center requests stay in this app." },
  general: { organ: null, inApp: null, rule: "No domain matched; DocBot's own rules apply." },
};

export function classifyRequestDomain(text: string): ProjectDomain | "general" {
  // Same precedence as AlfonzoCore evaluateCommand: Sophia unless it is about money,
  // then build, finance, music, coding, ground. Art comes from s3.ts classifyDomain.
  if (TEACHING.test(text) && !FINANCE.test(text)) return "teaching";
  if (BUILD.test(text)) return "builder";
  if (FINANCE.test(text)) return "trading";
  if (MUSIC.test(text)) return "music";
  if (CODING.test(text)) return "builder";
  if (ART.test(text)) return "art";
  if (OPS.test(text)) return "ops";
  return "general";
}

export function routeRequest(text: string): RouteLabel {
  const domain = classifyRequestDomain(text);
  const route = ROUTES[domain];
  const intent: RouteIntent = RETRIEVE.test(text) ? "retrieve" : "act";
  return {
    intent,
    domain,
    organ: route.organ,
    inApp: route.inApp,
    path: route.inApp && route.inApp !== "Command Center" ? ["Command Center", route.inApp] : ["Command Center"],
    routedBy: "Command Center › Sophia › AlfonzoCore kernel",
    relatedProjects: projectsForDomain(domain).map(({ id, name }) => ({ id, name })),
    rule: intent === "retrieve"
      ? `Retrieval, not a new subject: look in memory first. ${route.rule}`
      : route.rule,
    executes: false,
  };
}
