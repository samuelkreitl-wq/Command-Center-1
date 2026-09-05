import { Router, type IRouter } from "express";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  ConnectIntegrationParams,
  CreateProjectBody,
  GetProjectParams,
  ListActivityQueryParams,
  ListResourcesQueryParams,
} from "@workspace/api-zod";
import { projectsTable } from "@workspace/db/schema";
import { randomUUID } from "node:crypto";

const router: IRouter = Router();

const seedProjects = [
  {
    id: "command-center",
    name: "Command Center",
    kind: "Operating environment",
    status: "active",
    summary: "The single source of truth for projects, capabilities, and execution.",
    source: "Replit project",
    capabilities: ["orchestration", "activity ledger", "resource mapping"],
  },
  {
    id: "brilliant-super-link",
    name: "BrilliantSuperLink",
    kind: "Systems platform",
    status: "mapped",
    summary: "A connected systems foundation with reusable service and workspace patterns.",
    source: "Replit project",
    capabilities: ["system linking", "service composition", "workspace"],
  },
  {
    id: "alfonzo-core-1",
    name: "AlfonzoCore (1)",
    kind: "Architecture",
    status: "mapped",
    summary: "A second Alfonzo architecture implementation to audit for stronger orchestration patterns.",
    source: "Replit project",
    capabilities: ["architecture", "orchestration", "planning"],
  },
  {
    id: "alfonzo-core",
    name: "AlfonzoCore",
    kind: "Architecture",
    status: "mapped",
    summary: "Architecture and orchestration source of reusable planning primitives.",
    source: "GitHub + Replit",
    capabilities: ["architecture", "dependencies", "execution plans"],
  },
  {
    id: "bitcoin-predictor",
    name: "Bitcoin Predictor",
    kind: "Intelligence",
    status: "mapped",
    summary: "Prediction and signal-generation capability ready to become a Sofia data source.",
    source: "Replit project",
    capabilities: ["market signals", "forecasting", "analytics"],
  },
  {
    id: "market-navigator",
    name: "Market Navigator",
    kind: "Research",
    status: "mapped",
    summary: "A market intelligence surface with terminal-style workflows and research context.",
    source: "Replit project",
    capabilities: ["research", "market context", "terminal"],
  },
  {
    id: "asset-manager",
    name: "Asset Manager",
    kind: "Finance",
    status: "mapped",
    summary: "Money OS patterns that can become shared financial resource infrastructure.",
    source: "Replit project",
    capabilities: ["assets", "finance", "portfolio context"],
  },
  {
    id: "kalshi-capitalizer",
    name: "Kalshi Capitalizer",
    kind: "Automation",
    status: "mapped",
    summary: "A bankroll automation source that exposes opportunities for policy-driven execution.",
    source: "Replit project",
    capabilities: ["automation", "risk rules", "execution"],
  },
  {
    id: "unified-finance-hub",
    name: "Unified Finance Hub",
    kind: "Finance",
    status: "mapped",
    summary: "A financial and betting dashboard with reusable aggregation and decision surfaces.",
    source: "Replit project",
    capabilities: ["financial dashboard", "aggregation", "decision support"],
  },
].map((project) => ({ ...project, updatedAt: new Date() }));

