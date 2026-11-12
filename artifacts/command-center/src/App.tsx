import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Archive,
  ArrowUpRight,
  Bot,
  Box,
  Boxes,
  BrainCircuit,
  CalendarDays,
  CandlestickChart,
  Check,
  ChevronRight,
  CircleDot,
  ClipboardList,
  CloudOff,
  Command,
  Database,
  Eye,
  FileCode2,
  FolderKanban,
  FolderOpen,
  Github,
  Globe2,
  HardDrive,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  Mail,
  Menu,
  Music2,
  Network,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server,
  Settings2,
  Sparkles,
  TerminalSquare,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import TradingTerminal from "./TradingTerminal";
import FinishTheSongWorkspace from "./FinishTheSongWorkspace";
import WitnessStudio from "./WitnessStudio";

type View =
  | "trading"
  | "systems"
  | "overview"
  | "projects"
  | "capabilities"
  | "resources"
  | "activity"
  | "integrations"
  | "modules"
  | "settings"
  | "music"
  | "witness";

type Project = {
  id: string;
  name: string;
  kind: string;
  status: "active" | "mapped" | "planned";
  summary: string;
  source: string;
  capabilities: string[];
  updatedAt: string;
};

type ActivityEntry = {
  id: string;
  actor: "S3" | "Fonzie" | "Alfonzo" | "Sofia";
  action: string;
  detail: string;
  timestamp: string;
  tone: "insight" | "success" | "system" | "attention";
};

type PlatformFieldType = "text" | "long-text" | "number" | "boolean" | "date" | "select" | "relation";

type PlatformField = {
  id: string;
  entityId: string;
  name: string;
  type: PlatformFieldType;
  required: boolean;
  defaultValue?: string;
  position: number;
  config?: { options?: string[] };
};

type PlatformRecord = {
  id: string;
  entityId: string;
  createdAt: string;
  updatedAt: string;
  values: Record<string, unknown>;
};

type PlatformEntity = {
  id: string;
  systemId: string;
  name: string;
  description: string;
  singularLabel: string;
  pluralLabel: string;
  createdAt: string;
  updatedAt: string;
  fields: PlatformField[];
  records: PlatformRecord[];
};

type PlatformRelationship = {
  id: string;
  systemId: string;
  fromEntityId: string;
  toEntityId: string;
  name: string;
  cardinality: "one-to-one" | "one-to-many" | "many-to-many";
  createdAt: string;
};

type PlatformSystem = {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  entities: PlatformEntity[];
  relationships: PlatformRelationship[];
};

type PlatformState = { systems: PlatformSystem[] };

const emptyPlatformState: PlatformState = { systems: [] };

const seedProjects: Project[] = [
  {
    id: "witness",
    name: "Witness",
    kind: "Teaching module",
    status: "active",
    summary: "A browser-local teaching studio for learning zero-knowledge proof concepts.",
    source: "Command Center",
    capabilities: ["zero-knowledge proofs", "interactive lessons", "browser-local"],
    updatedAt: "2026-11-11T00:00:00Z",
  },
  {
    id: "command-center",
    name: "Command Center",
    kind: "Operating environment",
    status: "active",
    summary: "The single source of truth for projects, capabilities, and execution.",
    source: "Local workspace",
    capabilities: ["orchestration", "activity ledger", "resource mapping"],
    updatedAt: "2026-09-04T22:32:00Z",
  },
  {
    id: "brilliant-super-link",
    name: "BrilliantSuperLink",
    kind: "Systems platform",
    status: "mapped",
    summary: "A connected systems foundation with reusable service and workspace patterns.",
    source: "Local workspace",
    capabilities: ["system linking", "service composition", "workspace"],
    updatedAt: "2026-09-04T22:25:00Z",
  },
  {
    id: "alfonzo-core-1",
    name: "AlfonzoCore (1)",
    kind: "Architecture",
    status: "mapped",
    summary: "A second Alfonzo architecture implementation to audit for stronger orchestration patterns.",
    source: "Local workspace",
    capabilities: ["architecture", "orchestration", "planning"],
    updatedAt: "2026-09-04T22:18:00Z",
  },
  {
    id: "alfonzo-core",
    name: "AlfonzoCore",
    kind: "Architecture",
    status: "mapped",
    summary: "Architecture and orchestration source of reusable planning primitives.",
    source: "Local workspace",
    capabilities: ["architecture", "dependencies", "execution plans"],
    updatedAt: "2026-09-01T22:05:25Z",
  },
  {
    id: "bitcoin-predictor",
    name: "Bitcoin Predictor",
    kind: "Intelligence",
    status: "mapped",
    summary: "Prediction and signal-generation capability ready to become a Sofia data source.",
    source: "Local workspace",
    capabilities: ["market signals", "forecasting", "analytics"],
    updatedAt: "2026-08-20T01:30:13Z",
  },
  {
    id: "market-navigator",
    name: "Market Navigator",
    kind: "Research",
    status: "mapped",
    summary: "A market intelligence surface with terminal-style workflows and research context.",
    source: "Local workspace",
    capabilities: ["research", "market context", "terminal"],
    updatedAt: "2026-08-20T21:37:28Z",
  },
  {
    id: "asset-manager",
    name: "Asset Manager",
    kind: "Finance",
    status: "mapped",
    summary: "Money OS patterns that can become shared financial resource infrastructure.",
    source: "Local workspace",
    capabilities: ["assets", "finance", "portfolio context"],
    updatedAt: "2026-08-21T13:12:00Z",
  },
  {
    id: "kalshi-capitalizer",
    name: "Kalshi Capitalizer",
    kind: "Automation",
    status: "mapped",
    summary: "A bankroll automation source that exposes opportunities for policy-driven execution.",
    source: "Local workspace",
    capabilities: ["automation", "risk rules", "execution"],
    updatedAt: "2026-08-18T10:15:01Z",
  },
  {
    id: "unified-finance-hub",
    name: "Unified Finance Hub",
    kind: "Finance",
    status: "mapped",
    summary: "A financial and betting dashboard with reusable aggregation and decision surfaces.",
    source: "Local workspace",
    capabilities: ["financial dashboard", "aggregation", "decision support"],
    updatedAt: "2026-08-22T15:22:51Z",
  },
];

const seedActivity: ActivityEntry[] = [
  {
    id: "activity-witness-teaching-module",
    actor: "Sofia",
    action: "Registered teaching module",
    detail: "Witness is a browser-local learning space, not infrastructure.",
    timestamp: "2026-11-11T00:00:00Z",
    tone: "system",
  },
  {
    id: "activity-1",
    actor: "S3",
    action: "Set direction",
    detail: "Command Center is now the single source of truth and final destination.",
    timestamp: "2026-09-04T22:32:00Z",
    tone: "insight",
  },
  {
    id: "activity-2",
    actor: "Alfonzo",
    action: "Mapped sources",
    detail: "Registered nine existing project systems without destructive deletion.",
    timestamp: "2026-09-04T22:25:00Z",
    tone: "success",
  },
  {
    id: "activity-3",
    actor: "Sofia",
    action: "Promoted capability",
    detail: "Resource mapping is now a first-class platform capability.",
    timestamp: "2026-09-04T22:18:00Z",
    tone: "system",
  },
  {
    id: "activity-4",
    actor: "Fonzie",
    action: "Found emergence",
    detail: "Market signals, finance context, and policy automation can share one intelligence layer.",
    timestamp: "2026-09-04T22:10:00Z",
    tone: "attention",
  },
  {
    id: "activity-5",
    actor: "Sofia",
    action: "Local mode enabled",
    detail: "The workspace remains fully available without AI or network access.",
    timestamp: "2026-09-04T22:02:00Z",
    tone: "success",
  },
];

