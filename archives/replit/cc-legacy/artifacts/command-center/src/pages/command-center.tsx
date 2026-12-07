import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, ChevronRight, CircleDollarSign, Clock3, Plus, RefreshCw, Sparkles, Target, TrendingUp } from 'lucide-react';
import { Link } from 'wouter';
import { useCreateItem, useGetDashboardSummary, useListItems, getListItemsQueryKey, type Module, type WorkspaceItem } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { MODULE_MAP, MODULES, QUICK_ACTIONS } from '@/lib/command-data';

function LoadingOverview() {
  return <div className="loading-overview" data-testid="loading-dashboard"><div className="skeleton skeleton-title" /><div className="skeleton-grid"><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /></div><div className="skeleton skeleton-block" /></div>;
}

function StatusPill({ status }: { status: WorkspaceItem['status'] }) {
  return <span className={`status-pill status-${status}`} data-testid={`status-item-${status}`}><span className="status-dot" />{status}</span>;
}

export default function CommandCenterPage() {
  const summaryQuery = useGetDashboardSummary();
  const recentQuery = useListItems(undefined, { query: { queryKey: getListItemsQueryKey(), staleTime: 30_000 } });
  const queryClient = useQueryClient();
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const summary = summaryQuery.data;
  const recent = summary?.recentItems ?? recentQuery.data ?? [];
  const spotlight = useMemo(() => recent.slice(0, 4), [recent]);

  if (summaryQuery.isLoading) return <LoadingOverview />;
  if (summaryQuery.isError) {
    return <div className="error-state" data-testid="error-dashboard"><div className="error-icon">!</div><h2>The room is quiet right now.</h2><p>We couldn’t load your overview. Your workspace is still safe.</p><button className="button button-primary" onClick={() => summaryQuery.refetch()} data-testid="button-retry-dashboard"><RefreshCw size={15} /> Try again</button></div>;
  }

  const activeCount = summary?.activeCount ?? 0;
  const queuedCount = summary?.queuedCount ?? 0;
  const completedCount = summary?.completedCount ?? 0;
  const moneyValue = summary?.moneyValue ?? 0;
  const moduleCounts = summary?.moduleCounts ?? [];

  return (
    <div className="overview-page page-enter">
      <section className="overview-hero">
        <div>
          <p className="eyebrow"><span className="eyebrow-line" /> Wednesday, {new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(new Date())}</p>
          <h1>Good morning,<br /><em>Alex.</em></h1>
          <p className="overview-lede">Here’s the shape of your attention today.</p>
        </div>
        <div className="hero-signal" data-testid="text-daily-signal">
          <div className="signal-orbit"><span /><span /><span /></div>
          <p>Daily signal</p>
          <strong>{activeCount + queuedCount} open loops</strong>
          <small>{queuedCount > 0 ? `${queuedCount} waiting for a move` : 'Clear runway ahead'}</small>
        </div>
      </section>

      <section className="metrics-row" aria-label="Workspace metrics">
        <div className="metric-card metric-featured" data-testid="metric-active">
          <div className="metric-top"><span>In motion</span><Target size={16} /></div>
          <strong>{activeCount}</strong><small>active items</small>
          <div className="metric-rail"><span style={{ width: `${Math.min(activeCount * 8 + 18, 100)}%` }} /></div>
        </div>
        <div className="metric-card" data-testid="metric-queued">
          <div className="metric-top"><span>On deck</span><Clock3 size={16} /></div>
          <strong>{queuedCount}</strong><small>queued for attention</small>
          <div className="metric-foot"><span className="metric-accent amber" />Needs a decision</div>
        </div>
        <div className="metric-card" data-testid="metric-completed">
          <div className="metric-top"><span>Closed loop</span><CheckCircle2 size={16} /></div>
          <strong>{completedCount}</strong><small>completed this cycle</small>
          <div className="metric-foot"><TrendingUp size={14} /> Building momentum</div>
        </div>
        <div className="metric-card metric-money" data-testid="metric-money">
          <div className="metric-top"><span>Money in view</span><CircleDollarSign size={16} /></div>
          <strong>${moneyValue.toLocaleString()}</strong><small>tracked value</small>
          <div className="metric-foot"><span className="metric-accent green" /> across money + BTC15</div>
        </div>
      </section>

      <div className="overview-grid">
        <section className="panel attention-panel">
          <div className="panel-heading"><div><span className="panel-kicker">Start here</span><h2>Attention queue</h2></div><button className="text-action" onClick={() => setShowQuickAdd(true)} data-testid="button-add-attention"><Plus size={15} /> Add item</button></div>
          {spotlight.length === 0 ? (
            <div className="empty-state" data-testid="empty-attention"><div className="empty-mark"><Sparkles size={18} /></div><h3>Nothing asking for you.</h3><p>That’s rare. Capture a thought or take the win.</p><button className="quiet-link" onClick={() => setShowQuickAdd(true)} data-testid="button-empty-add">Capture something <ArrowRight size={14} /></button></div>
          ) : (
            <div className="attention-list">
              {spotlight.map((item, index) => {
                const meta = MODULE_MAP[item.module];
                return <Link href={`/${item.module}`} className="attention-item" key={item.id} data-testid={`row-attention-${item.id}`}>
                  <span className={`attention-index ${index === 0 ? 'is-hot' : ''}`}>{String(index + 1).padStart(2, '0')}</span>
                  <span className="attention-main"><span className={`item-module accent-${meta.accent}`}>{meta.label}</span><strong>{item.title}</strong><small>{item.detail || 'No detail added yet'}</small></span>
                  <StatusPill status={item.status} /><ChevronRight size={16} className="attention-arrow" />
                </Link>;
              })}
            </div>
          )}
        </section>

        <section className="panel pulse-panel">
          <div className="panel-heading"><div><span className="panel-kicker">Workspace pulse</span><h2>Where energy lives</h2></div><span className="pulse-date">LIVE</span></div>
          <div className="pulse-list">
            {MODULES.filter((module) => module.key !== 'command-center').slice(0, 7).map((module) => {
              const count = moduleCounts.find((entry) => entry.module === module.key)?.count ?? 0;
              return <Link href={`/${module.key}`} className="pulse-item" key={module.key} data-testid={`row-pulse-${module.key}`}><span className={`pulse-glyph accent-${module.accent}`}>{module.icon}</span><span>{module.label}</span><span className="pulse-bar"><i style={{ width: `${Math.min(Math.max(count * 12, 5), 100)}%` }} /></span><b>{count}</b></Link>;
            })}
          </div>
          <Link href="/projects" className="panel-footer-link" data-testid="link-explore-workspace">Explore the workspace <ArrowRight size={15} /></Link>
        </section>
      </div>

      <section className="command-banner">
        <div className="banner-symbol"><Sparkles size={20} /></div>
        <div><span className="panel-kicker">Operator’s note</span><h3>Keep the room honest.</h3><p>Capture the thing you’re avoiding. Name the next move. Then close one loop before lunch.</p></div>
        <Link href="/ai-assistant" className="button button-dark" data-testid="button-talk-assistant">Talk to assistant <ArrowRight size={15} /></Link>
      </section>

      {showQuickAdd && <QuickAdd onClose={() => setShowQuickAdd(false)} onCreated={() => { setShowQuickAdd(false); setRefreshed(true); queryClient.invalidateQueries({ queryKey: getListItemsQueryKey() }); queryClient.invalidateQueries({ queryKey: ['/api/dashboard/summary'] }); setTimeout(() => setRefreshed(false), 2200); }} />}
      {refreshed && <div className="toast-note" data-testid="status-item-created">Item added to the room.</div>}
    </div>
  );
}

