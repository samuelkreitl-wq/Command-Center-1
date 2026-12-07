import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity, AlertTriangle, ArrowRight, Check, ChevronDown, ChevronUp,
  CircleDot, Clock3, Database, FileJson2, RefreshCw, ShieldCheck, SlidersHorizontal,
  WalletCards, X,
} from 'lucide-react';
import {
  getGetBtc15LedgerQueryKey,
  useCreateBtc15Decision,
  useGetBtc15Ledger,
  useIngestBtc15Settlement,
  useRecordBtc15Execution,
  useRecordBtc15HardStop,
  useRecordBtc15Risk,
  type Btc15DecisionInput,
  type Btc15LedgerEvent,
  type Btc15Trade,
} from '@workspace/api-client-react';

type ActionKind = 'decision' | 'execution' | 'hard-stop' | 'risk' | 'settlement';

const money = (cents: number | null | undefined) =>
  cents == null ? '—' : `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;
const stamp = (value: string | null | undefined) =>
  value ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(value)) : 'Not recorded';
const newEventId = () => `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function Btc15LedgerPage() {
  const client = useQueryClient();
  const ledger = useGetBtc15Ledger({
    query: {
      queryKey: getGetBtc15LedgerQueryKey(),
      staleTime: 12_000,
      refetchInterval: 30_000,
      refetchIntervalInBackground: true,
    },
  });
  const createDecision = useCreateBtc15Decision();
  const recordExecution = useRecordBtc15Execution();
  const recordHardStop = useRecordBtc15HardStop();
  const recordRisk = useRecordBtc15Risk();
  const ingestSettlement = useIngestBtc15Settlement();
  const [action, setAction] = useState<ActionKind | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'settled'>('all');
  const snapshot = ledger.data;
  const trades = snapshot?.trades ?? [];
  const events = snapshot?.events ?? [];
  const selectedTrade = trades.find((trade) => trade.tradeId === selectedTradeId) ?? trades[0];
  const visibleTrades = useMemo(() => filter === 'all' ? trades : trades.filter((trade) => filter === 'settled' ? trade.state === 'settled' : trade.state !== 'settled'), [filter, trades]);
  const pending = createDecision.isPending || recordExecution.isPending || recordHardStop.isPending || recordRisk.isPending || ingestSettlement.isPending;
  const invalidate = (message: string) => {
    client.invalidateQueries({ queryKey: getGetBtc15LedgerQueryKey() });
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3600);
  };
  const chooseAction = (next: ActionKind) => {
    setSelectedTradeId(selectedTrade?.tradeId ?? '');
    setAction(next);
  };
  const saveDecision = (data: Btc15DecisionInput) => createDecision.mutate({ data }, {
    onSuccess: () => { invalidate('Decision evaluated and appended to the ledger.'); setAction(null); },
  });

  return <main className="btc-ledger page-enter" data-testid="page-btc15-ledger">
    <header className="btc-ledger-head">
      <div className="btc-ledger-overline"><span className="btc-ledger-mark">15</span><span>Private operating room <i>/</i> KXBTC15M</span></div>
      <div className="btc-head-grid">
        <div>
          <p className="btc-eyebrow"><span className="btc-live-mark" /> Deterministic record / no AI in the money path</p>
          <h1>BTC15 <em>ledger</em></h1>
          <p className="btc-lede">Decisions, paper executions, risk stops, and settlement evidence. Every record keeps its source.</p>
        </div>
        <div className="btc-paper-stamp"><WalletCards size={17} /><span><b>Paper only</b><small>No live orders are placed</small></span></div>
      </div>
      <div className="btc-ledger-actions">
        <span className="btc-auto-note"><Activity size={14} /> Public Kalshi settlement poller runs automatically</span>
        <button className="btc-refresh" onClick={() => ledger.refetch()} disabled={ledger.isFetching} data-testid="button-refresh-btc15"><RefreshCw size={14} className={ledger.isFetching ? 'btc-spinning' : ''} /> Refresh ledger</button>
      </div>
    </header>

    {notice && <div className="btc-notice" role="status" data-testid="status-btc15-notice"><Check size={15} />{notice}</div>}

    {ledger.isLoading ? <div className="btc-skeleton-wrap" data-testid="loading-btc15-ledger">
      <div className="btc-skeleton btc-skeleton-banner" /><div className="btc-skeleton-grid">{[0, 1, 2, 3].map((i) => <div className="btc-skeleton" key={i} />)}</div><div className="btc-skeleton btc-skeleton-table" />
    </div> : ledger.isError ? <section className="btc-state-card" data-testid="error-btc15-ledger">
      <div className="btc-state-icon"><AlertTriangle size={21} /></div><p className="btc-state-kicker">Ledger unavailable</p><h2>Could not read the record.</h2><p>Check the connection, then retry. No local or sample records are shown.</p>
      <button className="btc-button btc-button-dark" onClick={() => ledger.refetch()} data-testid="button-retry-btc15"><RefreshCw size={14} /> Try again</button>
    </section> : snapshot && <>
      <section className={`btc-stop-banner ${snapshot.hardStop.active ? 'is-stopped' : ''}`} data-testid="status-btc15-hard-stop">
        <div className="btc-stop-icon">{snapshot.hardStop.active ? <AlertTriangle size={17} /> : <ShieldCheck size={17} />}</div>
        <div className="btc-stop-copy"><span className="btc-label">System risk gate</span><strong>{snapshot.hardStop.active ? 'Hard stop active' : 'No active hard stop'}</strong><small>{snapshot.hardStop.reason || 'No active stop reason recorded.'}{snapshot.hardStop.until ? ` · Until ${stamp(snapshot.hardStop.until)}` : ''}</small></div>
        <div className="btc-stop-side"><span>{snapshot.hardStop.active ? 'PAUSED' : 'CLEAR'}</span><small>API state</small></div>
      </section>

      <section className="btc-scoreline" aria-label="Evidence completeness" data-testid="panel-btc15-evidence">
        <div className="btc-score-main"><span className="btc-label">Evidence completeness</span><div className="btc-score-value"><strong data-testid="text-btc15-settled-count">{snapshot.evidence.settledMarkets}</strong><span>/ {snapshot.evidence.target} settled markets</span></div><div className="btc-progress"><span style={{ width: `${Math.min(100, snapshot.evidence.target > 0 ? snapshot.evidence.settledMarkets / snapshot.evidence.target * 100 : 0)}%` }} /></div><small data-testid="text-btc15-evidence-reason">{snapshot.evidence.reason}</small></div>
        <div className="btc-score-stat"><span className="btc-label">Win rate</span><strong data-testid="text-btc15-win-rate">{snapshot.evidence.winRate}</strong><small>{snapshot.evidence.wins} wins / {snapshot.evidence.pendingMarkets} pending</small></div>
        <div className={`btc-evidence-badge ${snapshot.evidence.complete ? 'is-complete' : ''}`} data-testid="status-btc15-evidence-complete"><span>{snapshot.evidence.complete ? 'COMPLETE' : 'IN PROGRESS'}</span><small>{snapshot.evidence.complete ? 'Target reached' : `${Math.max(0, snapshot.evidence.target - snapshot.evidence.settledMarkets)} to target`}</small></div>
      </section>

      <section className="btc-action-strip" aria-label="Ledger actions">
        <div><span className="btc-label">Record an event</span><small>Append a source-attributed record</small></div>
        <div className="btc-action-buttons">
          <button onClick={() => chooseAction('decision')} data-testid="button-new-btc15-decision"><CircleDot size={15} /> Decision</button>
          <button onClick={() => chooseAction('execution')} data-testid="button-record-btc15-execution"><WalletCards size={15} /> Paper execution</button>
          <button onClick={() => chooseAction('hard-stop')} data-testid="button-record-btc15-hard-stop"><AlertTriangle size={15} /> Hard stop</button>
          <button onClick={() => chooseAction('risk')} data-testid="button-update-btc15-risk"><SlidersHorizontal size={15} /> Max adverse</button>
          <button onClick={() => chooseAction('settlement')} data-testid="button-ingest-btc15-settlement"><Database size={15} /> Settlement</button>
        </div>
      </section>

      {trades.length === 0 && events.length === 0 ? <section className="btc-state-card btc-empty-ledger" data-testid="empty-btc15-ledger">
        <div className="btc-state-icon"><Database size={21} /></div><p className="btc-state-kicker">No records yet</p><h2>Start with a decision.</h2><p>The ledger displays only records returned by the API. Create a deterministic decision to establish the first trade identity.</p>
        <button className="btc-button btc-button-accent" onClick={() => chooseAction('decision')} data-testid="button-empty-btc15-decision">Record first decision <ArrowRight size={14} /></button>
      </section> : <div className="btc-content-grid">
        <section className="btc-trades-panel" data-testid="list-btc15-trades">
          <div className="btc-panel-head"><div><span className="btc-label">Trade identities</span><h2>Execution ledger <span>{trades.length.toString().padStart(2, '0')}</span></h2></div><div className="btc-filter-tabs">
            {(['all', 'open', 'settled'] as const).map((item) => <button className={filter === item ? 'active' : ''} key={item} onClick={() => setFilter(item)} data-testid={`button-filter-btc15-${item}`}>{item}</button>)}
          </div></div>
          {visibleTrades.length === 0 ? <div className="btc-inline-empty" data-testid="empty-btc15-filter">No {filter} trade records.</div> : <div className="btc-trade-list">{visibleTrades.map((trade) => <TradeRow key={trade.id} trade={trade} selected={trade.tradeId === selectedTrade?.tradeId} onSelect={() => setSelectedTradeId(trade.tradeId)} />)}</div>}
          <p className="btc-panel-foot">Values are returned by the ledger API. No inferred or simulated records.</p>
        </section>

        <TradeDetail trade={selectedTrade} events={events.filter((event) => event.tradeId === selectedTrade?.tradeId)} />
      </div>}

      <EventsPanel events={events} />
    </>}

    {action && <ActionDialog action={action} trades={trades} initialTrade={selectedTrade} busy={pending} onClose={() => setAction(null)}
      onDecision={saveDecision}
      onExecution={(tradeId, data) => recordExecution.mutate({ tradeId, data }, { onSuccess: () => { invalidate('Paper execution recorded.'); setAction(null); } })}
      onHardStop={(tradeId, data) => recordHardStop.mutate({ tradeId, data }, { onSuccess: () => { invalidate('Hard-stop event recorded.'); setAction(null); } })}
      onRisk={(tradeId, data) => recordRisk.mutate({ tradeId, data }, { onSuccess: () => { invalidate('Max-adverse observation recorded.'); setAction(null); } })}
      onSettlement={(data) => ingestSettlement.mutate({ data }, { onSuccess: () => { invalidate('Settlement ingested.'); setAction(null); } })}
    />}
  </main>;
}