const capabilities = [
  {
    id: "orchestration",
    name: "Recursive orchestration",
    layer: "Alfonzo",
    description: "Turn direction into connected projects, dependencies, workflows, and execution plans.",
    projectCount: 3,
    status: "Promoted",
    color: "purple",
  },
  {
    id: "market-intelligence",
    name: "Market intelligence",
    layer: "Fonzie",
    description: "Connect signals, research, and ideas across finance and market systems.",
    projectCount: 4,
    status: "Emerging",
    color: "orange",
  },
  {
    id: "resource-mapping",
    name: "Resource mapping",
    layer: "Sofia",
    description: "Keep projects, repositories, files, APIs, and communications discoverable in one place.",
    projectCount: 9,
    status: "Promoted",
    color: "cyan",
  },
  {
    id: "decision-continuity",
    name: "Decision continuity",
    layer: "Sofia",
    description: "Carry intent, decisions, actions, and outcomes forward through an activity ledger.",
    projectCount: 2,
    status: "Promoted",
    color: "green",
  },
  {
    id: "provider-agnostic-ai",
    name: "Provider-agnostic AI",
    layer: "Platform",
    description: "Swap intelligence providers without changing the Command Center core.",
    projectCount: 1,
    status: "Mapped",
    color: "blue",
  },
  {
    id: "execution-automation",
    name: "Policy-driven execution",
    layer: "Alfonzo",
    description: "Promote repeated patterns into safe, reusable automations.",
    projectCount: 2,
    status: "Emerging",
    color: "pink",
  },
];

const resources = [
  { id: "projects", name: "Local project registry", kind: "Project collection", provider: "Command Center", status: "Available", detail: "Nine project sources are registered locally." },
  { id: "contracts", name: "Operating contracts", kind: "Configuration", provider: "Local workspace", status: "Available", detail: "Core operating rules stay available when the network is down." },
  { id: "ledger", name: "Decision ledger", kind: "Activity", provider: "Sofia", status: "Available", detail: "Continuity layer for intent, actions, observations, and outcomes." },
  { id: "github", name: "AlfonzoCore repository", kind: "Repository", provider: "Optional GitHub adapter", status: "Disconnected", detail: "Connect later if you want repository sync. The workspace does not depend on it." },
  { id: "files", name: "Files index", kind: "Files", provider: "Local workspace", status: "Available", detail: "Local file capability is reserved for the next expansion." },
  { id: "apis", name: "API Hub", kind: "API", provider: "Optional adapters", status: "Disconnected", detail: "Network adapters remain optional and can be added without changing the core." },
];

const integrations = [
  { id: "local", name: "Local workspace", category: "Core runtime", status: "Active", detail: "The Command Center runs entirely in the browser with local persistence.", icon: HardDrive, color: "green" },
  { id: "github", name: "GitHub", category: "Repository adapter", status: "Optional", detail: "Connect only when repository discovery or sync is needed.", icon: Github, color: "slate" },
  { id: "ai", name: "AI providers", category: "Intelligence adapter", status: "Optional", detail: "AI can be plugged in later. Nothing in the core requires it.", icon: BrainCircuit, color: "purple" },
  { id: "communications", name: "Email / Calendar", category: "Communications adapter", status: "Optional", detail: "Keep communications independent from any single provider.", icon: Mail, color: "orange" },
];

const modules = [
  { id: "command-center", name: "Command Center", description: "Executive overview and system pulse.", state: "Ready", icon: LayoutDashboard, color: "purple" },
  { id: "projects", name: "Projects", description: "Consolidated registry and source mapping.", state: "Ready", icon: FolderKanban, color: "blue" },
  { id: "files", name: "Files", description: "A unified index for documents and assets.", state: "Local-first", icon: FolderOpen, color: "amber" },
  { id: "api-hub", name: "API Hub", description: "Contracts, endpoints, and service connections.", state: "Optional", icon: Network, color: "cyan" },
  { id: "browser", name: "Browser", description: "Research and authorized web context.", state: "Optional", icon: Globe2, color: "slate" },
  { id: "desktop-workspace", name: "Desktop Workspace", description: "A focused place for active work.", state: "Planned", icon: Box, color: "green" },
  { id: "terminal", name: "Terminal", description: "Execution surface for operational commands.", state: "Local-first", icon: TerminalSquare, color: "rose" },
  { id: "ai-hub", name: "AI Hub", description: "Provider-agnostic intelligence layer.", state: "Optional", icon: Bot, color: "purple" },
  { id: "ai-fetcher", name: "AI Fetcher", description: "Authorized context retrieval without system-of-record drift.", state: "Optional", icon: Radio, color: "indigo" },
  { id: "github", name: "GitHub", description: "Repository discovery, mapping, and sync.", state: "Optional", icon: Github, color: "orange" },
  { id: "communications", name: "Email / Calendar", description: "Provider-independent communication resources.", state: "Optional", icon: CalendarDays, color: "teal" },
  { id: "research", name: "Research", description: "Cross-project context and opportunity discovery.", state: "Ready", icon: Sparkles, color: "yellow" },
  { id: "ledger", name: "Decision / Activity Ledger", description: "Continuity across intent, action, and outcome.", state: "Ready", icon: ClipboardList, color: "pink" },
  { id: "integrations", name: "Integrations", description: "Pluggable external systems and providers.", state: "Ready", icon: Link2, color: "emerald" },
  { id: "administration", name: "System Administration", description: "Policies, health, and operating preferences.", state: "Local-first", icon: Settings2, color: "gray" },
];

const layerInfo = [
  { name: "S3", role: "Source / Creator", description: "Direction and intent", health: 96, count: "01", color: "purple" },
  { name: "Fonzie", role: "Creative Intelligence", description: "Exploration and emergence", health: 82, count: "02", color: "orange" },
  { name: "Alfonzo", role: "Architecture / Orchestration", description: "Systems and dependencies", health: 91, count: "03", color: "blue" },
  { name: "Sofia", role: "Operating / Execution", description: "Continuity and action", health: 88, count: "05", color: "cyan" },
];

const navItems: Array<{ id: View; label: string; icon: typeof LayoutDashboard }> = [
  { id: "trading", label: "Perp terminal", icon: CandlestickChart },
  { id: "systems", label: "System builder", icon: Boxes },
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "capabilities", label: "Capabilities", icon: Zap },
  { id: "resources", label: "Resources", icon: Database },
  { id: "activity", label: "Activity ledger", icon: Activity },
  { id: "witness", label: "Witness", icon: Eye },
];

