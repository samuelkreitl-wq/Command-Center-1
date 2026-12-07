/**
 * S3 Living System — operating kernel.
 * Source 0 → Command Center → organs → world → experience → spiral.
 * Ported from AlfonzoCore src/lib/s3.ts. The AlfonzoCore repo is unchanged.
 */

export type S3Organ = "ai" | "browser" | "desktop" | "terminal" | "memory" | "spiral";

export type S3Phase =
  | "capture"
  | "log"
  | "remember"
  | "connect"
  | "understand"
  | "act"
  | "observe"
  | "learn";

export const MEMORY_FIRST: S3Phase[] = [
  "capture",
  "log",
  "remember",
  "connect",
  "understand",
  "act",
];

export const DNA = [
  "Source 0 is the creator. The system serves intent.",
  "Memory before action.",
  "Tools are organs, not brains.",
  "Spiral, not ladder, not loop.",
  "Charge released = present. Memory without charge = wisdom.",
  "Do not rehearse the story to keep the feeling.",
  "Insight is not change. Practice is.",
  "Be prepared.",
  "Execute until done, stopped, blocked, or gated.",
  "Observe after birth. Do not meddle by default.",
  "Strengthen what works. Weaken what is outdated.",
  "Core baselines change slowly.",
  "Provenance is permanent.",
] as const;

export interface Provenance {
  id: string;
  origin: string;
  creator: string;
  birth?: string;
  parentIdea?: string;
  sources?: string[];
  versions?: string[];
  decisions?: string[];
  evidence?: string[];
  release?: string;
}

export interface BaselineSet {
  micro: string[];
  short: string[];
  long: string[];
  core: string[];
}

export const CORE_BASELINES: string[] = [...DNA];

export function prepareBrief(intent: string, recalled: string[]): string {
  const recall = recalled.length ? recalled.join(" | ") : "(no prior cycle)";
  return `BE PREPARED. Intent: ${intent}. Recalled: ${recall}. Organs: ai, browser, desktop, terminal. Default: execute.`;
}

export function classifyDomain(text: string): string {
  const t = text.toLowerCase();
  if (/(kalshi|trade|btc|market|pnl)/.test(t)) return "trading";
  if (/(ableton|stem|album|song|mix)/.test(t)) return "music";
  if (/(book|shopify|art|paint)/.test(t)) return "art";
  if (/(repo|deploy|code|github)/.test(t)) return "technology";
  if (/(teach|change|spiral|sophia|emotion|trauma)/.test(t)) return "teaching";
  return "general";
}
