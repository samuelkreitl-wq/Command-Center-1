import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Activity, Brain, Check, CircleDot, Cpu, Database, Network, Plus, Radio, ShieldCheck } from 'lucide-react';
import {
  getListActivityEventsQueryKey,
  getListMemoryRecordsQueryKey,
  useCreateMemoryRecord,
  useListActivityEvents,
  useListMemoryRecords,
  type ActivityEvent,
  type MemoryRecord,
} from '@workspace/api-client-react';

const roles = [
  { name: 'S3', role: 'Root / source', detail: 'The owner-controlled origin and source of truth.', mark: '01' },
  { name: 'Fonzie', role: 'Creative intelligence', detail: 'Exploration, synthesis, and creative direction.', mark: '02' },
  { name: 'Alfonzo', role: 'Architecture / orchestration', detail: 'System structure, routing, and coordination.', mark: '03' },
  { name: 'Sofia', role: 'Operating / execution layer', detail: 'The practical layer that keeps work moving.', mark: '04' },
];

const capabilities = [
  { name: 'API Hub', state: 'Connected', detail: 'Backs the current app API.' },
  { name: 'Browser', state: 'Records only', detail: 'Saved workspace records; no interactive browser automation.' },
  { name: 'Desktop workspace', state: 'Not connected', detail: 'No desktop session is wired to this environment.' },
  { name: 'Terminal', state: 'Not exposed', detail: 'Web-triggered shell execution is not available.' },
  { name: 'AI Hub', state: 'Capture only', detail: 'Messages are captured until an AI adapter is configured.' },
  { name: 'AI Fetcher', state: 'No adapters', detail: 'No data-source adapters are configured yet.' },
  { name: 'GitHub', state: 'Read only', detail: 'Authenticated Replit connector provides repository inventory.' },
  { name: 'Superhuman Mail', state: 'Agent/MCP only', detail: 'Connected to agent/MCP; not callable from app server runtime.' },
];

const providers = ['OpenAI / ChatGPT', 'Claude', 'Gemini', 'Grok', 'Future provider slot'];