const utilityItems: Array<{ id: View; label: string; icon: typeof LayoutDashboard }> = [
  { id: "integrations", label: "Integrations", icon: Link2 },
  { id: "modules", label: "Native modules", icon: Boxes },
  { id: "settings", label: "Administration", icon: Settings2 },
];

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function App() {
  const [view, setView] = useState<View>("trading");
  const [projects, setProjects] = useState<Project[]>(() => {
    const saved = loadLocal("cc-projects", seedProjects);
    return saved.some((project) => project.id === "witness") ? saved : [seedProjects[0], ...saved];
  });
  const [activity, setActivity] = useState<ActivityEntry[]>(() => {
    const saved = loadLocal("cc-activity", seedActivity);
    return saved.some((entry) => entry.id === "activity-witness-teaching-module") ? saved : [seedActivity[0], ...saved];
  });
  const [platformState, setPlatformState] = useState<PlatformState>(() => loadLocal("cc-platform-state", emptyPlatformState));
  const [activeSystemId, setActiveSystemId] = useState<string>(() => loadLocal("cc-active-system", ""));
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAddProject, setShowAddProject] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [createSystemRequest, setCreateSystemRequest] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    window.localStorage.setItem("cc-projects", JSON.stringify(projects));
  }, [projects]);

  useEffect(() => {
    window.localStorage.setItem("cc-activity", JSON.stringify(activity));
  }, [activity]);

  useEffect(() => {
    window.localStorage.setItem("cc-platform-state", JSON.stringify(platformState));
  }, [platformState]);

  useEffect(() => {
    window.localStorage.setItem("cc-active-system", JSON.stringify(activeSystemId));
  }, [activeSystemId]);

  useEffect(() => {
    let cancelled = false;
    const hydratePlatform = async () => {
      try {
        const response = await fetch("/api/platform/systems");
        if (!response.ok) return;
        const summaries = await response.json() as Array<{ id: string }>;
        const bundles = await Promise.all(summaries.map(async (summary) => {
          const bundleResponse = await fetch(`/api/platform/systems/${summary.id}`);
          return bundleResponse.ok ? await bundleResponse.json() as PlatformSystem : null;
        }));
        const remoteSystems = bundles.filter((system): system is PlatformSystem => Boolean(system));
        if (!cancelled && remoteSystems.length > 0) {
          setPlatformState((current) => {
            const remoteIds = new Set(remoteSystems.map((system) => system.id));
            return { systems: [...remoteSystems, ...current.systems.filter((system) => !remoteIds.has(system.id))] };
          });
          if (!activeSystemId) setActiveSystemId(remoteSystems[0].id);
        }
      } catch {
        // Browser-local state remains the offline source of truth.
      }
    };
    void hydratePlatform();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShowCommandPalette((current) => !current);
      }
      if (event.key === "Escape") {
        setShowCommandPalette(false);
        setShowAddProject(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const filteredProjects = useMemo(() => {
    const needle = search.toLowerCase().trim();
    if (!needle) return projects;
    return projects.filter((project) => [project.name, project.kind, project.summary, project.source, ...project.capabilities].join(" ").toLowerCase().includes(needle));
  }, [projects, search]);

  const navigate = (nextView: View) => {
    setView(nextView);
    setSidebarOpen(false);
    setShowCommandPalette(false);
  };

  const openSystemBuilderCreate = () => {
    setCreateSystemRequest(true);
    navigate("systems");
  };

  const addProject = (project: Omit<Project, "id" | "updatedAt" | "status" | "capabilities">) => {
    const created: Project = {
      ...project,
      id: `local-${Date.now()}`,
      status: "active",
      capabilities: ["new source"],
      updatedAt: new Date().toISOString(),
    };
    setProjects((current) => [created, ...current]);
    setActivity((current) => [
      {
        id: `activity-${Date.now()}`,
        actor: "Sofia",
        action: "Added local source",
        detail: `${created.name} is now part of the Command Center registry.`,
        timestamp: new Date().toISOString(),
        tone: "success",
      },
      ...current,
    ]);
    setShowAddProject(false);
    setNotice(`${created.name} added to the registry`);
    window.setTimeout(() => setNotice(""), 2800);
  };

  const resetWorkspace = () => {
    setProjects(seedProjects);
    setActivity(seedActivity);
    setNotice("Local workspace restored to the original map");
    window.setTimeout(() => setNotice(""), 2800);
  };

  const exportWorkspace = () => {
    downloadJson("command-center-workspace.json", { version: 1, exportedAt: new Date().toISOString(), projects, activity });
    setNotice("Workspace exported as portable JSON");
    window.setTimeout(() => setNotice(""), 2800);
  };

  const importWorkspace = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { projects?: Project[]; activity?: ActivityEntry[] };
      if (!Array.isArray(parsed.projects) || !Array.isArray(parsed.activity)) throw new Error("Invalid workspace file");
      setProjects(parsed.projects);
      setActivity(parsed.activity);
      setNotice("Workspace imported locally");
    } catch {
      setNotice("That file is not a valid Command Center workspace");
    }
    window.setTimeout(() => setNotice(""), 2800);
  };

  const createSystem = async (name: string, description: string) => {
    const timestamp = new Date().toISOString();
    let created: PlatformSystem = {
      id: `system_${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      createdAt: timestamp,
      updatedAt: timestamp,
      version: 1,
      entities: [],
      relationships: [],
    };
    try {
      const response = await fetch("/api/platform/systems", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: created.name, description: created.description }),
      });
      if (response.ok) created = { ...(await response.json()), entities: [], relationships: [] };
    } catch {
      // The browser-local store is the offline fallback.
    }
    setPlatformState((current) => ({ systems: [created, ...current.systems] }));
    setActiveSystemId(created.id);
    setNotice(`${created.name} created locally`);
    window.setTimeout(() => setNotice(""), 2800);
  };

  const updatePlatformState = (updater: (current: PlatformState) => PlatformState) => {
    setPlatformState(updater);
  };

  const renderView = () => {
    switch (view) {
      case "trading":
        return <TradingTerminal />;
      case "systems":
        return <SystemBuilderView state={platformState} activeSystemId={activeSystemId} onSelectSystem={setActiveSystemId} onCreateSystem={createSystem} onChange={updatePlatformState} onNotice={setNotice} requestCreateSystem={createSystemRequest} onCreateSystemRequestHandled={() => setCreateSystemRequest(false)} />;
      case "projects":
        return <ProjectsView projects={filteredProjects} search={search} onSearch={setSearch} onAdd={() => setShowAddProject(true)} />;
      case "capabilities":
        return <CapabilitiesView />;
      case "resources":
        return <ResourcesView onImport={importWorkspace} />;
      case "activity":
        return <ActivityView entries={activity} onExport={() => downloadJson("command-center-ledger.json", { version: 1, exportedAt: new Date().toISOString(), activity })} />;
      case "integrations":
        return <IntegrationsView />;
      case "modules":
        return <ModulesView onNavigate={navigate} />;
      case "settings":
        return <SettingsView onReset={resetWorkspace} onExport={exportWorkspace} />;
      case "music":
        return <FinishTheSongWorkspace />;
      case "witness":
        return <WitnessStudio />;
      default:
        return <OverviewView projects={projects} activity={activity} onNavigate={navigate} />;
    }
  };

  return (
    <div className="command-center">
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Command size={18} strokeWidth={2.4} /></div>
          <div><strong>COMMAND</strong><span>CENTER</span></div>
          <button className="mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>

        <div className="local-mode">
          <span className="pulse-dot" />
          <div><strong>LOCAL MODE</strong><span>No network required</span></div>
          <CloudOff size={14} />
        </div>

        <nav className="nav">
          <div className="nav-label">Workspace</div>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${view === id ? "active" : ""}`} onClick={() => navigate(id)}>
              <Icon size={17} /><span>{label}</span>{id === "projects" && <em>{projects.length}</em>}
            </button>
          ))}
          <div className="nav-label nav-label-lower">System</div>
          {utilityItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${view === id ? "active" : ""}`} onClick={() => navigate(id)}>
              <Icon size={17} /><span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="architecture">
          <div className="nav-label">Architecture</div>
          {layerInfo.map((layer) => (
            <button key={layer.name} className="layer-mini" onClick={() => navigate(layer.name === "Sofia" ? "activity" : "capabilities")}>
              <span className={`layer-dot ${layer.color}`} />
              <div><strong>{layer.name}</strong><span>{layer.role}</span></div>
              <span className="layer-count">{layer.count}</span>
            </button>
          ))}
          <div className="nav-label nav-label-lower">Fonzie / Creative Intelligence</div>
          <button className={`nav-item ${view === "music" ? "active" : ""}`} onClick={() => navigate("music")} data-testid="nav-music">
            <Music2 size={17} /><span>Music</span>
          </button>
        </div>

        <div className="sidebar-footer">
          <div className="workspace-id"><span className="workspace-avatar">S3</span><div><strong>Creator workspace</strong><span>Standalone instance</span></div><ChevronRight size={14} /></div>
        </div>
      </aside>

      {sidebarOpen && <button className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}

      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="breadcrumbs"><span>Command Center</span><ChevronRight size={14} /><strong>{view === "music" ? "Music workspace" : navItems.concat(utilityItems).find((item) => item.id === view)?.label ?? "Overview"}</strong></div>
          <div className="topbar-actions">
            <button className="top-search" onClick={() => setShowCommandPalette(true)}><Search size={16} /><span>Search workspace</span><kbd>⌘ K</kbd></button>
            <button className="icon-button" onClick={() => { setNotice("Everything is already local and up to date"); window.setTimeout(() => setNotice(""), 2800); }} aria-label="Refresh local workspace"><RefreshCw size={17} /></button>
            <div className="avatar">S3</div>
          </div>
        </header>

        <div className="content">{renderView()}</div>
      </main>

      {showAddProject && <AddProjectDialog onClose={() => setShowAddProject(false)} onAdd={addProject} />}
      {showCommandPalette && <CommandPalette search={search} onSearch={setSearch} onClose={() => setShowCommandPalette(false)} onNavigate={navigate} onCreateSystem={openSystemBuilderCreate} />}
      {notice && <div className="toast"><Check size={16} />{notice}</div>}
    </div>
  );
}

function SystemBuilderView({
  state,
  activeSystemId,
  onSelectSystem,
  onCreateSystem,
  onChange,
  onNotice,
  requestCreateSystem,
  onCreateSystemRequestHandled,
}: {
  state: PlatformState;
  activeSystemId: string;
  onSelectSystem: (id: string) => void;
  onCreateSystem: (name: string, description: string) => Promise<void>;
  onChange: (updater: (current: PlatformState) => PlatformState) => void;
  onNotice: (message: string) => void;
  requestCreateSystem: boolean;
  onCreateSystemRequestHandled: () => void;
}) {
  const [entityId, setEntityId] = useState("");
  const [showSystemDialog, setShowSystemDialog] = useState(false);
  const [showEntityDialog, setShowEntityDialog] = useState(false);
  const [showFieldDialog, setShowFieldDialog] = useState(false);
  const [showRecordDialog, setShowRecordDialog] = useState(false);
  const [showRelationshipDialog, setShowRelationshipDialog] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PlatformRecord | null>(null);
  const [recordQuery, setRecordQuery] = useState("");

  useEffect(() => {
    if (requestCreateSystem) {
      setShowSystemDialog(true);
      onCreateSystemRequestHandled();
    }
  }, [requestCreateSystem, onCreateSystemRequestHandled]);

  const activeSystem = state.systems.find((system) => system.id === activeSystemId) ?? state.systems[0];
  const activeEntity = activeSystem?.entities.find((entity) => entity.id === entityId) ?? activeSystem?.entities[0];

  useEffect(() => {
    if (activeSystem && !activeSystem.entities.some((entity) => entity.id === entityId)) {
      setEntityId(activeSystem.entities[0]?.id ?? "");
    }
  }, [activeSystem, entityId]);

  const changeSystem = (systemId: string, updater: (system: PlatformSystem) => PlatformSystem) => {
    onChange((current) => ({ systems: current.systems.map((system) => system.id === systemId ? updater(system) : system) }));
  };

  const createEntity = async (name: string, description: string) => {
    if (!activeSystem) return;
    const timestamp = new Date().toISOString();
    const entity: PlatformEntity = {
      id: `entity_${Date.now()}`,
      systemId: activeSystem.id,
      name: name.trim(),
      description: description.trim(),
      singularLabel: name.trim(),
      pluralLabel: `${name.trim()}s`,
      createdAt: timestamp,
      updatedAt: timestamp,
      fields: [],
      records: [],
    };
    try {
      const response = await fetch(`/api/platform/systems/${activeSystem.id}/entities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: entity.name, description: entity.description }),
      });
      if (response.ok) entity.id = (await response.json()).id;
    } catch {
      // Continue with the browser-local platform store.
    }
    changeSystem(activeSystem.id, (system) => ({ ...system, entities: [...system.entities, entity], updatedAt: timestamp }));
    setEntityId(entity.id);
    setShowEntityDialog(false);
    onNotice(`${entity.name} entity created`);
    window.setTimeout(() => onNotice(""), 2400);
  };

  const createField = async (name: string, type: PlatformFieldType, required: boolean, options: string) => {
    if (!activeEntity || !activeSystem) return;
    const field: PlatformField = {
      id: `field_${Date.now()}`,
      entityId: activeEntity.id,
      name: name.trim(),
      type,
      required,
      position: activeEntity.fields.length,
      config: type === "select" ? { options: options.split(",").map((option) => option.trim()).filter(Boolean) } : {},
    };
    try {
      const response = await fetch(`/api/platform/entities/${activeEntity.id}/fields`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: field.name, type: field.type, required: field.required, config: field.config }),
      });
      if (response.ok) field.id = (await response.json()).id;
    } catch {
      // Continue with the browser-local platform store.
    }
    changeSystem(activeSystem.id, (system) => ({
      ...system,
      updatedAt: new Date().toISOString(),
      entities: system.entities.map((entity) => entity.id === activeEntity.id ? { ...entity, fields: [...entity.fields, field] } : entity),
    }));
    setShowFieldDialog(false);
    onNotice(`${field.name} field added`);
    window.setTimeout(() => onNotice(""), 2400);
  };

  const saveRecord = async (values: Record<string, unknown>) => {
    if (!activeEntity || !activeSystem) return;
    const timestamp = new Date().toISOString();
    const record: PlatformRecord = editingRecord
      ? { ...editingRecord, values, updatedAt: timestamp }
      : { id: `record_${Date.now()}`, entityId: activeEntity.id, createdAt: timestamp, updatedAt: timestamp, values };
    try {
      const response = await fetch(editingRecord ? `/api/platform/records/${editingRecord.id}` : `/api/platform/entities/${activeEntity.id}/records`, {
        method: editingRecord ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values }),
      });
      if (response.ok) {
        const serverRecord = await response.json() as PlatformRecord;
        record.id = serverRecord.id;
      }
    } catch {
      // Continue with the browser-local platform store.
    }
    changeSystem(activeSystem.id, (system) => ({
      ...system,
      updatedAt: timestamp,
      entities: system.entities.map((entity) => entity.id === activeEntity.id ? {
        ...entity,
        records: editingRecord ? entity.records.map((item) => item.id === record.id ? record : item) : [record, ...entity.records],
      } : entity),
    }));
    setEditingRecord(null);
    setShowRecordDialog(false);
    onNotice(editingRecord ? "Record updated" : "Record created");
    window.setTimeout(() => onNotice(""), 2400);
  };

  const deleteRecord = (recordId: string) => {
    if (!activeSystem || !activeEntity) return;
    void fetch(`/api/platform/records/${recordId}`, { method: "DELETE" }).catch(() => undefined);
    changeSystem(activeSystem.id, (system) => ({
      ...system,
      entities: system.entities.map((entity) => entity.id === activeEntity.id ? { ...entity, records: entity.records.filter((record) => record.id !== recordId) } : entity),
    }));
    onNotice("Record deleted");
    window.setTimeout(() => onNotice(""), 2400);
  };

  const addRelationship = async (toEntityId: string, name: string) => {
    if (!activeSystem || !activeEntity) return;
    const relationship: PlatformRelationship = {
      id: `relationship_${Date.now()}`,
      systemId: activeSystem.id,
      fromEntityId: activeEntity.id,
      toEntityId,
      name: name.trim() || `Related ${activeSystem.entities.find((entity) => entity.id === toEntityId)?.name ?? "records"}`,
      cardinality: "one-to-many",
      createdAt: new Date().toISOString(),
    };
    void fetch(`/api/platform/systems/${activeSystem.id}/relationships`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(relationship),
    }).catch(() => undefined);
    changeSystem(activeSystem.id, (system) => ({ ...system, relationships: [...system.relationships, relationship] }));
    setShowRelationshipDialog(false);
    onNotice("One-to-many relationship created");
    window.setTimeout(() => onNotice(""), 2400);
  };

  const exportSystem = () => {
    if (!activeSystem) return;
    downloadJson(`${activeSystem.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "system"}.cc-system.json`, {
      format: "command-center-system",
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      system: {
        id: activeSystem.id,
        name: activeSystem.name,
        description: activeSystem.description,
        version: activeSystem.version,
        createdAt: activeSystem.createdAt,
        updatedAt: activeSystem.updatedAt,
      },
      schemas: {
        entities: activeSystem.entities.map(({ fields: _fields, records: _records, ...entity }) => entity),
        fields: activeSystem.entities.flatMap((entity) => entity.fields),
        relationships: activeSystem.relationships,
      },
      data: activeSystem.entities.flatMap((entity) => entity.records.map((record) => ({ ...record, entityName: entity.name }))),
      views: [],
      dashboards: [],
      README: `Portable Command Center system: ${activeSystem.name}`,
    });
    onNotice("System exported as a portable definition");
    window.setTimeout(() => onNotice(""), 2800);
  };

  const importSystem = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { system?: Omit<PlatformSystem, "entities" | "relationships">; schemas?: { entities?: PlatformEntity[]; fields?: PlatformField[]; relationships?: PlatformRelationship[] }; data?: PlatformRecord[] };
      if (!parsed.system?.name || !Array.isArray(parsed.schemas?.entities) || !Array.isArray(parsed.schemas?.fields) || !Array.isArray(parsed.data)) throw new Error("Invalid system definition");
      const timestamp = new Date().toISOString();
      const imported: PlatformSystem = {
        id: `system_${Date.now()}`,
        name: parsed.system.name,
        description: parsed.system.description ?? "",
        createdAt: timestamp,
        updatedAt: timestamp,
        version: parsed.system.version ?? 1,
        relationships: parsed.schemas.relationships ?? [],
        entities: parsed.schemas.entities.map((entity) => ({
          ...entity,
          systemId: `system_${Date.now()}`,
          createdAt: entity.createdAt ?? timestamp,
          updatedAt: entity.updatedAt ?? timestamp,
          fields: parsed.schemas?.fields?.filter((field) => field.entityId === entity.id) ?? [],
          records: (parsed.data ?? []).filter((record) => record.entityId === entity.id),
        })),
      };
      if (!window.confirm(`Import "${imported.name}" as a new local system?`)) return;
      onChange((current) => ({ systems: [imported, ...current.systems] }));
      onSelectSystem(imported.id);
      onNotice("System imported locally");
      window.setTimeout(() => onNotice(""), 2800);
    } catch {
      onNotice("Invalid system definition; nothing was imported");
      window.setTimeout(() => onNotice(""), 2800);
    }
  };

  if (!activeSystem) {
    return (
      <>
        <WorkspaceOriginNotice />
        <PageHeader eyebrow="Local platform / systems" title="Build your first system" description="Create a portable local system, then define its entities, fields, records, and relationships. Nothing here is tied to finance, projects, or a cloud service." action={<button className="button button-primary" onClick={() => setShowSystemDialog(true)}><Plus size={16} />Create system</button>} />
        <div className="builder-empty panel"><div className="builder-empty-mark"><Boxes size={28} /></div><div><h2>No systems yet</h2><p>Start with a blank system such as Research OS, Music Workspace, or Knowledge Base. The structure belongs to you.</p></div><button className="button button-quiet" onClick={() => setShowSystemDialog(true)}>Create local system <ArrowUpRight size={14} /></button></div>
        {showSystemDialog && <CreateSystemDialog onClose={() => setShowSystemDialog(false)} onCreate={onCreateSystem} />}
      </>
    );
  }

  const visibleRecords = (activeEntity?.records ?? []).filter((record) => !recordQuery.trim() || JSON.stringify(record.values).toLowerCase().includes(recordQuery.toLowerCase()));

  return (
    <>
      <WorkspaceOriginNotice />
      <PageHeader eyebrow="Local platform / system builder" title={activeSystem.name} description={activeSystem.description || "A portable local system definition. Add entities, shape fields, and work with records without a network connection."} action={<div className="builder-header-actions"><label className="button button-quiet"><Upload size={15} />Import<input hidden type="file" accept=".json,.cc-system.json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importSystem(file); event.target.value = ""; }} /></label><button className="button button-quiet" onClick={exportSystem}><Archive size={15} />Export system</button><button className="button button-primary" onClick={() => setShowEntityDialog(true)}><Plus size={15} />Add entity</button></div>} />
      <div className="builder-layout">
        <aside className="system-rail panel">
          <div className="builder-rail-heading"><span>Systems</span><button className="icon-button" onClick={() => setShowSystemDialog(true)} aria-label="Create system"><Plus size={15} /></button></div>
          <div className="system-list">{state.systems.map((system) => <button key={system.id} className={`system-list-item ${system.id === activeSystem.id ? "active" : ""}`} onClick={() => onSelectSystem(system.id)}><div className="system-list-mark">{system.name.slice(0, 1).toUpperCase()}</div><div><strong>{system.name}</strong><span>{system.entities.length} entities · v{system.version}</span></div></button>)}</div>
          <div className="builder-storage-note"><Database size={14} /><div><strong>Local storage</strong><span>SQLite adapter + offline fallback</span></div></div>
        </aside>
        <section className="builder-main">
          <div className="builder-meta-row"><div><span className="builder-kicker">System definition</span><span className="builder-path">systems/{activeSystem.id}</span></div><span className="builder-version">v{activeSystem.version} · local</span></div>
          <div className="entity-strip">{activeSystem.entities.map((entity) => <button key={entity.id} className={`entity-tab ${entity.id === activeEntity?.id ? "active" : ""}`} onClick={() => setEntityId(entity.id)}><span>{entity.name.slice(0, 1).toUpperCase()}</span>{entity.name}<em>{entity.records.length}</em></button>)}{activeSystem.entities.length === 0 && <div className="builder-inline-empty">Add an entity to begin shaping this system.</div>}<button className="entity-add" onClick={() => setShowEntityDialog(true)}><Plus size={14} />Entity</button></div>
          {activeEntity ? <div className="entity-workspace">
            <div className="entity-heading"><div><span className="builder-kicker">Entity / {activeEntity.pluralLabel}</span><h2>{activeEntity.name}</h2><p>{activeEntity.description || "Define the fields that make this entity useful."}</p></div><div className="entity-heading-actions"><button className="button button-quiet" onClick={() => setShowRelationshipDialog(true)} disabled={activeSystem.entities.length < 2}><Link2 size={14} />Relate</button><button className="button button-quiet" onClick={() => setShowFieldDialog(true)}><Plus size={14} />Add field</button><button className="button button-primary" onClick={() => setShowRecordDialog(true)}><Plus size={14} />New record</button></div></div>
            <div className="schema-line"><span><strong>{activeEntity.fields.length}</strong> fields</span><span><strong>{activeEntity.records.length}</strong> records</span><span><strong>{activeSystem.relationships.filter((relationship) => relationship.fromEntityId === activeEntity.id || relationship.toEntityId === activeEntity.id).length}</strong> relationships</span><span className="schema-status"><CircleDot size={10} />Schema stable</span></div>
            <div className="record-toolbar"><div className="field-search"><Search size={15} /><input value={recordQuery} onChange={(event) => setRecordQuery(event.target.value)} placeholder={`Search ${activeEntity.pluralLabel.toLowerCase()}...`} /></div><span>{visibleRecords.length} of {activeEntity.records.length} records</span></div>
            <div className="records-table panel">{activeEntity.fields.length === 0 ? <EmptyState title="No fields defined" detail="Add a field before creating records." /> : <><div className="records-head"><span>Record</span>{activeEntity.fields.map((field) => <span key={field.id}>{field.name}</span>)}<span /></div>{visibleRecords.map((record) => <div key={record.id} className="record-row"><button className="record-name" onClick={() => { setEditingRecord(record); setShowRecordDialog(true); }}><span>{String(record.values[activeEntity.fields[0]?.name] || "Untitled")}</span><small>{record.id.slice(-8)}</small></button>{activeEntity.fields.map((field) => <span key={field.id} className="record-value">{formatFieldValue(record.values[field.name], field)}</span>)}<button className="record-delete" onClick={() => deleteRecord(record.id)} aria-label="Delete record"><Trash2 size={14} /></button></div>)}{visibleRecords.length === 0 && <EmptyState title="No records yet" detail="Create the first record for this entity." />}</>}</div>
            <div className="relationship-list">{activeSystem.relationships.filter((relationship) => relationship.fromEntityId === activeEntity.id || relationship.toEntityId === activeEntity.id).map((relationship) => <span key={relationship.id}><Link2 size={12} />{relationship.name} · one-to-many</span>)}</div>
          </div> : <div className="builder-empty compact panel"><Boxes size={22} /><span>Create your first entity to define a data model.</span></div>}
        </section>
      </div>
      {showSystemDialog && <CreateSystemDialog onClose={() => setShowSystemDialog(false)} onCreate={onCreateSystem} />}
      {showEntityDialog && <CreateEntityDialog onClose={() => setShowEntityDialog(false)} onCreate={createEntity} />}
      {showFieldDialog && <CreateFieldDialog onClose={() => setShowFieldDialog(false)} onCreate={createField} />}
      {showRecordDialog && activeEntity && <RecordDialog entity={activeEntity} record={editingRecord} onClose={() => { setShowRecordDialog(false); setEditingRecord(null); }} onSave={saveRecord} />}
      {showRelationshipDialog && activeEntity && <RelationshipDialog entity={activeEntity} entities={activeSystem.entities} onClose={() => setShowRelationshipDialog(false)} onCreate={addRelationship} />}
    </>
  );
}