function QuickAdd({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const createItem = useCreateItem();
  const [title, setTitle] = useState('');
  const [module, setModule] = useState('projects');
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="quick-modal" role="dialog" aria-modal="true" aria-labelledby="quick-add-title">
      <div className="modal-head"><div><span className="panel-kicker">Quick capture</span><h2 id="quick-add-title">Put it somewhere.</h2></div><button className="icon-button" onClick={onClose} aria-label="Close quick capture" data-testid="button-close-quick-add">×</button></div>
      <label htmlFor="quick-title">What needs a place?</label>
      <input id="quick-title" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="A clear, human title" data-testid="input-quick-title" />
      <label htmlFor="quick-module">File it under</label>
      <select id="quick-module" value={module} onChange={(event) => setModule(event.target.value)} data-testid="select-quick-module">{MODULES.filter((item) => item.key !== 'command-center').map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select>
      <button className="button button-primary w-full mt-5" disabled={!title.trim() || createItem.isPending} onClick={() => createItem.mutate({ data: { title: title.trim(), module: module as Module, status: 'queued' } }, { onSuccess: onCreated })} data-testid="button-submit-quick-add">{createItem.isPending ? 'Saving to room…' : 'Add to command room'} <ArrowRight size={15} /></button>
    </div>
  </div>;
}