function stamp(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function MemoryCard({ record }: { record: MemoryRecord }) {
  const isWebReference = /^https?:\/\//i.test(record.sourceReference ?? '');
  return <article className="matrix-memory-record" data-testid={`memory-record-${record.id}`}>
    <div className="matrix-record-top"><span>{record.domain || 'General'}</span><time>{stamp(record.createdAt)}</time></div>
    <h3>{record.subject}</h3><p>{record.content}</p>
    {record.sourceReference && (isWebReference
      ? <a href={record.sourceReference} target="_blank" rel="noreferrer" data-testid={`memory-source-${record.id}`}>{record.sourceReference}</a>
      : <span className="matrix-memory-source" data-testid={`memory-source-${record.id}`}>{record.sourceReference}</span>)}
  </article>;
}

function ActivityRow({ event }: { event: ActivityEvent }) {
  return <div className="matrix-activity-row" data-testid={`activity-event-${event.id}`}>
    <span className="matrix-activity-mark"><Activity size={13} /></span>
    <div className="matrix-activity-copy"><strong>{event.summary}</strong><small>{event.eventType} / {event.entityType}{event.entityId ? ` / ${event.entityId}` : ''}</small></div>
    <time>{stamp(event.createdAt)}</time>
  </div>;
}

export default function ArchitecturePage() {
  const queryClient = useQueryClient();
  const memories = useListMemoryRecords();
  const events = useListActivityEvents();
  const createMemory = useCreateMemoryRecord();
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [domain, setDomain] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const submitMemory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!subject.trim() || !content.trim()) return;
    createMemory.mutate({ data: {
      subject: subject.trim(), content: content.trim(),
      ...(domain.trim() ? { domain: domain.trim() } : {}),
      ...(sourceReference.trim() ? { sourceReference: sourceReference.trim() } : {}),
    } }, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListMemoryRecordsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListActivityEventsQueryKey() });
        setSubject(''); setContent(''); setDomain(''); setSourceReference('');
      },
    });
  };

  return <div className="matrix-page" data-testid="page-architecture">
    <header className="matrix-page-heading">
      <div><div className="eyebrow"><span className="eyebrow-line" /> SYSTEM BLUEPRINT / 01</div><h1>Architecture <em>map</em></h1>
      <p>One private operating environment. Useful with or without a model.</p></div>
      <div className="matrix-heading-stamp"><span className="matrix-live-dot" /> USER-OWNED / PERSISTENT</div>
    </header>

    <section className="matrix-foundations" aria-label="Foundational systems">
      <div className="matrix-foundation"><Database size={18} /><div><strong>Persistent memory</strong><span>Durable, user-owned records</span></div><Check size={16} /></div>
      <div className="matrix-foundation"><Radio size={18} /><div><strong>Append-only activity log</strong><span>Work leaves a trace; history is not rewritten</span></div><Check size={16} /></div>
      <div className="matrix-foundation matrix-foundation-note"><ShieldCheck size={18} /><p>AI is optional. Web app, inventory, and memory workflows continue without a model.</p></div>
    </section>

    <section className="matrix-section">
      <div className="matrix-section-heading"><div><span className="panel-kicker">01 / FRACTAL ROLES</span><h2>Clear responsibility. No hidden layer.</h2></div><Network size={18} /></div>
      <div className="matrix-role-grid">{roles.map((role) => <article className="matrix-role" key={role.name} data-testid={`role-${role.name.toLowerCase()}`}>
        <span className="matrix-role-index">{role.mark}</span><h3>{role.name}</h3><strong>{role.role}</strong><p>{role.detail}</p>
      </article>)}</div>
    </section>

    <section className="matrix-section">
      <div className="matrix-section-heading"><div><span className="panel-kicker">02 / CAPABILITY REGISTRY</span><h2>What is actually wired</h2></div><span className="matrix-count">{capabilities.length} SURFACES</span></div>
      <div className="matrix-capability-list">{capabilities.map((capability) => <article className="matrix-capability" key={capability.name} data-testid={`capability-${capability.name.toLowerCase().replaceAll(' ', '-')}`}>
        <span className={`matrix-state-dot ${capability.state === 'Connected' || capability.state === 'Read only' ? 'is-ready' : ''}`} />
        <div className="matrix-capability-main"><strong>{capability.name}</strong><p>{capability.detail}</p></div><span className="matrix-state">{capability.state}</span>
      </article>)}</div>
      <div className="matrix-provider-band"><div className="matrix-provider-label"><Cpu size={16} /><div><strong>Pluggable intelligence</strong><small>Adapter slots are intentionally unconfigured</small></div></div>
        <div className="matrix-provider-list">{providers.map((provider) => <span key={provider} data-testid={`provider-${provider.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`}><CircleDot size={11} />{provider}<small>UNCONFIGURED</small></span>)}</div>
      </div>
    </section>

    <section className="matrix-data-grid">
      <div className="matrix-section matrix-memory-section">
        <div className="matrix-section-heading"><div><span className="panel-kicker">03 / DURABLE MEMORY</span><h2>Keep what matters.</h2></div><Brain size={18} /></div>
        <form className="matrix-memory-form" onSubmit={submitMemory} data-testid="form-create-memory">
          <div className="matrix-form-pair">
            <label>Subject<input value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={180} placeholder="A useful fact to retain" data-testid="input-memory-subject" /></label>
            <label>Domain<input value={domain} onChange={(e) => setDomain(e.target.value)} maxLength={80} placeholder="e.g. operating principles" data-testid="input-memory-domain" /></label>
          </div>
          <label>Memory<textarea value={content} onChange={(e) => setContent(e.target.value)} required maxLength={10000} rows={3} placeholder="Record a durable note for this workspace." data-testid="input-memory-content" /></label>
          <label>Source reference <span className="matrix-optional">OPTIONAL</span><input value={sourceReference} onChange={(e) => setSourceReference(e.target.value)} maxLength={1000} placeholder="URL or provenance reference" data-testid="input-memory-source" /></label>
          {createMemory.isError && <p className="matrix-error" role="alert" data-testid="error-create-memory">Could not save this memory. Retry when the API is available.</p>}
          <button className="matrix-action-button" type="submit" disabled={createMemory.isPending || !subject.trim() || !content.trim()} data-testid="button-save-memory"><Plus size={14} />{createMemory.isPending ? 'Saving record…' : 'Save durable memory'}</button>
        </form>
        <div className="matrix-record-list">
          {memories.isLoading ? <div className="matrix-loading" data-testid="loading-memory">Loading durable records…</div>
            : memories.isError ? <div className="matrix-error-state" data-testid="error-memory">Memory records unavailable. <button onClick={() => void memories.refetch()} data-testid="button-retry-memory">Retry</button></div>
              : memories.data?.length ? memories.data.map((record) => <MemoryCard key={record.id} record={record} />)
                : <div className="matrix-empty" data-testid="empty-memory">No durable notes yet. Add the first record above.</div>}
        </div>
      </div>
      <div className="matrix-section matrix-activity-section">
        <div className="matrix-section-heading"><div><span className="panel-kicker">04 / APPEND-ONLY LOG</span><h2>Recent activity</h2></div><Activity size={18} /></div>
        <div className="matrix-activity-list">
          {events.isLoading ? <div className="matrix-loading" data-testid="loading-activity">Loading activity…</div>
            : events.isError ? <div className="matrix-error-state" data-testid="error-activity">Activity log unavailable. <button onClick={() => void events.refetch()} data-testid="button-retry-activity">Retry</button></div>
              : events.data?.length ? events.data.slice(0, 14).map((event) => <ActivityRow key={event.id} event={event} />)
                : <div className="matrix-empty" data-testid="empty-activity">No activity recorded yet.</div>}
        </div>
      </div>
    </section>
  </div>;
}