function formatFieldValue(value: unknown, field: PlatformField) {
  if (value === undefined || value === null || value === "") return "—";
  if (field.type === "boolean") return value ? "true" : "false";
  return String(value);
}

function CreateSystemDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, description: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><div><div className="eyebrow">Platform primitive</div><h2>Create system</h2><p>A portable container for your entities, records, and views.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div><label>System name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Research OS" /></label><label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What will this system help you build?" rows={3} /></label><div className="dialog-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!name.trim()} onClick={() => void onCreate(name, description).then(onClose)}><Plus size={15} />Create system</button></div></div></div>;
}

function CreateEntityDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, description: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><div><div className="eyebrow">Schema builder</div><h2>New entity</h2><p>Entities are reusable record types inside this system.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div><label>Entity name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Task" /></label><label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What does this entity represent?" rows={3} /></label><div className="dialog-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!name.trim()} onClick={() => void onCreate(name, description)}><Plus size={15} />Create entity</button></div></div></div>;
}

function CreateFieldDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, type: PlatformFieldType, required: boolean, options: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<PlatformFieldType>("text");
  const [required, setRequired] = useState(false);
  const [options, setOptions] = useState("");
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><div><div className="eyebrow">Schema builder</div><h2>Add field</h2><p>Start with a small stable field vocabulary.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div><label>Field name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Status" /></label><label>Type<select value={type} onChange={(event) => setType(event.target.value as PlatformFieldType)}><option value="text">Text</option><option value="long-text">Long text</option><option value="number">Number</option><option value="boolean">Boolean</option><option value="date">Date</option><option value="select">Select</option><option value="relation">Relation</option></select></label>{type === "select" && <label>Options <span className="label-hint">comma separated</span><input value={options} onChange={(event) => setOptions(event.target.value)} placeholder="Backlog, In progress, Done" /></label>}<label className="check-label"><input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />Required field</label><div className="dialog-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!name.trim()} onClick={() => void onCreate(name, type, required, options)}><Plus size={15} />Add field</button></div></div></div>;
}