const modules = [
  { id: "command-center", name: "Command Center", description: "Executive overview and system pulse.", status: "ready", accent: "violet" },
  { id: "projects", name: "Projects", description: "Consolidated registry and source mapping.", status: "ready", accent: "blue" },
  { id: "files", name: "Files", description: "A unified index for documents and assets.", status: "preview", accent: "amber" },
  { id: "api-hub", name: "API Hub", description: "Contracts, endpoints, and service connections.", status: "preview", accent: "cyan" },
  { id: "browser", name: "Browser", description: "Research and authorized web context.", status: "planned", accent: "slate" },
  { id: "desktop-workspace", name: "Desktop Workspace", description: "A focused place for active work.", status: "planned", accent: "green" },
  { id: "terminal", name: "Terminal", description: "Execution surface for operational commands.", status: "preview", accent: "rose" },
  { id: "ai-hub", name: "AI Hub", description: "Provider-agnostic intelligence layer.", status: "preview", accent: "purple" },
  { id: "ai-fetcher", name: "AI Fetcher", description: "Authorized context retrieval without system-of-record drift.", status: "planned", accent: "indigo" },
  { id: "github", name: "GitHub", description: "Repository discovery, mapping, and sync.", status: "preview", accent: "orange" },
  { id: "communications", name: "Email / Calendar", description: "Provider-independent communication resources.", status: "planned", accent: "teal" },
  { id: "research", name: "Research", description: "Cross-project context and opportunity discovery.", status: "ready", accent: "yellow" },
  { id: "ledger", name: "Decision / Activity Ledger", description: "Continuity across intent, action, and outcome.", status: "ready", accent: "pink" },
  { id: "integrations", name: "Integrations", description: "Pluggable external systems and providers.", status: "ready", accent: "emerald" },
  { id: "administration", name: "System Administration", description: "Policies, health, and operating preferences.", status: "preview", accent: "gray" },
];

const capabilities = [
  { id: "orchestration", name: "Recursive orchestration", layer: "Alfonzo", description: "Turn direction into connected projects, dependencies, workflows, and execution plans.", projectCount: 3, status: "promoted" },
  { id: "market-intelligence", name: "Market intelligence", layer: "Fonzie", description: "Connect signals, research, and ideas across finance and market systems.", projectCount: 4, status: "emerging" },
  { id: "resource-mapping", name: "Resource mapping", layer: "Sofia", description: "Keep projects, repositories, files, APIs, and communications discoverable in one place.", projectCount: 9, status: "promoted" },
  { id: "decision-continuity", name: "Decision continuity", layer: "Sofia", description: "Carry intent, decisions, actions, and outcomes forward through an activity ledger.", projectCount: 2, status: "promoted" },
  { id: "provider-agnostic-ai", name: "Provider-agnostic AI", layer: "Platform", description: "Swap intelligence providers without changing the Command Center core.", projectCount: 1, status: "mapped" },
  { id: "execution-automation", name: "Policy-driven execution", layer: "Alfonzo", description: "Promote repeated patterns into safe, reusable automations.", projectCount: 2, status: "emerging" },
];

const integrations = [
  { id: "github", name: "GitHub", category: "Code repository", status: "needs-auth", detail: "Repository discovery and synchronization are ready for authorization.", providerAgnostic: true },
  { id: "openai", name: "OpenAI / ChatGPT", category: "AI provider", status: "available", detail: "Pluggable reasoning provider; core continues without it.", providerAgnostic: true },
  { id: "anthropic", name: "Claude", category: "AI provider", status: "available", detail: "Pluggable reasoning provider; core continues without it.", providerAgnostic: true },
  { id: "gemini", name: "Gemini", category: "AI provider", status: "available", detail: "Pluggable reasoning provider; core continues without it.", providerAgnostic: true },
  { id: "grok", name: "Grok", category: "AI provider", status: "planned", detail: "Provider slot reserved for future connection.", providerAgnostic: true },
  { id: "email-calendar", name: "Email / Calendar", category: "Communications", status: "planned", detail: "Provider-independent communications resource layer.", providerAgnostic: true },
];

const resources = [
  { id: "github-repository", name: "AlfonzoCore repository", kind: "repository", provider: "GitHub", status: "discovered", detail: "Private TypeScript repository mapped during consolidation audit." },
  { id: "replit-projects", name: "Replit project registry", kind: "project collection", provider: "Replit", status: "connected", detail: "Nine project sources are registered in the Command Center." },
  { id: "api-contracts", name: "Command Center API contracts", kind: "api", provider: "API Hub", status: "connected", detail: "OpenAPI-first contract for core registry and operating surfaces." },
  { id: "decision-ledger", name: "Decision ledger", kind: "activity", provider: "Sofia", status: "connected", detail: "Continuity layer for intent, actions, observations, and outcomes." },
  { id: "future-files", name: "Files index", kind: "files", provider: "Files", status: "planned", detail: "Ready for authorized file providers and object storage." },
];

