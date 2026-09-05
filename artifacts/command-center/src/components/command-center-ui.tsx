import { type ReactNode, useState } from 'react';
import { Link, useLocation } from 'wouter';
import {
  Activity,
  Boxes,
  Cable,
  ChevronRight,
  CircleHelp,
  FolderKanban,
  Gauge,
  Layers3,
  Menu,
  Network,
  Settings,
  X,
} from 'lucide-react';

const navItems = [
  { href: '/', label: 'Overview', icon: Gauge },
  { href: '/projects', label: 'Projects', icon: FolderKanban },
  { href: '/capabilities', label: 'Capabilities', icon: Layers3 },
  { href: '/resources', label: 'Resources', icon: Boxes },
  { href: '/activity', label: 'Activity ledger', icon: Activity },
  { href: '/integrations', label: 'Integrations', icon: Cable },
  { href: '/modules', label: 'Native modules', icon: Network },
];

const pageNames: Record<string, string> = {
  '/': 'Overview',
  '/projects': 'Projects',
  '/capabilities': 'Capabilities',
  '/resources': 'Resources',
  '/activity': 'Activity ledger',
  '/integrations': 'Integrations',
  '/modules': 'Native modules',
  '/settings': 'System administration',
};

export function StatusPill({ value }: { value: string }) {
  const normalized = value.toLowerCase().replace(/\s+/g, '-');
  return (
    <span className={`status-pill status-${normalized}`} data-testid={`status-${normalized}`}>
      {value.replace(/-/g, ' ')}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading fade-in">
      <div>
        <p className="eyebrow" data-testid={`eyebrow-${eyebrow.toLowerCase().replace(/\s/g, '-')}`}>{eyebrow}</p>
        <h1 className="page-title" data-testid={`text-page-title-${title.toLowerCase().replace(/\s/g, '-')}`}>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {action}
    </header>
  );
}

export function LoadingState({ label = 'Loading command data' }: { label?: string }) {
  return (
    <div className="skeleton-page" role="status" aria-label={label} data-testid="state-loading">
      <div className="skeleton skeleton-line" />
      <div className="skeleton skeleton-block" />
      <div className="skeleton skeleton-block" />
    </div>
  );
}

export function ErrorState({ message = 'The command service did not return a usable response.', onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="panel error-state" role="alert" data-testid="state-error">
      <div>
        <div className="state-icon"><CircleHelp size={19} /></div>
        <h2 className="state-title">Signal interrupted</h2>
        <p className="state-copy">{message}</p>
        {onRetry ? <button className="button button-quiet" onClick={onRetry} data-testid="button-retry">Retry request</button> : null}
      </div>
    </div>
  );
}

export function EmptyState({ title, copy, action }: { title: string; copy: string; action?: ReactNode }) {
  return (
    <div className="panel empty-state" data-testid="state-empty">
      <div>
        <div className="state-icon"><Layers3 size={19} /></div>
        <h2 className="state-title">{title}</h2>
        <p className="state-copy">{copy}</p>
        {action}
      </div>
    </div>
  );
}

export function AppShell({ children, healthState }: { children: ReactNode; healthState?: string }) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const pageName = pageNames[location] ?? 'Command Center';

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`} data-testid="sidebar">
        <div className="brand">
          <div className="brand-mark">CC</div>
          <div>
            <div className="brand-name">Command Center</div>
            <span className="brand-kicker">single source / one operator</span>
          </div>
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation" data-testid="button-close-navigation"><X size={15} /></button>
        </div>
        <div className="nav-section">Operating environment</div>
        <nav className="nav-list" aria-label="Primary navigation">
          {navItems.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`nav-item ${location === href ? 'active' : ''}`}
              onClick={() => setMobileOpen(false)}
              data-testid={`link-${label.toLowerCase().replace(/\s/g, '-')}`}
            >
              <Icon className="nav-icon" />
              <span>{label}</span>
              {location === href ? <ChevronRight size={13} style={{ marginLeft: 'auto', opacity: .55 }} /> : null}
            </Link>
          ))}
        </nav>
        <div className="nav-section" style={{ marginTop: 27 }}>Configuration</div>
        <Link href="/settings" className={`nav-item ${location === '/settings' ? 'active' : ''}`} data-testid="link-settings">
          <Settings className="nav-icon" />
          <span>System administration</span>
        </Link>
        <div className="sidebar-bottom">
          <div className="operator">
            <div className="operator-avatar">OP</div>
            <div>
              <div className="operator-name">Primary operator</div>
              <div className="operator-state">high agency / local</div>
            </div>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation" data-testid="button-open-navigation"><Menu size={19} /></button>
          <div className="crumb"><strong>COMMAND CENTER</strong> <span style={{ margin: '0 7px', opacity: .45 }}>/</span> {pageName}</div>
          <div className="top-actions">
            <div className="signal"><span className="signal-dot" /> {healthState ?? 'SYSTEM NOMINAL'}</div>
            <Link href="/settings" className="icon-button" aria-label="Open settings" data-testid="link-top-settings"><Settings size={15} /></Link>
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}