function RecordDialog({ entity, record, onClose, onSave }: { entity: PlatformEntity; record: PlatformRecord | null; onClose: () => void; onSave: (values: Record<string, unknown>) => Promise<void> }) {
  const [values, setValues] = useState<Record<string, unknown>>(record?.values ?? {});
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog record-dialog" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><div><div className="eyebrow">Data / {entity.pluralLabel}</div><h2>{record ? "Edit record" : "New record"}</h2><p>Values are stored locally with this system definition.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div>{entity.fields.map((field) => <label key={field.id}>{field.name}{field.type === "long-text" ? <textarea rows={3} value={String(values[field.name] ?? "")} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} /> : field.type === "boolean" ? <input type="checkbox" checked={Boolean(values[field.name])} onChange={(event) => setValues({ ...values, [field.name]: event.target.checked })} /> : field.type === "select" ? <select value={String(values[field.name] ?? "")} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}><option value="">Select…</option>{(field.config?.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}</select> : <input type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} value={String(values[field.name] ?? "")} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} />}</label>)}<div className="dialog-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={entity.fields.length === 0} onClick={() => void onSave(values)}><Check size={15} />Save record</button></div></div></div>;
}

function RelationshipDialog({ entity, entities, onClose, onCreate }: { entity: PlatformEntity; entities: PlatformEntity[]; onClose: () => void; onCreate: (toEntityId: string, name: string) => Promise<void> }) {
  const [toEntityId, setToEntityId] = useState(entities.find((item) => item.id !== entity.id)?.id ?? "");
  const [name, setName] = useState("");
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><div><div className="eyebrow">Schema builder</div><h2>Relate entities</h2><p>Create a one-to-many link from {entity.name}.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div><label>Related entity<select value={toEntityId} onChange={(event) => setToEntityId(event.target.value)}>{entities.filter((item) => item.id !== entity.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Relationship label<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. contains tasks" /></label><div className="dialog-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!toEntityId} onClick={() => void onCreate(toEntityId, name)}><Link2 size={15} />Create relationship</button></div></div></div>;
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function OverviewView({ projects, activity, onNavigate }: { projects: Project[]; activity: ActivityEntry[]; onNavigate: (view: View) => void }) {
  return (
    <>
      <PageHeader eyebrow="Friday, September 04, 2026" title="Good evening, S3." description="Your operating environment is mapped and ready. Here is what is moving across the system." action={<button className="button button-primary" onClick={() => onNavigate("projects")}><FolderKanban size={16} />Open projects</button>} />
      <div className="signal-banner"><div className="signal-icon"><Sparkles size={18} /></div><div><strong>System signal</strong><span>Nine source systems mapped; three shared capabilities are ready to promote.</span></div><button onClick={() => onNavigate("capabilities")}>Review emergence <ArrowUpRight size={15} /></button></div>
      <div className="metric-grid">
        <Metric label="Registered projects" value={projects.length} detail="+9 mapped this cycle" icon={FolderKanban} color="purple" />
        <Metric label="Shared capabilities" value="06" detail="3 promoted · 2 emerging" icon={Zap} color="orange" />
        <Metric label="Local resources" value="06" detail="All available offline" icon={Database} color="cyan" />
        <Metric label="System continuity" value="88%" detail="Sofia operating health" icon={Activity} color="green" />
      </div>
      <div className="section-heading"><div><h2>Architecture pulse</h2><p>Recursive layers of the Command Center</p></div><button className="text-button" onClick={() => onNavigate("capabilities")}>View capabilities <ArrowUpRight size={14} /></button></div>
      <div className="layer-grid">{layerInfo.map((layer) => <LayerCard key={layer.name} {...layer} />)}</div>
      <div className="overview-lower">
        <div className="panel projects-panel"><div className="panel-heading"><div><h2>Project registry</h2><p>Source systems currently in scope</p></div><button className="text-button" onClick={() => onNavigate("projects")}>View all <ArrowUpRight size={14} /></button></div><div className="project-list">{projects.slice(0, 5).map((project) => <ProjectRow key={project.id} project={project} />)}</div></div>
        <div className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Continuity across the system</p></div><button className="text-button" onClick={() => onNavigate("activity")}>Open ledger <ArrowUpRight size={14} /></button></div><div className="activity-list">{activity.slice(0, 4).map((entry) => <ActivityRow key={entry.id} entry={entry} compact />)}</div></div>
      </div>
    </>
  );
}

function WorkspaceOriginNotice() {
  return (
    <section className="workspace-separation" aria-labelledby="workspace-separation-title">
      <div className="workspace-separation-icon"><Github size={18} /></div>
      <div className="workspace-separation-copy">
        <div className="workspace-separation-heading">
          <h2 id="workspace-separation-title">Separate workspaces</h2>
          <span>PRIVATE REPOSITORY · 292B483</span>
        </div>
        <p><a href="https://github.com/samuelkreitl-wq/app-builder-workspace" target="_blank" rel="noreferrer">App Builder Workspace <ArrowUpRight size={13} /></a> lives in its own private GitHub repo, linked from this project. It is a sandbox scaffold, not the Kalshi desk, and is not merged into the money desk.</p>
        <p className="workspace-consolidation-note"><strong>Consolidation plan:</strong> continue in this existing Command Center, integrate mapped projects here, and preserve source projects until migration is verified. The plan is in this project.</p>
      </div>
    </section>
  );
}

function Metric({ label, value, detail, icon: Icon, color }: { label: string; value: string | number; detail: string; icon: typeof FolderKanban; color: string }) {
  return <div className="metric-card"><div className={`metric-icon ${color}`}><Icon size={18} /></div><div className="metric-copy"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><div className="metric-sparkline"><i /><i /><i /><i /><i /><i /><i /></div></div>;
}

function LayerCard({ name, role, description, health, count, color }: (typeof layerInfo)[number]) {
  return <div className={`layer-card ${color}`}><div className="layer-card-top"><span className="layer-index">{count}</span><span className="layer-status"><CircleDot size={11} />{health}% healthy</span></div><div className="layer-card-title"><span className={`layer-dot ${color}`} /><h3>{name}</h3></div><strong>{role}</strong><p>{description}</p><div className="health-bar"><span style={{ width: `${health}%` }} /></div></div>;
}

function ProjectsView({ projects, search, onSearch, onAdd }: { projects: Project[]; search: string; onSearch: (value: string) => void; onAdd: () => void }) {
  return <><PageHeader eyebrow="Workspace / Registry" title="Projects" description="Every source system has a place. Map, inspect, and promote the strongest parts without losing the original." action={<button className="button button-primary" onClick={onAdd}><Plus size={16} />Add local project</button>} /><div className="toolbar"><div className="field-search"><Search size={16} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Filter projects, capabilities, sources..." /></div><span className="result-count">{projects.length} sources</span></div><div className="projects-table panel"><div className="table-head"><span>Source system</span><span>Type</span><span>Status</span><span>Capabilities</span><span>Last mapped</span></div>{projects.map((project) => <ProjectTableRow key={project.id} project={project} />)}{projects.length === 0 && <EmptyState title="No matching projects" detail="Try a different search term or add a local project." />}</div></>;
}

function ProjectRow({ project }: { project: Project }) {
  return <div className="project-row"><span className="project-symbol">{project.name.slice(0, 1)}</span><div className="project-row-copy"><strong>{project.name}</strong><span>{project.kind}</span></div><span className={`status-pill ${project.status}`}>{project.status}</span><ChevronRight size={15} /></div>;
}

function ProjectTableRow({ project }: { project: Project }) {
  return <div className="table-row"><div className="table-project"><span className="project-symbol">{project.name.slice(0, 1)}</span><div><strong>{project.name}</strong><span>{project.summary}</span></div></div><span className="table-kind">{project.kind}</span><span className={`status-pill ${project.status}`}>{project.status}</span><div className="capability-tags">{project.capabilities.slice(0, 2).map((capability) => <span key={capability}>{capability}</span>)}{project.capabilities.length > 2 && <span>+{project.capabilities.length - 2}</span>}</div><span className="table-date">{formatDate(project.updatedAt)}</span></div>;
}

function CapabilitiesView() {
  return <><PageHeader eyebrow="Fonzie / Alfonzo / Sofia" title="Capabilities" description="Reusable infrastructure that emerges when separate projects become part of one operating environment." action={<button className="button button-quiet"><Sparkles size={16} />Find emergence</button>} /><div className="capability-feature"><div className="feature-orbit"><div className="orbit-ring ring-one" /><div className="orbit-ring ring-two" /><div className="orbit-core"><Command size={25} /></div><span className="orbit-node node-one">F</span><span className="orbit-node node-two">A</span><span className="orbit-node node-three">S</span></div><div><div className="eyebrow">Emergent architecture</div><h2>Connect patterns.<br /><em>Promote leverage.</em></h2><p>Capabilities are not copies of old features. They are the useful systems that only become visible when projects, data, and decisions share a context.</p><div className="feature-meta"><span><Check size={14} />Local-first by default</span><span><Check size={14} />Provider-independent</span></div></div></div><div className="capability-grid">{capabilities.map((capability) => <div key={capability.id} className={`capability-card ${capability.color}`}><div className="capability-top"><span className="capability-layer">{capability.layer}</span><span className={`capability-status ${capability.status.toLowerCase()}`}>{capability.status}</span></div><h3>{capability.name}</h3><p>{capability.description}</p><div className="capability-bottom"><span>{capability.projectCount} connected projects</span><ArrowUpRight size={15} /></div></div>)}</div></>;
}

function ResourcesView({ onImport }: { onImport: (file: File) => void }) {
  return <><PageHeader eyebrow="Sofia / Context" title="Resources" description="The context layer for projects, files, APIs, repositories, and future connected systems." action={<><input id="local-map-import" type="file" accept="application/json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = ""; }} /><button className="button button-quiet" onClick={() => document.getElementById("local-map-import")?.click()}><Upload size={16} />Import local map</button></>} /><div className="resource-intro"><div className="resource-intro-icon"><HardDrive size={20} /></div><div><strong>Offline resource registry</strong><p>Everything marked available can be used without an AI provider or network connection. Optional adapters never block the core.</p></div><span className="offline-badge"><CloudOff size={13} />Offline-ready</span></div><div className="resource-grid">{resources.map((resource) => <div key={resource.id} className="resource-card"><div className="resource-card-top"><div className={`resource-icon ${resource.status === "Available" ? "available" : "disconnected"}`}>{resource.kind === "Repository" ? <Github size={18} /> : resource.kind === "API" ? <Network size={18} /> : resource.kind === "Activity" ? <ClipboardList size={18} /> : resource.kind === "Files" ? <FileCode2 size={18} /> : <Database size={18} />}</div><span className={`resource-status ${resource.status.toLowerCase()}`}><CircleDot size={10} />{resource.status}</span></div><h3>{resource.name}</h3><div className="resource-kind">{resource.kind} <span>·</span> {resource.provider}</div><p>{resource.detail}</p><button className="resource-open">Open resource <ArrowUpRight size={14} /></button></div>)}</div></>;
}

function ActivityView({ entries, onExport }: { entries: ActivityEntry[]; onExport: () => void }) {
  return <><PageHeader eyebrow="Sofia / Continuity" title="Activity ledger" description="A durable local record of intent, decisions, observations, and outcomes across the Command Center." action={<button className="button button-quiet" onClick={onExport}><Archive size={16} />Export ledger</button>} /><div className="ledger-summary"><div><span className="summary-kicker">Current operating state</span><strong>Stable and local</strong><p>{entries.length} entries · last updated Sep 04, 2026</p></div><div className="ledger-stats"><span><strong>04</strong>layers active</span><span><strong>09</strong>sources mapped</span><span><strong>00</strong>network dependencies</span></div></div><div className="ledger panel">{entries.map((entry) => <ActivityRow key={entry.id} entry={entry} />)}</div></>;
}

function ActivityRow({ entry, compact = false }: { entry: ActivityEntry; compact?: boolean }) {
  return <div className={`activity-row ${compact ? "compact" : ""}`}><div className={`activity-avatar ${entry.actor.toLowerCase()}`}>{entry.actor.slice(0, 1)}</div><div className="activity-copy"><div><strong>{entry.actor}</strong><span>{entry.action}</span></div><p>{entry.detail}</p>{!compact && <small>{formatDate(entry.timestamp)} · local record</small>}</div><span className={`activity-tone ${entry.tone}`}><CircleDot size={10} />{entry.tone}</span></div>;
}

function IntegrationsView() {
  return <><PageHeader eyebrow="System / Adapters" title="Integrations" description="External systems are optional capabilities. The Command Center core does not depend on them to operate." action={<button className="button button-primary"><Plus size={16} />Add adapter</button>} /><div className="integration-notice"><div className="notice-lock"><LockKeyhole size={17} /></div><div><strong>Keys stay out of the interface</strong><p>Provider credentials belong in environment variables or a secure server adapter. Nothing sensitive is stored in browser code.</p></div></div><div className="integration-list">{integrations.map(({ id, name, category, status, detail, icon: Icon, color }) => <div key={id} className="integration-row"><div className={`integration-icon ${color}`}><Icon size={19} /></div><div className="integration-copy"><strong>{name}</strong><span>{category}</span><p>{detail}</p></div><div className={`integration-state ${status.toLowerCase()}`}>{status}</div><button className="integration-action">{status === "Active" ? <><Check size={14} />Enabled</> : <><Link2 size={14} />Configure</>}</button></div>)}</div></>;
}

function ModulesView({ onNavigate }: { onNavigate: (view: View) => void }) {
  const routeByModule: Record<string, View> = { "command-center": "overview", projects: "projects", integrations: "integrations", ledger: "activity", research: "capabilities" };
  return <><PageHeader eyebrow="System / Native surface" title="Native modules" description="One operating environment, composed of focused modules. Add future capabilities without turning the center into a monolith." /><div className="module-grid">{modules.map(({ id, name, description, state, icon: Icon, color }) => <button key={id} className="module-card" onClick={() => routeByModule[id] && onNavigate(routeByModule[id])}><div className={`module-icon ${color}`}><Icon size={19} /></div><div className="module-copy"><h3>{name}</h3><p>{description}</p></div><div className={`module-state ${state.toLowerCase().replace(" ", "-")}`}><span />{state}</div><ArrowUpRight size={15} className="module-arrow" /></button>)}</div></>;
}

function SettingsView({ onReset, onExport }: { onReset: () => void; onExport: () => void }) {
  return <><PageHeader eyebrow="System / Administration" title="Administration" description="Local operating preferences and safety boundaries for the Command Center." /><div className="settings-grid"><div className="settings-panel panel"><div className="panel-heading"><div><h2>Runtime</h2><p>How this workspace operates</p></div><span className="setting-ok"><Check size={13} />Healthy</span></div><SettingRow icon={HardDrive} label="Storage mode" value="SQLite + fallback" detail="Local database with browser offline continuity" /><SettingRow icon={CloudOff} label="Network dependency" value="None" detail="Optional adapters never block the core" /><SettingRow icon={BrainCircuit} label="AI dependency" value="None" detail="Core workflows run without AI" /><SettingRow icon={LockKeyhole} label="Credential policy" value="Server / environment only" detail="No provider keys in client code" /></div><div className="settings-panel panel"><div className="panel-heading"><div><h2>Workspace data</h2><p>Control your local registry</p></div><Database size={18} className="panel-icon" /></div><div className="data-action"><div><strong>Restore initial map</strong><p>Reset projects and activity to the original consolidation snapshot.</p></div><button className="button button-danger" onClick={onReset}><RefreshCw size={15} />Restore</button></div><div className="data-action"><div><strong>Export workspace</strong><p>Download a portable JSON copy of your local operating state.</p></div><button className="button button-quiet" onClick={onExport}><Archive size={15} />Export</button></div></div></div><div className="principles"><span>Operating principles</span><div><strong>S3 provides direction</strong><strong>Fonzie explores</strong><strong>Alfonzo orchestrates</strong><strong>Sofia operates</strong></div></div></>;
}

function SettingRow({ icon: Icon, label, value, detail }: { icon: typeof HardDrive; label: string; value: string; detail: string }) {
  return <div className="setting-row"><div className="setting-icon"><Icon size={16} /></div><div><strong>{label}</strong><span>{detail}</span></div><em>{value}</em></div>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><FolderOpen size={20} /><strong>{title}</strong><span>{detail}</span></div>;
}

function AddProjectDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (project: { name: string; kind: string; summary: string; source: string }) => void }) {
  const [form, setForm] = useState({ name: "", kind: "Local project", summary: "", source: "Local workspace" });
  const canSubmit = form.name.trim() && form.summary.trim();
  return <div className="dialog-backdrop" onMouseDown={onClose}><div className="dialog" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-heading"><div><div className="eyebrow">New registry entry</div><h2>Add local project</h2><p>Register a source without connecting to anything.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></div><label>Project name<input autoFocus value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Research notebook" /></label><label>Type<input value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })} placeholder="e.g. Research" /></label><label>Summary<textarea value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} placeholder="What belongs in this project?" rows={3} /></label><label>Source<input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} placeholder="Local workspace" /></label><div className="dialog-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={!canSubmit} onClick={() => onAdd(form)}><Plus size={15} />Add project</button></div></div></div>;
}

