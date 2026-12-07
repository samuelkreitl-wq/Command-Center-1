import type { AlfonzoCard, CreatorProfile, Goal, Preferences } from "./types.js";

/** Sample deck from AlfonzoCore. Metrics are not live balances and actions are not wired. */

export const CREATOR: CreatorProfile = {
  name: "Samuel Kreitl",
  archetype: "Creator, Producer, Quantitative Trader, Artist",
  coreValues: ["Autonomy", "Craftsmanship", "Speed", "Precision"],
  decisionAuthority: "Creator has absolute final veto and approval power.",
};

export const PREFERENCES: Preferences = {
  communicationStyle: "Direct, concise, no fluff, peer-to-peer technical dialogue",
  uiTheme: "Dark terminal, high contrast, minimalist, zero unnecessary notifications",
  executionSpeed: "Aggressive automation with explicit approval gates for high-risk actions",
};

export const GOALS: Goal[] = [
  {
    id: "goal-01",
    title: "Build Production-Ready Money OS",
    targetDate: "2026-09-01",
    status: "In Progress",
    progress: 38,
  },
  {
    id: "goal-02",
    title: "Ship Album Vol.03 — Stem-Ready Masters",
    targetDate: "2026-10-15",
    status: "In Progress",
    progress: 62,
  },
  {
    id: "goal-03",
    title: "Automate Prediction Market Backtests",
    targetDate: "2026-08-20",
    status: "Queued",
    progress: 12,
  },
  {
    id: "goal-04",
    title: "Put the spiral in reach — teach measurable change",
    targetDate: "2026-12-01",
    status: "In Progress",
    progress: 20,
  },
];

export const INITIAL_CARDS: AlfonzoCard[] = [
  {
    id: "card-music",
    name: "Music Production Card",
    purpose: "Manages DAWs, sample libraries, and stem exports. Evolution through craft repetition. Status only.",
    toolsConnected: ["Ableton Live", "Logic Pro", "Splice", "Loopcloud"],
    availableActions: ["export.stems", "sync.samples", "bounce.master", "tag.sessions"],
    permissions: ["read"],
    status: "Idle",
    history: [],
    metrics: [
      { label: "Sessions", value: "24" },
      { label: "Stems Ready", value: "112" },
    ],
    accent: "accent",
    spiralMovement: "evolution",
    sample: true,
  },
  {
    id: "card-finance",
    name: "Finance Card",
    purpose: "Prediction markets and capital risk. Status only. Does not connect to a venue or place an order.",
    toolsConnected: ["Kalshi", "Polymarket", "IBKR", "Custom Signals"],
    availableActions: ["scan.markets", "size.position", "run.backtest", "hedge.exposure"],
    permissions: ["read"],
    status: "Active",
    history: [],
    metrics: [
      { label: "Open Positions (sample)", value: "7" },
      { label: "Daily PnL (sample)", value: "+2.4%" },
    ],
    accent: "primary",
    spiralMovement: "disruption",
    sample: true,
  },
  {
    id: "card-coding",
    name: "Coding Card",
    purpose: "Repos, review, structure. Status only. Does not deploy.",
    toolsConnected: ["GitHub", "Vercel", "Docker", "Playwright"],
    availableActions: ["scaffold.repo", "deploy.branch", "run.tests", "review.diff"],
    permissions: ["read"],
    status: "Idle",
    history: [],
    metrics: [
      { label: "Active Repos", value: "5" },
      { label: "CI Passing", value: "100%" },
    ],
    accent: "signal",
    spiralMovement: "evolution",
    sample: true,
  },
  {
    id: "card-project",
    name: "Project Manager Card",
    purpose: "Milestones and blockers. Status only.",
    toolsConnected: ["Local State", "Groundskeeper", "Mentor Mirror"],
    availableActions: ["open.milestone", "flag.blocker", "close.phase", "reprioritize"],
    permissions: ["read"],
    status: "Active",
    history: [],
    metrics: [
      { label: "Milestones", value: "12" },
      { label: "Blockers", value: "1" },
    ],
    accent: "warn",
    spiralMovement: "ground",
    sample: true,
  },
  {
    id: "card-sophia",
    name: "Sophia Intelligence",
    purpose: "Observes and names a pattern. Does not give advice. Pointer to the existing reviews.",
    toolsConnected: ["Notion Transformation Engine", "Daily Review automation", "Kalshi Change Review"],
    availableActions: ["ingest.raw", "connect.history", "score.pattern", "name.movement", "one.action"],
    permissions: ["read"],
    status: "Active",
    history: [],
    metrics: [
      { label: "Active rows", value: "2" },
      { label: "Loop", value: "Learn→Act→Learn" },
    ],
    accent: "signal",
    spiralMovement: "emergence",
    sample: true,
  },
];

export const BOOT_LOG = [
  { source: "kernel", message: "Alfonzo kernel mounted inside Command Center." },
  { source: "sophia", message: "Intelligence is a pointer. Observing. Not advising." },
  { source: "construct", message: "Spiral loaded: Ground → Disruption → Evolution → Integration → Emergence → New Ground." },
  { source: "cards", message: "Deck registered: 5 status cards. Metrics are samples." },
  { source: "connectors", message: "No live connector is opened from this kernel." },
];