function TradeRow({ trade, selected, onSelect }: { trade: Btc15Trade; selected: boolean; onSelect: () => void }) {
  const pnl = trade.realizedPnlCents;
  return <button className={`btc-trade-row ${selected ? 'is-selected' : ''}`} onClick={onSelect} data-testid={`row-btc15-trade-${trade.id}`}>
    <span className="btc-row-marker">{trade.state === 'settled' ? <Check size={13} /> : <span />}</span>
    <span className="btc-row-main"><strong data-testid={`text-btc15-trade-id-${trade.id}`}>{trade.tradeId}</strong><small>{trade.marketTicker} <i>/</i> {trade.windowId}</small></span>
    <span className="btc-row-side"><b>{trade.decisionSide}</b><small>{trade.mode}</small></span>
    <span className="btc-row-value"><b className={pnl == null ? '' : pnl >= 0 ? 'positive' : 'negative'}>{pnl == null ? trade.state : money(pnl)}</b><small>{trade.state}</small></span>
    <ArrowRight size={14} className="btc-row-arrow" />
  </button>;
}

function TradeDetail({ trade, events }: { trade?: Btc15Trade; events: Btc15LedgerEvent[] }) {
  const [showPayload, setShowPayload] = useState(false);
  if (!trade) return <section className="btc-detail-panel btc-no-selection"><div className="btc-label">Trade record</div><p>Select a trade identity to inspect fields and provenance.</p></section>;
  const fields = [
    ['Decision reason', trade.decisionReason || '—'],
    ['Decision source', trade.decisionSource || '—'],
    ['Source reference', trade.decisionSourceReference || '—'],
    ['Occurred', stamp(trade.decisionOccurredAt)],
    ['Position', trade.positionSide || '—'],
    ['Quantity', trade.quantity ?? '—'],
    ['Entry', trade.entryPriceCents == null ? '—' : `${trade.entryPriceCents}¢`],
    ['Fees', money(trade.feesCents)],
    ['Hard stop at', stamp(trade.hardStopAt)],
    ['Max adverse', trade.maxAdverseCents == null ? '—' : `${trade.maxAdverseCents}¢`],
    ['Settlement', trade.settlementId || '—'],
    ['Outcome / payout', trade.settlementOutcome ? `${trade.settlementOutcome} / ${money(trade.payoutCents)}` : '—'],
    ['Decision hit', trade.decisionHit == null ? '—' : trade.decisionHit ? 'Yes' : 'No'],
    ['Realized P&L', money(trade.realizedPnlCents)],
    ['Settled at', stamp(trade.settledAt)],
    ['Last updated', stamp(trade.updatedAt)],
  ] as const;
  return <section className="btc-detail-panel" data-testid={`panel-btc15-trade-detail-${trade.id}`}>
    <div className="btc-detail-head"><div><span className="btc-label">Selected trade</span><h2>{trade.tradeId}</h2></div><span className={`btc-state-chip state-${trade.state}`}>{trade.state}</span></div>
    <div className="btc-detail-ticker">{trade.marketTicker}<span>{trade.windowId}</span></div>
    <div className="btc-detail-grid">{fields.map(([label, value]) => <div className="btc-detail-field" key={label}><span>{label}</span><b>{value}</b></div>)}</div>
    <div className="btc-detail-json">
      <button onClick={() => setShowPayload(!showPayload)} aria-expanded={showPayload} data-testid={`button-toggle-btc15-evidence-${trade.id}`}><FileJson2 size={14} /> Decision evidence & inputs {showPayload ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
      {showPayload && <pre data-testid={`text-btc15-evidence-json-${trade.id}`}>{JSON.stringify({ evidence: trade.decisionEvidence, inputs: trade.decisionInputs }, null, 2)}</pre>}
    </div>
    <div className="btc-detail-provenance"><span>Decision provenance</span><b>{trade.decisionSource}{trade.decisionSourceReference ? ` · ${trade.decisionSourceReference}` : ''}</b><small>Created {stamp(trade.createdAt)}</small></div>
    {events.length > 0 && <div className="btc-trade-event-mini"><span className="btc-label">Events for this trade</span><b>{events.length} provenance records</b><small>See full event stream below.</small></div>}
  </section>;
}

function EventsPanel({ events }: { events: Btc15LedgerEvent[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return <section className="btc-events-panel" data-testid="list-btc15-events">
    <div className="btc-panel-head btc-events-head"><div><span className="btc-label">Immutable event trail</span><h2>Provenance stream <span>{events.length.toString().padStart(2, '0')}</span></h2></div><span className="btc-event-caption"><Activity size={13} /> Event time + source preserved</span></div>
    {!events.length ? <div className="btc-event-empty" data-testid="empty-btc15-events"><Clock3 size={16} /> No ledger events returned yet.</div> :
      <div className="btc-event-list">{events.map((event) => {
        const key = `${event.id}-${event.eventKey}`;
        const isExpanded = expanded === key;
        return <article className="btc-event-row" key={key} data-testid={`row-btc15-event-${event.id}`}>
          <div className="btc-event-time">{stamp(event.occurredAt)}</div><span className="btc-event-pip" />
          <div className="btc-event-main"><div><b>{event.eventType}</b><span>{event.eventKey}</span></div><small>{event.marketTicker} <i>/</i> {event.tradeId}</small><p>Source: <strong>{event.source}</strong>{event.sourceReference && <span> · {event.sourceReference}</span>}</p>
            <button className="btc-event-expand" onClick={() => setExpanded(isExpanded ? null : key)} aria-expanded={isExpanded} data-testid={`button-event-payload-${event.id}`}>{isExpanded ? 'Hide payload' : 'Inspect payload'} {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}</button>
            {isExpanded && <pre data-testid={`text-event-payload-${event.id}`}>{JSON.stringify(event.payload, null, 2)}</pre>}
          </div><small className="btc-event-created">Logged {stamp(event.createdAt)}</small>
        </article>;
      })}</div>}
  </section>;
}

type SubmitProps = { onClose: () => void; busy: boolean };

function ActionDialog({ action, trades, initialTrade, busy, onClose, onDecision, onExecution, onHardStop, onRisk, onSettlement }: SubmitProps & {
  action: ActionKind; trades: Btc15Trade[]; initialTrade?: Btc15Trade;
  onDecision: (data: Btc15DecisionInput) => void;
  onExecution: (tradeId: string, data: { eventId: string; side: 'YES' | 'NO'; quantity: number; entryPriceCents: number; feesCents?: number; source: string; sourceReference?: string }) => void;
  onHardStop: (tradeId: string, data: { eventId: string; reason: string; maxAdverseCents?: number; source: string; sourceReference?: string }) => void;
  onRisk: (tradeId: string, data: { eventId: string; maxAdverseCents: number; source: string; sourceReference?: string }) => void;
  onSettlement: (data: { settlementId: string; marketTicker: string; outcome: 'YES' | 'NO' | 'VOID'; payoutCents?: number; source: string; sourceReference?: string }) => void;
}) {
  return <div className="btc-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="btc-action-modal" role="dialog" aria-modal="true" aria-labelledby="btc-action-title" data-testid={`dialog-btc15-${action}`}>
      <div className="btc-modal-head"><div><span className="btc-label">Append to ledger</span><h2 id="btc-action-title">{actionTitle[action]}</h2><p>Paper-only record. Source and event provenance are retained.</p></div><button className="btc-modal-close" onClick={onClose} aria-label="Close dialog" data-testid="button-close-btc15-action"><X size={17} /></button></div>
      {action === 'decision' ? <DecisionForm busy={busy} onSubmit={onDecision} /> :
        action === 'execution' ? <ExecutionForm trades={trades} initialTrade={initialTrade} busy={busy} onSubmit={onExecution} /> :
          action === 'hard-stop' ? <HardStopForm trades={trades} initialTrade={initialTrade} busy={busy} onSubmit={onHardStop} /> :
            action === 'risk' ? <RiskForm trades={trades} initialTrade={initialTrade} busy={busy} onSubmit={onRisk} /> :
              <SettlementForm trades={trades} initialTrade={initialTrade} busy={busy} onSubmit={onSettlement} />}
    </section>
  </div>;
}

const actionTitle: Record<ActionKind, string> = {
  decision: 'Evaluate a deterministic decision',
  execution: 'Record paper execution',
  'hard-stop': 'Record hard-stop event',
  risk: 'Update max adverse',
  settlement: 'Ingest settlement',
};

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`btc-form-field ${wide ? 'is-wide' : ''}`}><span>{label}</span>{children}</label>;
}

function FormFooter({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return <button className="btc-button btc-button-accent btc-submit" type="submit" disabled={busy || disabled} data-testid="button-submit-btc15-event">{busy ? 'Recording…' : children} {!busy && <ArrowRight size={14} />}</button>;
}

function DecisionForm({ busy, onSubmit }: { busy: boolean; onSubmit: (data: Btc15DecisionInput) => void }) {
  const [tradeId, setTradeId] = useState('');
  const [ticker, setTicker] = useState('');
  const [windowId, setWindowId] = useState('');
  const [dataStatus, setDataStatus] = useState<'LIVE' | 'STALE' | 'NO_DATA'>('LIVE');
  const [btcLast, setBtcLast] = useState('');
  const [strike, setStrike] = useState('');
  const [closes, setCloses] = useState('');
  const [threshold, setThreshold] = useState('');
  const [source, setSource] = useState('manual-deterministic');
  const [reference, setReference] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const closeValues = closes.split(/[,\s]+/).filter(Boolean).map(Number);
    if (!tradeId.trim() || !ticker.trim() || !windowId.trim() || !btcLast || !strike || closeValues.some((n) => !Number.isFinite(n) || n < 0) || !closeValues.length) return;
    onSubmit({ tradeId: tradeId.trim(), marketTicker: ticker.trim(), windowId: windowId.trim(), dataStatus, btcLast: Number(btcLast), activeStrike: Number(strike), closes: closeValues, momentumThreshold: threshold ? Number(threshold) : undefined, source: source.trim(), sourceReference: reference.trim() || undefined });
  };
  return <form className="btc-action-form" onSubmit={submit}><div className="btc-form-grid">
    <Field label="Trade identity"><input required maxLength={160} value={tradeId} onChange={(e) => setTradeId(e.target.value)} placeholder="Unique trade ID" data-testid="input-btc15-decision-trade-id" /></Field>
     <Field label="Market ticker"><input required maxLength={100} value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="KXBTC15M-…" data-testid="input-btc15-decision-ticker" /></Field>
    <Field label="Window ID"><input required maxLength={180} value={windowId} onChange={(e) => setWindowId(e.target.value)} placeholder="15-minute window identifier" data-testid="input-btc15-decision-window" /></Field>
    <Field label="Input data status"><select value={dataStatus} onChange={(e) => setDataStatus(e.target.value as typeof dataStatus)} data-testid="select-btc15-decision-status"><option value="LIVE">LIVE</option><option value="STALE">STALE</option><option value="NO_DATA">NO_DATA</option></select></Field>
    <Field label="BTC last (USD)"><input required type="number" min="0" step="any" value={btcLast} onChange={(e) => setBtcLast(e.target.value)} data-testid="input-btc15-btc-last" /></Field>
    <Field label="Active strike (USD)"><input required type="number" min="0" step="any" value={strike} onChange={(e) => setStrike(e.target.value)} data-testid="input-btc15-active-strike" /></Field>
    <Field label="Closes (comma or space separated)" wide><textarea required rows={2} value={closes} onChange={(e) => setCloses(e.target.value)} placeholder="Recent close values, oldest to newest" data-testid="input-btc15-closes" /></Field>
    <Field label="Momentum threshold (optional)"><input type="number" min="0" step="any" value={threshold} onChange={(e) => setThreshold(e.target.value)} data-testid="input-btc15-momentum-threshold" /></Field>
    <Field label="Decision source"><input required maxLength={80} value={source} onChange={(e) => setSource(e.target.value)} data-testid="input-btc15-decision-source" /></Field>
    <Field label="Source reference (optional)" wide><input maxLength={1000} value={reference} onChange={(e) => setReference(e.target.value)} data-testid="input-btc15-decision-reference" /></Field>
  </div><p className="btc-form-note">The API evaluates the submitted deterministic inputs and persists its decision and evidence.</p><FormFooter busy={busy} disabled={!tradeId || !windowId || !btcLast || !strike || !closes.trim()}>Evaluate & record decision</FormFooter></form>;
}

function TradeSelect({ trades, initialTrade, value, onChange }: { trades: Btc15Trade[]; initialTrade?: Btc15Trade; value: string; onChange: (value: string) => void }) {
  return <Field label="Trade identity"><select required value={value} onChange={(e) => onChange(e.target.value)} data-testid="select-btc15-trade">
    {trades.length === 0 && <option value="">No decision records available</option>}
    {trades.map((trade) => <option key={trade.id} value={trade.tradeId}>{trade.tradeId} · {trade.marketTicker}</option>)}
    {initialTrade && !trades.some((item) => item.tradeId === initialTrade.tradeId) && <option value={initialTrade.tradeId}>{initialTrade.tradeId}</option>}
  </select></Field>;
}

function ExecutionForm({ trades, initialTrade, busy, onSubmit }: { trades: Btc15Trade[]; initialTrade?: Btc15Trade; busy: boolean; onSubmit: (tradeId: string, data: { eventId: string; side: 'YES' | 'NO'; quantity: number; entryPriceCents: number; feesCents?: number; source: string; sourceReference?: string }) => void }) {
  const [tradeId, setTradeId] = useState(initialTrade?.tradeId ?? trades[0]?.tradeId ?? '');
  const [side, setSide] = useState<'YES' | 'NO'>('YES');
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [fees, setFees] = useState('0');
  const [source, setSource] = useState('manual-paper');
  const [reference, setReference] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); if (!tradeId || !price || !quantity) return; onSubmit(tradeId, { eventId: newEventId(), side, quantity: Number(quantity), entryPriceCents: Number(price), feesCents: fees ? Number(fees) : undefined, source: source.trim(), sourceReference: reference.trim() || undefined }); };
  return <form className="btc-action-form" onSubmit={submit}><div className="btc-form-grid">
    <TradeSelect trades={trades} initialTrade={initialTrade} value={tradeId} onChange={setTradeId} />
    <Field label="Position side"><select value={side} onChange={(e) => setSide(e.target.value as typeof side)} data-testid="select-btc15-execution-side"><option>YES</option><option>NO</option></select></Field>
    <Field label="Quantity"><input required type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} data-testid="input-btc15-execution-quantity" /></Field>
    <Field label="Entry price (¢)"><input required type="number" min="1" max="99" step="1" value={price} onChange={(e) => setPrice(e.target.value)} data-testid="input-btc15-execution-price" /></Field>
    <Field label="Fees (¢)"><input type="number" min="0" step="1" value={fees} onChange={(e) => setFees(e.target.value)} data-testid="input-btc15-execution-fees" /></Field>
    <Field label="Source"><input required maxLength={80} value={source} onChange={(e) => setSource(e.target.value)} data-testid="input-btc15-execution-source" /></Field>
    <Field label="Source reference (optional)" wide><input maxLength={1000} value={reference} onChange={(e) => setReference(e.target.value)} data-testid="input-btc15-execution-reference" /></Field>
  </div><p className="btc-form-note"><WalletCards size={13} /> Paper execution only. This action does not submit a live order.</p><FormFooter busy={busy} disabled={!trades.length || !price}>Record paper execution</FormFooter></form>;
}