function CommandPalette({ search, onSearch, onClose, onNavigate, onCreateSystem }: { search: string; onSearch: (value: string) => void; onClose: () => void; onNavigate: (view: View) => void; onCreateSystem: () => void }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const options: Array<{ id: string; label: string; icon: typeof LayoutDashboard; run: () => void }> = [
    ...navItems.map(({ id, label, icon }) => ({ id, label, icon, run: () => onNavigate(id) })),
    ...utilityItems.map(({ id, label, icon }) => ({ id, label, icon, run: () => onNavigate(id) })),
    { id: "create-system", label: "Create new system", icon: Plus, run: onCreateSystem },
  ];
  const filteredOptions = options.filter((item) => item.label.toLowerCase().includes(search.toLowerCase().trim()));

  useEffect(() => setSelectedIndex(0), [search]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((current) => Math.min(current + 1, filteredOptions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      filteredOptions[selectedIndex]?.run();
    }
  };

  return <div className="dialog-backdrop palette-backdrop" onMouseDown={onClose}><div className="command-palette" onMouseDown={(event) => event.stopPropagation()}><div className="palette-search"><Search size={18} /><input autoFocus value={search} onChange={(event) => onSearch(event.target.value)} onKeyDown={handleKeyDown} placeholder="Jump to a workspace surface or create a system..." /><kbd>ESC</kbd></div><div className="palette-options">{filteredOptions.map(({ id, label, icon: Icon, run }, index) => <button key={id} className={index === selectedIndex ? "selected" : ""} onMouseEnter={() => setSelectedIndex(index)} onClick={run}><Icon size={17} /><span>{label}</span><ArrowUpRight size={14} /></button>)}{filteredOptions.length === 0 && <div className="palette-empty">No matching commands</div>}</div><div className="palette-footer"><span><kbd>↑↓</kbd> Navigate</span><span><kbd>↵</kbd> Run</span><span><kbd>ESC</kbd> Close</span></div></div></div>;
}

export default App;