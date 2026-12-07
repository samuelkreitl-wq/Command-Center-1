export type ProjectSurface = {
  id: string;
  name: string;
  domain: "command" | "trading" | "music" | "art" | "teaching" | "ops" | "builder";
  organ: "ai" | "browser" | "desktop" | "terminal" | "memory" | "spiral";
  status: "live" | "paused" | "needs_url";
  url?: string;
  notes: string;
};

/**
 * Registry merged from AlfonzoCore PROJECTS.md and src/lib/projects.ts.
 * Command-Center-1 is the canonical center. AlfonzoCore stays the backup repo.
 */
export const PROJECTS: ProjectSurface[] = [
  {
    id: "command-center",
    name: "Command Center",
    domain: "command",
    organ: "terminal",
    status: "live",
    url: "https://github.com/samuelkreitl-wq/Command-Center-1",
    notes: "Canonical Command Center. The Alfonzo kernel lives in alfonzo/ in this repo.",
  },
  {
    id: "alfonzo-core",
    name: "AlfonzoCore backup",
    domain: "command",
    organ: "ai",
    status: "live",
    url: "https://github.com/samuelkreitl-wq/AlfonzoCore",
    notes: "Untouched backup repository. Vercel project alfonzo-core still publishes that repo until Samuel retargets it. This repo does not deploy.",
  },
  {
    id: "replit-command",
    name: "Replit Command Center",
    domain: "builder",
    organ: "desktop",
    status: "needs_url",
    notes: "No Replit App URL is on file. Paste one to bind. Do not invent a URL.",
  },
  {
    id: "onspace",
    name: "Onspace builder",
    domain: "builder",
    organ: "browser",
    status: "live",
    url: "https://onspace.ai",
    notes: "Alternate construction surface, not a second brain.",
  },
  {
    id: "money-os",
    name: "Money OS desk",
    domain: "trading",
    organ: "terminal",
    status: "live",
    url: "https://github.com/samuelkreitl-wq/Command-Center-1",
    notes: "This repo's money-os-desk. Paper desk and Money Bot. The command router does not place an order.",
  },
  {
    id: "kalshi-bot",
    name: "BTC 15M desk",
    domain: "trading",
    organ: "spiral",
    status: "live",
    notes: "BTC 15 desk in this repo. Paper and review. Sophia Kalshi review stays a pointer, not a new bot.",
  },
  {
    id: "sophia",
    name: "Sophia intelligence",
    domain: "teaching",
    organ: "memory",
    status: "live",
    notes: "Notion instructions + Transformation Engine + daily reviews. Pointer only.",
  },
  {
    id: "music",
    name: "Album Vol.03 / Fonzie",
    domain: "music",
    organ: "desktop",
    status: "live",
    notes: "Ableton / Logic. Retrieve, do not reinvent.",
  },
  {
    id: "books",
    name: "Books / Shopify / Artlist",
    domain: "art",
    organ: "browser",
    status: "live",
    notes: "Integration / beauty. Birth = published or listed.",
  },
];

export function bindReplit(url: string, projects: ProjectSurface[] = PROJECTS): ProjectSurface {
  const trimmed = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Replit URL must be an http(s) URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Replit URL must be an http(s) URL");
  }
  const row = projects.find((project) => project.id === "replit-command");
  if (!row) throw new Error("replit-command missing");
  row.url = parsed.toString();
  row.status = "live";
  return row;
}