function HardStopForm({ trades, initialTrade, busy, onSubmit }: { trades: Btc15Trade[]; initialTrade?: Btc15Trade; busy: boolean; onSubmit: (tradeId: string, data: { eventId: string; reason: string; maxAdverseCents?: number; source: string; sourceReference?: string }) => void }) {
  const [tradeId, setTradeId] = useState(initialTrade?.tradeId ?? trades[0]?.tradeId ?? '');
  const [reason, setReason] = useState('');
  const [adverse, setAdverse] = useState('');
  const [source, setSource] = useState('manual-risk');
  const [reference, setReference] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); if (!tradeId || !reason.trim()) return; onSubmit(tradeId, { eventId: newEventId(), reason: reason.trim(), maxAdverseCents: adverse ? Number(adverse) : undefined, source: source.trim(), sourceReference: reference.trim() || undefined }); };
  return <form className="btc-action-form" onSubmit={submit}><div className="btc-form-grid">
    <TradeSelect trades={trades} initialTrade={initialTrade} value={tradeId} onChange={setTradeId} />
    <Field label="Maximum adverse (¢, optional)"><input type="number" min="0" step="1" value={adverse} onChange={(e) => setAdverse(e.target.value)} data-testid="input-btc15-hard-stop-adverse" /></Field>
    <Field label="Reason" wide><textarea required maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Record the observed stop condition" data-testid="input-btc15-hard-stop-reason" /></Field>
    <Field label="Source"><input required maxLength={80} value={source} onChange={(e) => setSource(e.target.value)} data-testid="input-btc15-hard-stop-source" /></Field>
    <Field label="Source reference (optional)"><input maxLength={1000} value={reference} onChange={(e) => setReference(e.target.value)} data-testid="input-btc15-hard-stop-reference" /></Field>
  </div><p className="btc-form-note">This records a per-trade hard-stop event; the ledger snapshot remains authoritative for active risk-gate state.</p><FormFooter busy={busy} disabled={!trades.length || !reason.trim()}>Record hard stop</FormFooter></form>;
}