const activity = [
  { id: "a1", actor: "S3", action: "Set direction", detail: "Command Center is now the single source of truth and final destination.", timestamp: new Date("2026-09-04T22:32:00Z"), tone: "insight" },
  { id: "a2", actor: "Alfonzo", action: "Mapped sources", detail: "Registered nine existing project systems without destructive deletion.", timestamp: new Date("2026-09-04T22:25:00Z"), tone: "success" },
  { id: "a3", actor: "Sofia", action: "Promoted capability", detail: "Resource mapping is now a first-class platform capability.", timestamp: new Date("2026-09-04T22:18:00Z"), tone: "system" },
  { id: "a4", actor: "Fonzie", action: "Found emergence", detail: "Market signals, finance context, and policy automation can share one intelligence layer.", timestamp: new Date("2026-09-04T22:10:00Z"), tone: "attention" },
  { id: "a5", actor: "Sofia", action: "Prepared integration", detail: "GitHub is ready to connect as a first-class repository resource.", timestamp: new Date("2026-09-04T22:02:00Z"), tone: "system" },
];

async function ensureSeeded() {
  const existing = await db.select({ id: projectsTable.id }).from(projectsTable).limit(1);
  if (existing.length === 0) {
    await db.insert(projectsTable).values(seedProjects);
  }
}

router.get("/command-center/overview", async (_req, res, next) => {
  try {
    await ensureSeeded();
    const projects = await db.select({ status: projectsTable.status }).from(projectsTable);
    res.json({
      projectCount: projects.length,
      capabilityCount: capabilities.length,
      resourceCount: resources.length,
      connectedCount: resources.filter((resource) => resource.status === "connected").length,
      activeSignal: "Nine source systems mapped; three shared capabilities ready to promote.",
      layers: [
        { name: "S3", role: "Source / Creator", health: 96, count: 1 },
        { name: "Fonzie", role: "Creative Intelligence", health: 82, count: 2 },
        { name: "Alfonzo", role: "Architecture / Orchestration", health: 91, count: 3 },
        { name: "Sofia", role: "Operating / Execution", health: 88, count: 5 },
      ],
    });
  } catch (error) {
    next(error);
  }
});

router.get("/command-center/modules", (_req, res) => res.json(modules));

router.get("/projects", async (_req, res, next) => {
  try {
    await ensureSeeded();
    const rows = await db.select().from(projectsTable).orderBy(asc(projectsTable.name));
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/projects", async (req, res, next) => {
  try {
    const input = CreateProjectBody.parse(req.body);
    const project = {
      id: `project-${randomUUID().slice(0, 8)}`,
      ...input,
      status: "active",
      capabilities: ["new source"],
      updatedAt: new Date(),
    };
    await db.insert(projectsTable).values(project);
    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
});

router.get("/projects/:projectId", async (req, res, next) => {
  try {
    const { projectId } = GetProjectParams.parse(req.params);
    const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json(project);
  } catch (error) {
    next(error);
  }
});

router.get("/capabilities", (_req, res) => res.json(capabilities));

router.get("/resources", (req, res, next) => {
  try {
    const { kind } = ListResourcesQueryParams.parse(req.query);
    res.json(kind ? resources.filter((resource) => resource.kind === kind) : resources);
  } catch (error) {
    next(error);
  }
});

router.get("/activity", (req, res, next) => {
  try {
    const { limit } = ListActivityQueryParams.parse(req.query);
    res.json(activity.slice(0, limit));
  } catch (error) {
    next(error);
  }
});

router.get("/integrations", (_req, res) => res.json(integrations));

router.post("/integrations/:integrationId/connect", (req, res, next) => {
  try {
    const { integrationId } = ConnectIntegrationParams.parse(req.params);
    const integration = integrations.find((item) => item.id === integrationId);
    if (!integration) {
      res.status(404).json({ error: "Integration not found" });
      return;
    }
    integration.status = "connected";
    integration.detail = "Connection slot enabled; provider authorization can now be completed.";
    res.json(integration);
  } catch (error) {
    next(error);
  }
});

export default router;