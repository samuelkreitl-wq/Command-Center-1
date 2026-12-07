import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowUpRight, FolderSearch, Github, Search, ShieldCheck } from 'lucide-react';
import {
  getListConsolidationSourcesQueryKey,
  useDiscoverGitHubSources,
  useDiscoverWorkspaceSources,
  useListConsolidationSources,
  useUpdateConsolidationSource,
  type ConsolidationSource,
} from '@workspace/api-client-react';

const statusOptions = ['discovered', 'auditing', 'mapped', 'parked'] as const;
const targetAreas = ['Architecture', 'Projects', 'Research', 'Files', 'Operations', 'Memory', 'Other'];

function readableDate(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function SourceRow({ source }: { source: ConsolidationSource }) {
  const client = useQueryClient();
  const updateSource = useUpdateConsolidationSource();
  const [notes, setNotes] = useState(source.auditNotes ?? '');
  const [targetArea, setTargetArea] = useState(source.targetArea ?? '');
  const [saved, setSaved] = useState(false);
  const save = (fields: { auditStatus?: typeof statusOptions[number]; targetArea?: string; auditNotes?: string }) => {
    setSaved(false);
    updateSource.mutate({ id: source.id, data: fields }, {
      onSuccess: () => {
        void client.invalidateQueries({ queryKey: getListConsolidationSourcesQueryKey() });
        setSaved(true);
      },
    });
  };
  return <article className="matrix-source-card" data-testid={`source-card-${source.id}`}>
    <div className="matrix-source-head">
      <span className="matrix-source-type">{source.sourceType === 'github' ? <Github size={14} /> : <FolderSearch size={14} />}{source.sourceType}</span>
      <label className={`matrix-audit-status status-${source.auditStatus}`}>
        <span>Audit state</span>
        <select value={source.auditStatus} onChange={(e) => save({ auditStatus: e.target.value as typeof statusOptions[number] })} data-testid={`select-audit-status-${source.id}`} aria-label={`Audit state for ${source.name}`}>
          {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
      </label>
    </div>
    <div className="matrix-source-title-row"><div><h3>{source.name}</h3><p>{source.description || 'No source description provided.'}</p></div><span className="matrix-source-id">SRC / {source.id.toString().padStart(3, '0')}</span></div>
    <div className="matrix-source-meta">
      {source.url ? <a href={source.url} target="_blank" rel="noreferrer" data-testid={`source-url-${source.id}`}>{source.url}<ArrowUpRight size={12} /></a> : <span className="matrix-no-url">No source URL</span>}
      {source.sourceType === 'github' && <span>BRANCH <b>{source.defaultBranch || 'Not reported'}</b></span>}
      <span>{source.isPrivate ? 'PRIVATE' : 'PUBLIC'}</span>
      {source.isArchived && <span className="matrix-archived"><Archive size={11} /> ARCHIVED</span>}
    </div>
    <div className="matrix-source-controls">
      <label>Target area
        <select value={targetArea} onChange={(e) => setTargetArea(e.target.value)} data-testid={`select-target-area-${source.id}`}>
          <option value="">Not mapped</option>{targetAreas.map((area) => <option key={area} value={area}>{area}</option>)}
        </select>
      </label>
        <label className="matrix-notes-field">Audit notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} rows={2} placeholder="What is this source for? What should stay separate?" data-testid={`input-audit-notes-${source.id}`} /></label>
      <button className="matrix-action-button matrix-save-source" disabled={updateSource.isPending || (!targetArea && !notes.trim())} onClick={() => save({ targetArea, auditNotes: notes })} data-testid={`button-save-source-${source.id}`}>
        {updateSource.isPending ? 'Saving…' : saved ? 'Saved' : 'Save mapping'}
      </button>
    </div>
    <div className="matrix-source-foot"><span>LAST SEEN {readableDate(source.lastSeenAt)}</span><span>Mapping is a note only. Source data remains where it is.</span></div>
    {updateSource.isError && <p className="matrix-error" role="alert" data-testid={`error-source-${source.id}`}>Update failed. Your source remains unchanged.</p>}
  </article>;
}

export default function ConsolidationPage() {
  const queryClient = useQueryClient();
  const sources = useListConsolidationSources();
  const discoverWorkspace = useDiscoverWorkspaceSources();
  const discoverGitHub = useDiscoverGitHubSources();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [discoveryError, setDiscoveryError] = useState('');
  const visibleSources = useMemo(() => (sources.data ?? []).filter((source) => {
    const matchesSearch = `${source.name} ${source.description ?? ''} ${source.externalId} ${source.url ?? ''}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (filter === 'all' || source.auditStatus === filter);
  }), [sources.data, search, filter]);
  const discover = (kind: 'workspace' | 'github') => {
    setDiscoveryError('');
    const mutation = kind === 'workspace' ? discoverWorkspace : discoverGitHub;
    mutation.mutate(undefined, {
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: getListConsolidationSourcesQueryKey() }),
      onError: () => setDiscoveryError(`${kind === 'github' ? 'GitHub' : 'Workspace'} discovery failed. Existing source records were not changed.`),
    });
  };
  const discovering = discoverWorkspace.isPending || discoverGitHub.isPending;

  return <div className="matrix-page" data-testid="page-consolidation">
    <header className="matrix-page-heading">
      <div><div className="eyebrow"><span className="eyebrow-line" /> PROVENANCE / 02</div><h1>Source <em>consolidation</em></h1>
      <p>Inventory first. Map carefully. Leave originals untouched.</p></div>
      <div className="matrix-heading-stamp"><ShieldCheck size={14} /> READ-ONLY DISCOVERY</div>
    </header>
    <div className="matrix-safety-banner"><ShieldCheck size={17} /><p><strong>Safe by design.</strong> Discovery reads source metadata only. Mapping records an audit decision; it does not move, import, overwrite, or delete source data.</p></div>
    <section className="matrix-discovery-bar">
      <div><span className="panel-kicker">DISCOVERY SOURCES</span><strong>Scan available inventories</strong><small>New and existing records are reconciled by the API.</small></div>
      <div className="matrix-discovery-actions">
        <button className="matrix-action-button" disabled={discovering} onClick={() => discover('workspace')} data-testid="button-discover-workspace"><FolderSearch size={14} />{discoverWorkspace.isPending ? 'Scanning…' : 'Discover workspace'}</button>
        <button className="matrix-action-button matrix-action-secondary" disabled={discovering} onClick={() => discover('github')} data-testid="button-discover-github"><Github size={14} />{discoverGitHub.isPending ? 'Scanning…' : 'Discover GitHub'}</button>
      </div>
    </section>
    {discoveryError && <p className="matrix-error" role="alert" data-testid="error-discovery">{discoveryError}</p>}
    {discoverWorkspace.isError && !discoveryError && <p className="matrix-error" role="alert">Workspace discovery could not complete.</p>}
    {discoverGitHub.isError && !discoveryError && <p className="matrix-error" role="alert">GitHub discovery could not complete.</p>}
    <div className="matrix-inventory-toolbar">
      <div className="matrix-inventory-title"><div><span className="panel-kicker">SOURCE INVENTORY</span><h2>Discovered records</h2></div><span className="matrix-count" data-testid="text-source-count">{sources.data?.length ?? 0} TOTAL</span></div>
      <div className="matrix-inventory-filters">
        <label className="matrix-search"><Search size={14} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, URL, description…" data-testid="input-source-search" aria-label="Search sources" /></label>
        <label className="matrix-filter-select"><span>Audit state</span><select value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="select-source-filter"><option value="all">All states</option>{statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
      </div>
    </div>
    {sources.isLoading ? <div className="matrix-source-skeletons" data-testid="loading-sources">{[1, 2, 3].map((n) => <div className="matrix-skeleton" key={n} />)}</div>
      : sources.isError ? <div className="matrix-empty matrix-inventory-empty" data-testid="error-sources">Source inventory unavailable. <button onClick={() => void sources.refetch()} data-testid="button-retry-sources">Retry</button></div>
        : visibleSources.length ? <div className="matrix-source-list">{visibleSources.map((source) => <SourceRow key={source.id} source={source} />)}</div>
          : <div className="matrix-empty matrix-inventory-empty" data-testid="empty-sources">{sources.data?.length ? 'No sources match this search.' : 'No sources discovered yet. Choose an inventory to begin a read-only scan.'}</div>}
  </div>;
}