function RiskForm({ trades, initialTrade, busy, onSubmit }: { trades: Btc15Trade[]; initialTrade?: Btc15Trade; busy: boolean; onSubmit: (tradeId: string, data: { eventId: string; maxAdverseCents: number; source: string; sourceReference?: string }) => void }) {
  const [tradeId, setTradeId] = useState(initialTrade?.tradeId ?? trades[0]?.tradeId ?? '');
  const [adverse, setAdverse] = useState('');
  const [source, setSource] = useState('manual-risk');
  const [reference, setReference] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); if (!tradeId || adverse === '') return; onSubmit(tradeId, { eventId: newEventId(), maxAdverseCents: Number(adverse), source: source.trim(), sourceReference: reference.trim() || undefined }); };
  return <form className="btc-action-form" onSubmit={submit}><div className="btc-form-grid">
    <TradeSelect trades={trades} initialTrade={initialTrade} value={tradeId} onChange={setTradeId} />
    <Field label="Max adverse (¢)"><input required type="number" min="0" step="1" value={adverse} onChange={(e) => setAdverse(e.target.value)} data-testid="input-btc15-max-adverse" /></Field>
    <Field label="Source"><input required maxLength={80} value={source} onChange={(e) => setSource(e.target.value)} data-testid="input-btc15-risk-source" /></Field>
    <Field label="Source reference (optional)"><input maxLength={1000} value={reference} onChange={(e) => setReference(e.target.value)} data-testid="input-btc15-risk-reference" /></Field>
  </div><p className="btc-form-note">Adds a max-adverse observation to the selected trade’s provenance trail.</p><FormFooter busy={busy} disabled={!trades.length || adverse === ''}>Update max adverse</FormFooter></form>;
}

