import { useMemo, useState, type FormEvent } from 'react';
import { ArrowDownRight, ArrowRight, Check, CirclePlus, Edit3, MoreHorizontal, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { getListItemsQueryKey, useCreateAssistantMessage, useCreateItem, useDeleteItem, useListItems, useUpdateItem, type WorkspaceItem } from '@workspace/api-client-react';
import { MODULE_MAP, MODULES, type ModuleKey } from '@/lib/command-data';
import NotFound from '@/pages/not-found';

const statusOptions: WorkspaceItem['status'][] = ['active', 'queued', 'done', 'paused'];

export default function ModulePage() {
  const params = useParams<{ module?: string }>();
  const [, setLocation] = useLocation();
  const moduleKey = params.module as ModuleKey;
  const meta = MODULE_MAP[moduleKey];
  if (!meta) return <NotFound />;
  return <ModuleView key={moduleKey} moduleKey={moduleKey} meta={meta} setLocation={setLocation} />;
}

function ModuleView({ moduleKey, meta, setLocation }: { moduleKey: ModuleKey; meta: (typeof MODULES)[number]; setLocation: (path: string) => void }) {
  const queryClient = useQueryClient();
  const itemQuery = useListItems({ module: moduleKey }, { query: { queryKey: getListItemsQueryKey({ module: moduleKey }), staleTime: 20_000 } });
  const createItem = useCreateItem();
  const updateItem = useUpdateItem();
  const deleteItem = useDeleteItem();
  const [filter, setFilter] = useState<'all' | WorkspaceItem['status']>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<WorkspaceItem | null>(null);
  const [notice, setNotice] = useState('');
  const items = itemQuery.data ?? [];
  const visibleItems = useMemo(() => filter === 'all' ? items : items.filter((item) => item.status === filter), [filter, items]);
  const counts = useMemo(() => statusOptions.reduce((acc, status) => ({ ...acc, [status]: items.filter((item) => item.status === status).length }), {} as Record<WorkspaceItem['status'], number>), [items]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListItemsQueryKey({ module: moduleKey }) });
    queryClient.invalidateQueries({ queryKey: ['/api/dashboard/summary'] });
  };
  const flash = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 2400); };
  const deleteOne = (item: WorkspaceItem) => {
    if (window.confirm(`Remove “${item.title}” from the room?`)) deleteItem.mutate({ id: item.id }, { onSuccess: () => { invalidate(); flash('Removed from the room.'); } });
  };

  return <div className="module-page page-enter">
    <section className={`module-hero accent-surface-${meta.accent}`}>
      <div className="module-hero-top"><button className="back-link" onClick={() => setLocation('/command-center')} data-testid="button-back-command-center"><ArrowDownRight size={15} /> command center</button><span className={`module-mark accent-${meta.accent}`}>{meta.icon}</span></div>
      <div className="module-heading"><div><p className="eyebrow"><span className="eyebrow-line" /> {meta.eyebrow}</p><h1>{meta.label}<em>.</em></h1><p className="module-lede">{meta.description}</p></div><div className="module-total"><strong>{items.length}</strong><span>items in orbit</span></div></div>
    </section>

    <div className="module-toolbar">
      <div className="filter-tabs" role="tablist" aria-label="Filter items">
        {(['all', ...statusOptions] as const).map((status) => <button className={filter === status ? 'is-selected' : ''} key={status} onClick={() => setFilter(status)} data-testid={`button-filter-${status}`}>{status === 'all' ? 'All items' : status}<b>{status === 'all' ? items.length : counts[status]}</b></button>)}
      </div>
      <button className="button button-primary" onClick={() => { setEditing(null); setShowForm(true); }} data-testid="button-create-item"><CirclePlus size={16} /> New item</button>
    </div>

    {itemQuery.isLoading ? <div className="item-skeletons" data-testid="loading-module-items">{[1, 2, 3].map((n) => <div className="item-skeleton" key={n}><div className="skeleton skeleton-avatar" /><div className="skeleton skeleton-lines" /></div>)}</div> :
      itemQuery.isError ? <div className="error-state compact" data-testid="error-module-items"><div className="error-icon">!</div><h2>Couldn’t reach this shelf.</h2><p>Try the connection again.</p><button className="button button-outline" onClick={() => itemQuery.refetch()} data-testid="button-retry-module"><RefreshCw size={15} /> Retry</button></div> :
      visibleItems.length === 0 ? <div className="module-empty" data-testid="empty-module-items"><div className="empty-grid-mark">{meta.icon}</div><h2>{filter === 'all' ? `No ${meta.label.toLowerCase()} yet.` : `No ${filter} items.`}</h2><p>{filter === 'all' ? 'Give this corner of the room a first signal.' : 'Try another filter or move something into this state.'}</p><button className="button button-primary" onClick={() => { setEditing(null); setShowForm(true); }} data-testid="button-empty-create">Add the first one <ArrowRight size={15} /></button></div> :
      <div className="items-table" data-testid="list-module-items">
        <div className="items-table-head"><span>Item</span><span>Status</span><span>Updated</span><span /></div>
        {visibleItems.map((item) => <ItemRow key={item.id} item={item} onEdit={() => { setEditing(item); setShowForm(true); }} onDelete={() => deleteOne(item)} onStatus={(status) => updateItem.mutate({ id: item.id, data: { status } }, { onSuccess: () => { invalidate(); flash('Status updated.'); } })} />)}
      </div>
    }

    {moduleKey === 'ai-assistant' && <AssistantComposer onCreated={() => flash('Message captured.')} />}
    {showForm && <ItemForm module={moduleKey} item={editing} pending={createItem.isPending || updateItem.isPending} onClose={() => setShowForm(false)} onSave={(payload) => {
      if (editing) updateItem.mutate({ id: editing.id, data: payload }, { onSuccess: () => { setShowForm(false); invalidate(); flash('Item updated.'); } });
      else createItem.mutate({ data: { module: moduleKey, ...payload } }, { onSuccess: () => { setShowForm(false); invalidate(); flash('Added to the room.'); } });
    }} />}
    {notice && <div className="toast-note" data-testid="status-module-notice">{notice}</div>}
  </div>;
}

