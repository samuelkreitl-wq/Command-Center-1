import { classifyMovement, constructBrief, nodeFor } from "./construct.js";
import { nowIso, nowStamp, shortId } from "./time.js";
import type { ExecutionPlan, LogEntry, MentorInsight, SystemHealth } from "./types.js";

const BUILD_KEYWORDS = ["build", "ship", "deploy", "launch", "scaffold", "create"];
const FINANCE_KEYWORDS = ["market", "trade", "position", "hedge", "backtest", "pnl", "kalshi", "polymarket"];
const MUSIC_KEYWORDS = ["stem", "master", "mix", "daw", "ableton", "logic", "sample", "bounce"];
const CODING_KEYWORDS = ["repo", "deploy", "test", "ci", "commit", "diff", "review", "branch"];
const GROUND_KEYWORDS = ["clean", "sweep", "cache", "orphan", "storage", "prune"];
const SOPHIA_KEYWORDS = ["sophia", "spiral", "evolve", "learn", "integrate", "transcend", "person", "pattern"];

function has(text: string, list: string[]) {
  const lowered = text.toLowerCase();
  return list.some((keyword) => lowered.includes(keyword));
}

function stamp(plan: Omit<ExecutionPlan, "spiralMovement" | "changeStage" | "constructBrief">, command: string): ExecutionPlan {
  const movement = classifyMovement(command);
  const node = nodeFor(movement);
  return {
    ...plan,
    spiralMovement: movement,
    changeStage: node.changeStage,
    constructBrief: constructBrief(movement),
  };
}

/** Classifies a request. It does not trade, deploy, or export audio. */
export function evaluateCommand(commandRaw: string): ExecutionPlan {
  const command = commandRaw.trim();
  const id = shortId("plan");
  const createdAt = nowIso();

  if (!command) {
    return stamp(
      {
        id,
        objective: "(empty)",
        status: "Rejected",
        action: "No instruction detected. Provide directive.",
        createdAt,
      },
      "",
    );
  }

  if (has(command, SOPHIA_KEYWORDS) && !has(command, FINANCE_KEYWORDS)) {
    return stamp(
      {
        id,
        objective: command,
        status: "Routed",
        routedTo: "Sophia Intelligence",
        action: "Observing pattern. Connecting to prior cycles. One next practice will be named.",
        createdAt,
        phases: [
          { phase: 1, name: "Ingest raw", status: "Running" },
          { phase: 2, name: "Connect to prior cycle", status: "Queued" },
          { phase: 3, name: "Name movement + one action", status: "Queued" },
        ],
      },
      command,
    );
  }

  if (has(command, BUILD_KEYWORDS)) {
    return stamp(
      {
        id,
        objective: command,
        status: "Architecting",
        estimatedTimeline: "14 Days",
        createdAt,
        routedTo: "Alfonzo Architecture",
        action: "Building the structure that makes the next practice easier. This label does not deploy.",
        phases: [
          { phase: 1, name: "Architecture & Schema", status: "Running", eta: "48h" },
          { phase: 2, name: "Backend Integration & API Layer", status: "Queued", eta: "96h" },
          { phase: 3, name: "Frontend Terminal & UI", status: "Queued", eta: "72h" },
          { phase: 4, name: "Deployment & Live Stress Test", status: "Queued", eta: "48h" },
        ],
      },
      command,
    );
  }

  if (has(command, FINANCE_KEYWORDS)) {
    return stamp(
      {
        id,
        objective: command,
        status: "Routed",
        routedTo: "Finance Card",
        action: "Scanning open markets. Evidence, not impulse. This label does not place an order.",
        createdAt,
        phases: [
          { phase: 1, name: "Signal Scan", status: "Running" },
          { phase: 2, name: "Position Sizing", status: "Queued" },
          { phase: 3, name: "Risk Model Check", status: "Queued" },
        ],
      },
      command,
    );
  }

  if (has(command, MUSIC_KEYWORDS)) {
    return stamp(
      {
        id,
        objective: command,
        status: "Routed",
        routedTo: "Music Production Card",
        action: "Preparing DAW bridge. Repetition of craft until the new default holds.",
        createdAt,
        phases: [
          { phase: 1, name: "Session Discovery", status: "Running" },
          { phase: 2, name: "Stem Export", status: "Queued" },
          { phase: 3, name: "Master Bounce", status: "Queued" },
        ],
      },
      command,
    );
  }

  if (has(command, CODING_KEYWORDS)) {
    return stamp(
      {
        id,
        objective: command,
        status: "Routed",
        routedTo: "Coding Card",
        action: "Repo scaffolder engaged. Structure first — Alfonzo builds. Nothing is deployed from this label.",
        createdAt,
        phases: [
          { phase: 1, name: "Scaffold", status: "Running" },
          { phase: 2, name: "Deploy Preview", status: "Queued" },
          { phase: 3, name: "Smoke Tests", status: "Queued" },
        ],
      },
      command,
    );
  }

  if (has(command, GROUND_KEYWORDS)) {
    return stamp(
      {
        id,
        objective: command,
        status: "Executing",
        routedTo: "Groundskeeper",
        action: "Sample sweep only. No files are deleted.",
        createdAt,
      },
      command,
    );
  }

  return stamp(
    {
      id,
      objective: command,
      status: "Acknowledged",
      action: "Standard query routing. Classified onto the spiral.",
      createdAt,
    },
    command,
  );
}

export function makeLog(level: LogEntry["level"], source: string, message: string): LogEntry {
  return {
    id: shortId("log"),
    timestamp: nowStamp(),
    level,
    source,
    message,
  };
}

export function runGroundskeeper(now = new Date()): SystemHealth {
  const orphaned = Math.floor(Math.random() * 8);
  const storage = 24 + Math.floor(Math.random() * 30);
  return {
    status: storage > 85 ? "Degraded" : "Healthy",
    orphanedFilesRemoved: orphaned,
    storageUsedPercent: `${storage}%`,
    uptime: `${(Math.random() * 40 + 8).toFixed(1)}h`,
    lastSweep: now.toLocaleTimeString(),
    sample: true,
  };
}

const INSIGHTS: Omit<MentorInsight, "id">[] = [
  {
    insightType: "Spiral Pattern",
    message: "Same challenge returning. Position has changed. Name what is different this cycle before you act.",
    confidence: 0.9,
  },
  {
    insightType: "Efficiency Pattern",
    message: "High execution density detected during late-night coding windows. Isolate architecture tasks to these hours.",
    confidence: 0.89,
  },
  {
    insightType: "Risk Pattern",
    message: "Position sizing drifts 12% above ceiling on Fridays. Hard-cap is a disruption, not a punishment.",
    confidence: 0.81,
  },
  {
    insightType: "Craft Pattern",
    message: "Stem exports cluster after 2AM. Batch earlier — repetition before fatigue is evolution, not grind.",
    confidence: 0.74,
  },
  {
    insightType: "Focus Pattern",
    message: "Context switches spike between Finance and Music. Dedicated day blocks let the spiral complete a turn.",
    confidence: 0.83,
  },
];

export function generateInsight(): MentorInsight {
  const pick = INSIGHTS[Math.floor(Math.random() * INSIGHTS.length)];
  return { ...pick, id: shortId("insight") };
}

export function initialInsight(): MentorInsight {
  return { ...INSIGHTS[0], id: shortId("insight") };
}
