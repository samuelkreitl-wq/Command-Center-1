/**
 * Change is not a ladder. It is a spiral.
 * Ported from AlfonzoCore src/lib/construct.ts.
 *
 *   GROUND → DISRUPTION → EVOLUTION → INTEGRATION → EMERGENCE → NEW GROUND ↻
 */

export type SpiralMovement =
  | "ground"
  | "disruption"
  | "evolution"
  | "integration"
  | "emergence"
  | "new_ground";

/** @deprecated Use SpiralMovement. Kept so older UI does not break. */
export type ConstructRung = SpiralMovement | "practicality" | "perfection" | "revolution" | "beauty" | "ascension";

export type ChangeStage =
  | "disruption"
  | "meaning"
  | "repetition"
  | "evidence"
  | "transcendence"
  | "integration";

export interface ConstructNode {
  movement: SpiralMovement;
  label: string;
  role: string;
  changeStage: ChangeStage;
  pieces: string[];
}

export const CONSTRUCT: ConstructNode[] = [
  {
    movement: "ground",
    label: "Ground",
    role: "Reality as it is — files, markets, symptoms, raw logs. The body of the system.",
    changeStage: "disruption",
    pieces: [
      "Groundskeeper (AlfonzoCore)",
      "Notion Transformation Engine database",
      "Webull / portfolio snapshots",
      "Task managers",
      "Daily Stock Tracker",
    ],
  },
  {
    movement: "disruption",
    label: "Disruption",
    role: "The old loop loses footing. Curiosity can interrupt it — crisis is not required.",
    changeStage: "disruption",
    pieces: [
      "Money OS live Kalshi terminal",
      "BTC 15M Bot hard-stop rule",
      "Teaching / life-change work",
      "Project Manager Card — flag blocker",
    ],
  },
  {
    movement: "evolution",
    label: "Evolution",
    role: "Learn → Connect → Repeat. New connections practiced until the system predicts them.",
    changeStage: "repetition",
    pieces: [
      "Sophia — Daily Transformation Review",
      "Sophia — Kalshi Bot Change Review",
      "Language Practice",
      "Music Production Card",
      "Mentor Mirror",
      "Alfonzo command router",
      "GitHub + Vercel coding card",
    ],
  },
  {
    movement: "integration",
    label: "Integration",
    role: "The new state becomes the default prediction. Meaning attached so the disruption does not fade.",
    changeStage: "integration",
    pieces: [
      "Meaning Attached + New Default fields",
      "Children's books / Shopify / Artlist",
      "Album Vol.03 stem-ready masters",
      "Creator values: Autonomy, Craftsmanship, Speed, Precision",
    ],
  },
  {
    movement: "emergence",
    label: "Emergence",
    role: "Qualitative shift. You cannot schedule it. You set conditions; the system takes over.",
    changeStage: "transcendence",
    pieces: [
      "Sophia Transformation Engine",
      "Transcendence Moment field",
      "Mentor Mirror qualitative shift",
    ],
  },
  {
    movement: "new_ground",
    label: "New Ground",
    role: "Same world, different model. The spiral continues from a new position.",
    changeStage: "evidence",
    pieces: [
      "Kalshi win rate / expectancy / drawdown",
      "Finance predictors + backtests",
      "CI on Coding Card",
      "HRV / symptom logs",
      "SystemHealth sweep",
    ],
  },
];

const MOVEMENT_KEYWORDS: Record<SpiralMovement, string[]> = {
  ground: ["clean", "sweep", "cache", "orphan", "storage", "prune", "log", "health", "reality"],
  disruption: ["interrupt", "stop", "disrupt", "kill loop", "hard stop", "revolt", "break", "crisis"],
  evolution: ["repeat", "practice", "daily", "session", "habit", "evolve", "learn", "connect", "route", "remember", "repo", "deploy"],
  integration: ["integrate", "meaning", "book", "album", "art", "shopify", "story", "default", "why"],
  emergence: ["transcend", "ascend", "reorganize", "moment", "emerge", "sophia"],
  new_ground: ["measure", "evidence", "hrv", "win rate", "expectancy", "backtest", "ci", "proof", "again"],
};

export function classifyMovement(text: string): SpiralMovement {
  const t = text.toLowerCase();
  const order: SpiralMovement[] = [
    "emergence",
    "disruption",
    "integration",
    "new_ground",
    "evolution",
    "ground",
  ];
  for (const movement of order) {
    if (MOVEMENT_KEYWORDS[movement].some((keyword) => t.includes(keyword))) return movement;
  }
  return "evolution";
}

/** @deprecated Use classifyMovement */
export function classifyRung(text: string): ConstructRung {
  return classifyMovement(text);
}

export function nodeFor(movement: SpiralMovement): ConstructNode {
  return CONSTRUCT.find((node) => node.movement === movement) ?? CONSTRUCT[2];
}

export function constructBrief(movement: SpiralMovement): string {
  const node = nodeFor(movement);
  return `${node.label} — ${node.role} Stage: ${node.changeStage}.`;
}