function ItemRow({ item, onEdit, onDelete, onStatus }: { item: WorkspaceItem; onEdit: () => void; onDelete: () => void; onStatus: (status: WorkspaceItem['status']) => void }) {
  const [menu, setMenu] = useState(false);
  return <div className="item-row" data-testid={`row-workspace-item-${item.id}`}>
    <div className="item-cell-main"><span className={`row-status-dot status-dot-${item.status}`} /><div><strong data-testid={`text-item-title-${item.id}`}>{item.title}</strong><small>{item.detail || 'No detail added yet'}{item.value != null && <span className="row-value"> · ${item.value.toLocaleString()}</span>}</small></div></div>
    <div className="item-status-cell"><button className={`status-pill status-${item.status}`} onClick={() => onStatus(item.status === 'done' ? 'active' : 'done')} data-testid={`button-toggle-status-${item.id}`}><span className="status-dot" />{item.status}<Check size={12} /></button></div>
    <span className="item-updated">{new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(item.updatedAt))}</span>
    <div className="row-actions"><button className="icon-button" onClick={() => setMenu(!menu)} aria-label={`Actions for ${item.title}`} data-testid={`button-item-menu-${item.id}`}><MoreHorizontal size={17} /></button>{menu && <div className="row-menu"><button onClick={onEdit} data-testid={`button-edit-item-${item.id}`}><Edit3 size={14} /> Edit</button><div className="menu-status"><span>Move to</span>{statusOptions.map((status) => <button key={status} onClick={() => { onStatus(status); setMenu(false); }} data-testid={`button-set-${status}-${item.id}`}>{status}</button>)}</div><button className="danger-action" onClick={onDelete} data-testid={`button-delete-item-${item.id}`}><Trash2 size={14} /> Delete</button></div>}</div>
  </div>;
}

function ItemForm({ module, item, pending, onClose, onSave }: { module: ModuleKey; item: WorkspaceItem | null; pending: boolean; onClose: () => void; onSave: (payload: { title: string; detail?: string; status?: WorkspaceItem['status']; value?: number }) => void }) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [detail, setDetail] = useState(item?.detail ?? '');
  const [status, setStatus] = useState<WorkspaceItem['status']>(item?.status ?? 'queued');
  const [value, setValue] = useState(item?.value?.toString() ?? '');
  const save = (event: FormEvent) => { event.preventDefault(); if (!title.trim()) return; onSave({ title: title.trim(), detail: detail.trim() || undefined, status, value: value ? Number(value) : undefined }); };
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="quick-modal item-form" onSubmit={save} aria-labelledby="item-form-title"><div className="modal-head"><div><span className="panel-kicker">{item ? 'Edit item' : 'New signal'} / {module}</span><h2 id="item-form-title">{item ? 'Refine the signal.' : 'Give it a name.'}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close item form" data-testid="button-close-item-form"><X size={17} /></button></div><label htmlFor="item-title">Title</label><input id="item-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What is this about?" autoFocus data-testid="input-item-title" /><label htmlFor="item-detail">Detail <span>(optional)</span></label><textarea id="item-detail" value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="A little context goes a long way." rows={3} data-testid="input-item-detail" /><div className="form-two-col"><div><label htmlFor="item-status">Status</label><select id="item-status" value={status} onChange={(event) => setStatus(event.target.value as WorkspaceItem['status'])} data-testid="select-item-status">{statusOptions.map((option) => <option key={option}>{option}</option>)}</select></div><div><label htmlFor="item-value">Value <span>(optional)</span></label><input id="item-value" type="number" value={value} onChange={(event) => setValue(event.target.value)} placeholder="0" data-testid="input-item-value" /></div></div><button className="button button-primary w-full mt-5" disabled={pending || !title.trim()} type="submit" data-testid="button-save-item">{pending ? 'Saving…' : item ? 'Save changes' : 'Add to the room'} <ArrowRight size={15} /></button></form></div>;
}

function AssistantComposer({ onCreated }: { onCreated: () => void }) {
  const createMessage = useCreateAssistantMessage();
  const [content, setContent] = useState('');
  const [response, setResponse] = useState('');
  const submit = () => { if (!content.trim()) return; createMessage.mutate({ data: { content: content.trim() } }, { onSuccess: (message) => { setResponse(message.response); setContent(''); onCreated(); } }); };
  return <section className="assistant-composer panel" data-testid="assistant-composer"><div><span className="panel-kicker">Thinking partner</span><h2>What’s taking up space?</h2><p>Leave a question here. The response becomes part of the room.</p></div><textarea value={content} onChange={(event) => setContent(event.target.value)} placeholder="I’m thinking about…" rows={3} data-testid="input-assistant-message" /><div className="composer-foot"><span>Private assistant log</span><button className="button button-dark" onClick={submit} disabled={!content.trim() || createMessage.isPending} data-testid="button-send-assistant"><Send size={15} /> {createMessage.isPending ? 'Thinking…' : 'Ask the assistant'}</button></div>{response && <div className="assistant-response" data-testid="text-assistant-response"><span>assistant /</span><p>{response}</p></div>}</section>;
}
