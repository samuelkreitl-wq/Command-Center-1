import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useClerk, useUser } from '@clerk/react';
import { Activity, ArrowUpRight, Command, Menu, Plus, Search, X, Network, Archive, Bitcoin } from 'lucide-react';
import { getHealthCheckQueryKey, useHealthCheck } from '@workspace/api-client-react';
import { MODULES } from '@/lib/command-data';

export function BrandMark() {
  return (
    <span className="brand-mark" aria-label="$3">
      <span>$</span><span>3</span>
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useUser();
  const { signOut } = useClerk();
  const health = useHealthCheck({ query: { queryKey: getHealthCheckQueryKey(), staleTime: 60_000 } });

  const navigate = (path: string) => {
    setMobileOpen(false);
    setLocation(path);
  };

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <aside className={`command-sidebar ${mobileOpen ? 'is-open' : ''}`} data-testid="navigation-sidebar">
        <div className="sidebar-top">
          <Link href="/command-center" className="flex items-center gap-3" data-testid="link-brand-command-center">
            <BrandMark />
            <span className="brand-wordmark">command room</span>
          </Link>
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation" data-testid="button-close-navigation">
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-rule" />
        <div className="sidebar-label">Workspace</div>
        <nav className="sidebar-nav" aria-label="Workspace modules">
          {MODULES.map((module) => {
            const active = location === `/${module.key}` || (module.key === 'command-center' && location === '/');
            return (
              <Link
                key={module.key}
                href={`/${module.key}`}
                className={`sidebar-link ${active ? 'is-active' : ''}`}
                data-testid={`link-module-${module.key}`}
                onClick={() => setMobileOpen(false)}
              >
                <span className={`nav-glyph accent-${module.accent}`}>{module.icon}</span>
                <span>{module.label}</span>
                {active && <span className="active-pip" />}
              </Link>
            );
          })}
          <Link href="/btc15" className={`sidebar-link ${location === '/btc15' ? 'is-active' : ''}`} data-testid="link-btc15-ledger" onClick={() => setMobileOpen(false)}>
            <span className="nav-glyph"><Bitcoin size={15} /></span><span>BTC15 Ledger</span>{location === '/btc15' && <span className="active-pip" />}
          </Link>
        </nav>
        <div className="sidebar-label sidebar-label-tools">System maps</div>
        <nav className="sidebar-nav" aria-label="System maps">
          <Link href="/architecture" className={`sidebar-link ${location === '/architecture' ? 'is-active' : ''}`} data-testid="link-architecture" onClick={() => setMobileOpen(false)}>
            <span className="nav-glyph"><Network size={15} /></span><span>Architecture</span>{location === '/architecture' && <span className="active-pip" />}
          </Link>
          <Link href="/consolidation" className={`sidebar-link ${location === '/consolidation' ? 'is-active' : ''}`} data-testid="link-consolidation" onClick={() => setMobileOpen(false)}>
            <span className="nav-glyph"><Archive size={15} /></span><span>Consolidation</span>{location === '/consolidation' && <span className="active-pip" />}
          </Link>
        </nav>

        <div className="sidebar-bottom">
          <div className="health-line" data-testid="status-api-health">
            <span className={`health-dot ${health.isError ? 'is-error' : health.isLoading ? 'is-loading' : ''}`} />
            <span>{health.isError ? 'Offline mode' : health.isLoading ? 'Checking room' : 'Systems nominal'}</span>
          </div>
          <div className="sidebar-user">
            <div className="initial-avatar">{(user?.firstName?.[0] ?? user?.primaryEmailAddress?.emailAddress?.[0] ?? 'A').toUpperCase()}</div>
            <div>
              <p className="user-name">{user?.firstName ?? user?.primaryEmailAddress?.emailAddress ?? 'Operator'}</p>
              <p className="user-meta">private workspace</p>
            </div>
            <button className="icon-button ml-auto" onClick={() => signOut({ redirectUrl: basePath() })} aria-label="Sign out" data-testid="button-sign-out">
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" data-testid="button-close-overlay" />}

      <main className="shell-main">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation" data-testid="button-open-navigation">
            <Menu size={20} />
          </button>
          <div className="topbar-context">
            <span className="topbar-kicker">Private operations /</span>
            <span className="topbar-current">{location === '/btc15' ? 'BTC15 Ledger' : MODULES.find((m) => location === `/${m.key}`)?.label ?? 'Overview'}</span>
          </div>
          <div className="topbar-actions">
            <button className="search-trigger" onClick={() => navigate('/ai-assistant')} data-testid="button-open-search">
              <Search size={16} />
              <span>Ask the room</span>
              <kbd><Command size={11} /> K</kbd>
            </button>
            <button className="icon-button topbar-plus" onClick={() => navigate('/projects')} aria-label="Add project" data-testid="button-quick-add">
              <Plus size={19} />
            </button>
            <div className="topbar-status" data-testid="status-date">
              <Activity size={14} />
              <span>{new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span>
            </div>
          </div>
        </header>
        <div className="shell-content">{children}</div>
      </main>
    </div>
  );
}

function basePath() {
  return import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
}
