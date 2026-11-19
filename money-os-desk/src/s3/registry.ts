export type S3ModuleStatus = "available" | "offline" | "not-linked" | "checking";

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
};

export const MONEY_DESK_ID = "money-desk";

const MONEY_DESK_CAPABILITIES = [
  "Hourly research scans and pick review",
  "Manual BTC 15-minute signal review and call journal",
  "Browser-local paper trade practice",
  "Sports arbitrage candidate research",
  "Existing explicitly confirmed order workflow",
];

const UNLINKED_MODULES: S3RegistryModule[] = [
  {
    id: "bitcoin-predictor",
    name: "Bitcoin Predictor",
    purpose: "Purpose not yet verified.",
    status: "not-linked",
    planned: false,
    connectionDescription: "No verified connection is provided.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: false,
  },
  {
    id: "kalshi-btc-15m-bot",
    name: "Kalshi BTC 15M bot",
    purpose: "Purpose not yet verified.",
    status: "not-linked",
    planned: false,
    connectionDescription: "No verified connection is provided.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: false,
  },
  {
    id: "kalshi-capitalizer",
    name: "Kalshi Capitalizer",
    purpose: "Purpose not yet verified.",
    status: "not-linked",
    planned: false,
    connectionDescription: "No verified connection is provided.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: false,
  },
  ...["Palette", "Creation", "Vessel", "Poker", "Sports", "Research"].map((name) => ({
    id: name.toLowerCase(),
    name,
    purpose: "Purpose not yet verified.",
    status: "not-linked" as const,
    planned: true,
    connectionDescription: "No verified connection is provided.",
    lastVerifiedHealthAt: null,
    capabilities: [],
    purposeVerified: false,
  })),
];

export function createS3Registry(
  additionalModules: readonly S3RegistryModule[] = [],
): S3RegistryModule[] {
  const moneyDesk: S3RegistryModule = {
    id: MONEY_DESK_ID,
    name: "Money Desk",
    purpose: "Research, practice, and carefully gated market workflows.",
    status: "checking",
    planned: false,
    connectionDescription: "Backend health has not been checked in this session.",
    lastVerifiedHealthAt: null,
    capabilities: MONEY_DESK_CAPABILITIES.slice(),
    purposeVerified: true,
  };
  const others = [...UNLINKED_MODULES, ...additionalModules]
    .filter((module) => module.id !== MONEY_DESK_ID)
    .filter((module, index, all) => all.findIndex((candidate) => candidate.id === module.id) === index)
    .map((module) => ({
      ...module,
      status: "not-linked" as const,
      connectionDescription: "No verified connection is provided.",
      lastVerifiedHealthAt: null,
      capabilities: [],
      purpose: module.purposeVerified ? module.purpose : "Purpose not yet verified.",
      purposeVerified: Boolean(module.purposeVerified),
    }));
  return [moneyDesk, ...others];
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
