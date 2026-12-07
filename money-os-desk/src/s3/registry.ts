export type S3ModuleStatus = "available" | "offline" | "planned" | "not-connected" | "checking";

export type S3RegistryModule = {
  id: string;
  name: string;
  purpose: string;
  status: S3ModuleStatus;
  planned: boolean;
  connectionDescription: string;
  lastVerifiedHealthAt: string | null;
  capabilities: string[];
  purposeVerified: boolean;
  route: "money-desk" | "sports-analyzer" | "kalshi" | null;
};

export const MONEY_DESK_ID = "money-desk";

const CATALOG: S3RegistryModule[] = [
  {
    id: MONEY_DESK_ID,
    name: "Bitcoin Money Bot",
    purpose: "Existing Money Desk BTC functionality: market research, manual BTC signal review, journal and paper practice. This is not a newly connected external bot.",
    status: "checking",
    planned: false,
    connectionDescription: "Checking the existing Money Desk endpoint.",
    lastVerifiedHealthAt: null,
    capabilities: [
      "Hourly research scans and pick review",
      "Manual BTC 15-minute signal review and call journal",
      "Browser-local paper trade practice",
      "Sports arbitrage candidate research",
      "Existing explicitly confirmed order workflow",
    ],
    purposeVerified: true,
    route: "money-desk",
  },
  {
    id: "sports-betting-analyzer",
    name: "Sports Betting Analyzer",
    purpose: "Existing odds comparison and arbitrage research; it requires a configured odds feed and does not guarantee a profitable outcome.",
    status: "available",
    planned: false,
    connectionDescription: "The existing Sports arb module is available; its odds provider is checked separately.",
    lastVerifiedHealthAt: null,
    capabilities: ["Existing Sports arb comparison interface", "Candidate review with stale-data and fee checks"],
    purposeVerified: true,
    route: "sports-analyzer",
  },
  {
    id: "kalshi",
    name: "Kalshi",
    purpose: "Existing Kalshi market research and explicitly confirmed order workflow; Command Center itself cannot place orders.",
    status: "available",
    planned: false,
    connectionDescription: "Kalshi market and order screens exist in Money Desk; account credentials and provider health are checked separately.",
    lastVerifiedHealthAt: null,
    capabilities: ["Existing Kalshi market research", "Existing gated order workflow with explicit confirmation"],
    purposeVerified: true,
    route: "kalshi",
  },
  {
    id: "polymarket",
    name: "Polymarket",
    purpose: "No Polymarket connector. Polymarket rows that appear in a Money Bot scan file are shown read-only; nothing is sent.",
    status: "not-connected",
    planned: false,
    connectionDescription: "No app-side Polymarket connector is configured. Scan-only rows stay manual review only.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: true,
    route: null,
  },
  ...[
    { id: "bitcoin-predictor", name: "Bitcoin Predictor" },
    { id: "kalshi-btc-15m-bot", name: "Kalshi BTC 15M bot" },
    { id: "kalshi-capitalizer", name: "Kalshi Capitalizer" },
  ].map(({ id, name }) => ({
    id,
    name,
    purpose: "Purpose not yet verified.",
    status: "not-connected" as const,
    planned: false,
    connectionDescription: "No verified app connection is provided.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: false,
    route: null,
  })),
  {
    id: "creation",
    name: "Creation",
    purpose: "Creation Bot with Electronic Alchemy: nonclinical reflection, a meaning-first poem, your own lyric bank and arrangement, optional visual direction, completion tracking and optional money planning from your own numbers.",
    status: "available",
    planned: false,
    connectionDescription: "Runs inside this app and saves to the existing Money Desk file store. No AI model is called and no lines are generated.",
    lastVerifiedHealthAt: null,
    capabilities: [
      "Fixed reflection prompts with a nonclinical notice and 988 crisis pointer",
      "Meaning-first poem (meaning required before lines)",
      "Lyric bank of your own lines; arrangement shows sections that need lines",
      "Optional visual-art direction notes",
      "Milestones, project history and ACE-checked completion",
      "Optional monetization arithmetic on numbers you enter (not a forecast)",
    ],
    purposeVerified: true,
    route: null,
  },
  ...[
    { name: "Poker Assistant", purpose: "Planned poker study and hand review; no connected functionality is available yet." },
    { name: "Palette", purpose: "Planned visual reference and style exploration; no connected functionality is available yet." },
    { name: "Vessel", purpose: "Planned body, movement and recovery tracking; no connected functionality is available yet." },
    { name: "Research", purpose: "Planned research organization; no connected functionality is available yet." },
    { name: "Code Bot", purpose: "Planned coding assistance and project review; no AI or code execution is connected." },
  ].map(({ name, purpose }) => ({
    id: name.toLowerCase().replace(/\s+/g, "-"),
    name,
    purpose,
    status: "planned" as const,
    planned: true,
    connectionDescription: "This module is planned and is not connected.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: true,
    route: null,
  })),
];

export function createS3Registry(
  additionalModules: readonly S3RegistryModule[] = [],
): S3RegistryModule[] {
  const additions = additionalModules
    .filter((module) => !CATALOG.some((known) => known.id === module.id))
    .filter((module, index, all) => all.findIndex((candidate) => candidate.id === module.id) === index)
    .map((module) => ({
      ...module,
      status: module.planned ? "planned" as const : "not-connected" as const,
      connectionDescription: module.planned ? "This module is planned and is not connected." : "No verified app connection is provided.",
      lastVerifiedHealthAt: null,
      capabilities: [],
      purpose: module.purposeVerified ? module.purpose : "Purpose not yet verified.",
      purposeVerified: Boolean(module.purposeVerified),
      route: null,
    }));
  return [...CATALOG.map((module) => ({ ...module, capabilities: module.capabilities.slice() })), ...additions];
}

export function formatS3Timestamp(value: string | null): string {
  if (!value) return "Not checked in this session";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Timestamp unavailable";
  return date.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
