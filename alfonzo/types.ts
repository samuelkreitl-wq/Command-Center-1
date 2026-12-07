import type { ChangeStage, SpiralMovement } from "./construct.js";

export type CardStatus = "Idle" | "Active" | "Executing" | "Cooldown" | "Locked";

export interface CardHistoryEntry {
  timestamp: string;
  action: string;
  result: string;
}

export interface AlfonzoCard {
  id: string;
  name: string;
  purpose: string;
  toolsConnected: string[];
  availableActions: string[];
  permissions: ("read" | "write" | "execute")[];
  status: CardStatus;
  history: CardHistoryEntry[];
  metrics: {
    label: string;
    value: string;
  }[];
  accent: "primary" | "accent" | "signal" | "warn";
  spiralMovement?: SpiralMovement;
  /** Card metrics in this module are samples, not live balances. */
  sample: true;
}

export interface Goal {
  id: string;
  title: string;
  targetDate: string;
  status: "Queued" | "In Progress" | "Blocked" | "Complete";
  progress: number;
}

export interface CreatorProfile {
  name: string;
  archetype: string;
  coreValues: string[];
  decisionAuthority: string;
}

export interface Preferences {
  communicationStyle: string;
  uiTheme: string;
  executionSpeed: string;
}

export interface ExecutionPhase {
  phase: number;
  name: string;
  status: "Queued" | "Running" | "Complete" | "Blocked";
  eta?: string;
}

export interface ExecutionPlan {
  id: string;
  objective: string;
  status: string;
  estimatedTimeline?: string;
  phases?: ExecutionPhase[];
  action?: string;
  routedTo?: string;
  createdAt: string;
  spiralMovement?: SpiralMovement;
  changeStage?: ChangeStage;
  constructBrief?: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: "info" | "exec" | "warn" | "signal";
  source: string;
  message: string;
}

export interface MentorInsight {
  id: string;
  insightType: string;
  message: string;
  confidence: number;
}

export interface SystemHealth {
  status: "Healthy" | "Degraded" | "Critical";
  orphanedFilesRemoved: number;
  storageUsedPercent: string;
  uptime: string;
  lastSweep: string;
  /** The sweep returns a sample. It does not delete files. */
  sample: true;
}