function SettlementForm({ trades, initialTrade, busy, onSubmit }: { trades: Btc15Trade[]; initialTrade?: Btc15Trade; busy: boolean; onSubmit: (data: { settlementId: string; marketTicker: string; outcome: 'YES' | 'NO' | 'VOID'; payoutCents?: number; source: string; sourceReference?: string }) => void }) {
  const [ticker, setTicker] = useState(initialTrade?.marketTicker ?? trades[0]?.marketTicker ?? '');
  const [settlementId, setSettlementId] = useState('');
  const [outcome, setOutcome] = useState<'YES' | 'NO' | 'VOID'>('YES');
  const [payout, setPayout] = useState('');
  const [source, setSource] = useState('kalshi');
  const [reference, setReference] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); if (!settlementId.trim() || !ticker.trim()) return; onSubmit({ settlementId: settlementId.trim(), marketTicker: ticker.trim(), outcome, payoutCents: payout === '' ? undefined : Number(payout), source: source.trim(), sourceReference: reference.trim() || undefined }); };
  return <form className="btc-action-form" onSubmit={submit}><div className="btc-form-grid">
     <Field label="Market ticker"><input required maxLength={100} value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="KXBTC15M-…" data-testid="input-btc15-settlement-ticker" /></Field>
    <Field label="Settlement ID"><input required maxLength={200} value={settlementId} onChange={(e) => setSettlementId(e.target.value)} data-testid="input-btc15-settlement-id" /></Field>
    <Field label="Outcome"><select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} data-testid="select-btc15-settlement-outcome"><option>YES</option><option>NO</option><option>VOID</option></select></Field>
    <Field label="Payout (¢, optional)"><input type="number" min="0" max="100" step="1" value={payout} onChange={(e) => setPayout(e.target.value)} data-testid="input-btc15-settlement-payout" /></Field>
    <Field label="Source"><input required maxLength={80} value={source} onChange={(e) => setSource(e.target.value)} data-testid="input-btc15-settlement-source" /></Field>
    <Field label="Source reference (optional)"><input maxLength={1000} value={reference} onChange={(e) => setReference(e.target.value)} data-testid="input-btc15-settlement-reference" /></Field>
  </div><p className="btc-form-note">Manual ingestion is available for audit. The automatic public Kalshi settlement poller also updates this ledger.</p><FormFooter busy={busy} disabled={!settlementId.trim() || !ticker.trim()}>Ingest settlement</FormFooter></form>;
}
