import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Bot, CandlestickChart, Copy, Plus, RefreshCw, ShieldAlert, X } from "lucide-react";
import "./trading-terminal.css";

type Market = { symbol: string; base: string; name: string; markPrice: number; indexPrice: number; fundingRate: number; dayChangePct: number; volume24h: number; bestBid: number | null; bestAsk: number | null; bidSize: number | null; askSize: number | null; source: "kraken"; updatedAt: string; history: number[] };
type Order = { id: string; market: string; side: string; orderType: string; status: string; size: number; leverage: number; limitPrice?: number; triggerPrice?: number; triggerMode?: string; createdAt: string };
type Position = { id: string; market: string; side: string; size: number; avgEntryPrice: number; markPrice: number; leverage: number; unrealizedPnl: number; realizedPnl: number; status: string; openedAt: string };
type TradingBot = { id: string; market: string; type: string; side: string; status: string; entryMode: string; size: number; leverage: number; averagingCount: number; repeatOnClose: boolean; createdAt: string };
type Webhook = { id: string; ownerType: string; ownerId: string; action: string; url: string; active: boolean };
type Execution = { id: string; market: string; action: string; side: string; size: number; price: number; pnl: number; createdAt: string };
type Event = { id: string; eventType: string; message: string; createdAt: string };
type Snapshot = { account: { id: string; label: string; mode: "paper"; status: string }; markets: Market[]; marketFreshness?: "live" | "stale" | "unavailable"; marketError?: string; orders: Order[]; positions: Position[]; bots: TradingBot[]; webhooks: Webhook[]; executions: Execution[]; events: Event[] };
type Target = { triggerMode: "price" | "webhook"; triggerPrice?: number; quantityPercent: number };

const number = (value: unknown, digits = 2) => Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const price = (value: number | null | undefined) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const digits = value >= 1000 ? 2 : value >= 1 ? 4 : value >= 0.01 ? 6 : 8;
  return number(value, digits);
};
const dateTime = (value: string) => value ? new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const webhookToken = (url: string, id: string) => { try { return new URL(url, window.location.origin).pathname.split("/").filter(Boolean).pop() || id; } catch { return url.split("/").filter(Boolean).pop() || id; } };
const absoluteWebhookUrl = (url: string) => new URL(url, window.location.origin).toString();
const makeKey = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function useTradingSnapshot() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    try {
      const response = await fetch("/api/trading/snapshot");
      if (!response.ok) throw new Error(`Snapshot request failed (${response.status})`);
      setData(await response.json() as Snapshot);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the paper trading snapshot.");
    } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { data, loading, refreshing, error, reload: load, setError };
}

function PriceChart({ market }: { market?: Market }) {
  const points = market?.history ?? [];
  const path = useMemo(() => {
    if (points.length < 2) return "";
    const low = Math.min(...points); const high = Math.max(...points); const span = high - low || 1;
    return points.map((value, index) => `${(index / (points.length - 1)) * 100},${88 - ((value - low) / span) * 76}`).join(" ");
  }, [points]);
  return <div className="tt-chart-wrap">
    <div className="tt-chart-heading"><strong>Kraken Futures mark-price snapshots</strong><span>{market?.updatedAt ? `Updated ${dateTime(market.updatedAt)}` : "Awaiting live market data"}</span></div>
    <div className="tt-chart">
      {path ? <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${market?.symbol} price history`}>
        <defs><linearGradient id="tt-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#63d6c2" stopOpacity=".22" /><stop offset="100%" stopColor="#63d6c2" stopOpacity="0" /></linearGradient></defs>
        {[15, 38, 62, 85].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} className="tt-chart-grid" />)}
        <polygon points={`0,100 ${path} 100,100`} className="tt-chart-area" />
        <polyline points={path} className="tt-chart-line" />
      </svg> : <div className="tt-chart-empty">{market ? "Live price history is not available for this market yet." : "No verified live Kraken Futures market data is available."}</div>}
    </div>
    <div className="tt-axis"><span>Earlier</span><span>Kraken Futures snapshots</span><span>Latest</span></div>
  </div>;
}

export default function TradingTerminal() {
  const { data, loading, refreshing, error, reload, setError } = useTradingSnapshot();
  const [markets, setMarkets] = useState<Market[]>([]);
  const [marketError, setMarketError] = useState("");
  const [marketFreshness, setMarketFreshness] = useState<"live" | "stale" | "unavailable">("unavailable");
  const [selected, setSelected] = useState("");
  const [side, setSide] = useState<"long" | "short">("long");
  const [orderType, setOrderType] = useState<"market" | "limit" | "stop" | "trailing">("market");
  const [size, setSize] = useState("0.01");
  const [leverage, setLeverage] = useState("3");
  const [limitPrice, setLimitPrice] = useState("");
  const [triggerPrice, setTriggerPrice] = useState("");
  const [trailingPercent, setTrailingPercent] = useState("1");
  const [triggerMode, setTriggerMode] = useState<"price" | "webhook">("price");
  const [targets, setTargets] = useState<Target[]>([]);
  const [stopLossMode, setStopLossMode] = useState<"disabled" | "price" | "webhook">("disabled");
  const [stopLossPrice, setStopLossPrice] = useState("");
  const [tab, setTab] = useState<"orders" | "positions" | "bots" | "history">("orders");
  const [showBot, setShowBot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const fetchMarkets = useCallback(async () => {
    try {
      const response = await fetch("/api/trading/markets");
      const result = await response.json() as { markets?: Market[]; freshness?: "live" | "stale" | "unavailable"; error?: string };
      setMarkets(result.markets ?? []);
      setMarketFreshness(result.freshness ?? "unavailable");
      if (!response.ok) throw new Error(result.error ?? `Kraken Futures market refresh failed (${response.status})`);
      setMarketError("");
    } catch (cause) {
      setMarketFreshness((current) => current === "live" ? "stale" : current);
      setMarketError(cause instanceof Error ? cause.message : "Kraken Futures live market feed is unavailable.");
    }
  }, []);
  useEffect(() => { void fetchMarkets(); }, [fetchMarkets]);

  const allMarkets = markets.length ? markets : data?.markets ?? [];
  const currentSymbol = selected || allMarkets[0]?.symbol || "";
  const currentMarket = allMarkets.find((item) => item.symbol === currentSymbol);
  const liveMarket = !!currentMarket
    && marketFreshness === "live"
    && !marketError
    && Date.now() - Date.parse(currentMarket.updatedAt) <= 45_000;
  const watchedMarkets = useMemo(() => [...allMarkets].sort((a, b) => b.volume24h - a.volume24h).slice(0, 12), [allMarkets]);
  const openOrders = data?.orders?.filter((order) => !["filled", "cancelled"].includes(order.status)) ?? [];
  const openPositions = data?.positions?.filter((position) => position.status === "open") ?? [];
  useEffect(() => {
    if (!data) return;
    setMarkets(data.markets ?? []);
    setMarketFreshness(data.marketFreshness ?? "unavailable");
    setMarketError(data.marketError ?? "");
  }, [data]);
  useEffect(() => {
    const timer = window.setInterval(() => void reload(true), 15000);
    return () => window.clearInterval(timer);
  }, [reload]);
  const notify = (text: string) => { setMessage(text); window.setTimeout(() => setMessage(""), 3200); };
  const post = async (path: string, body: unknown = {}, extraHeaders: Record<string, string> = {}) => {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...extraHeaders }, body: JSON.stringify(body) });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(detail || `Request failed (${response.status})`);
    }
    return response;
  };
  const mutate = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); await reload(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The request could not be completed."); }
    finally { setBusy(false); }
  };
  const submitOrder = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void mutate(async () => {
      await post("/api/trading/orders", {
        market: currentSymbol, side, orderType, size: Number(size), leverage: Number(leverage),
        ...(orderType === "limit" ? { limitPrice: Number(limitPrice) } : {}),
        ...(["stop", "trailing"].includes(orderType) ? { triggerPrice: Number(triggerPrice) } : {}),
        ...(orderType === "trailing" ? { trailingPercent: Number(trailingPercent) } : {}),
        triggerMode, takeProfitTargets: targets.map((target) => ({ ...target, ...(target.triggerMode === "price" ? { triggerPrice: Number(target.triggerPrice) } : {}) })),
        stopLossMode, ...(stopLossMode === "price" ? { stopLossPrice: Number(stopLossPrice) } : {}),
      });
      notify("Paper order submitted. Snapshot refreshed.");
    });
  };
  const cancel = (kind: "orders" | "bots", id: string) => {
    if (!window.confirm(`Cancel this paper ${kind === "orders" ? "order" : "bot"}?`)) return;
    void mutate(async () => { await post(`/api/trading/${kind}/${encodeURIComponent(id)}/cancel`); notify("Paper workflow cancelled."); });
  };
  const closePosition = (id: string) => {
    if (!window.confirm("Close this paper position at the current mark?")) return;
    void mutate(async () => { await post(`/api/trading/positions/${encodeURIComponent(id)}/close`); notify("Paper position closed at the current mark."); });
  };
  const copyWebhook = async (url: string) => {
    try { await navigator.clipboard.writeText(absoluteWebhookUrl(url)); notify("Absolute webhook URL copied."); }
    catch { setError("Clipboard access is unavailable. Select and copy the webhook URL manually."); }
  };
  const testWebhook = (hook: Webhook) => void mutate(async () => {
    await post(`/api/trading/webhooks/${encodeURIComponent(webhookToken(hook.url, hook.id))}/test`, {}, { "Idempotency-Key": makeKey() });
    notify("Paper test sent through the event engine.");
  });
  return <section className="tt-root" aria-label="Paper perpetual trading terminal">
    <header className="tt-topline">
      <div className="tt-title"><div className="tt-mark">PX</div><div><h2>Perpetuals</h2><p>Kraken Futures REST snapshots · 15s refresh · paper-only execution</p></div></div>
      <div className="tt-top-actions"><span className="tt-paper-label">PAPER EXECUTION</span><button className="tt-button quiet" onClick={() => void Promise.all([reload(true), fetchMarkets()])} disabled={refreshing}><RefreshCw size={13} />{refreshing ? "Refreshing" : "Refresh"}</button><button className="tt-button" onClick={() => setShowBot(true)} disabled={!liveMarket}><Bot size={13} />Configure bot</button></div>
    </header>
    {error && <div role="alert" className="tt-error"><strong>Request issue:</strong> {error}<button className="tt-button small quiet" style={{ marginLeft: 8 }} onClick={() => void reload(true)}>Retry snapshot</button></div>}
    {marketError && <div role="alert" className="tt-error">{marketError}<button className="tt-button small quiet" style={{ marginLeft: 8 }} onClick={() => void fetchMarkets()}>Retry markets</button></div>}
    {loading && !data ? <div className="tt-loading" aria-label="Loading trading data"><div className="tt-skeleton" /><div className="tt-skeleton" style={{ height: 180 }} /><div className="tt-skeleton" style={{ height: 100 }} /></div> : <>
      <div className="tt-overview">
        <div className="tt-symbol-select"><select aria-label="Selected market" value={currentSymbol} onChange={(event) => setSelected(event.target.value)}>{allMarkets.length ? allMarkets.map((market) => <option key={market.symbol} value={market.symbol}>{market.symbol} · {market.name}</option>) : <option value="">No markets available</option>}</select><span className="tt-source">{liveMarket ? "LIVE · KRAKEN FUTURES" : marketFreshness === "stale" ? "STALE · LAST LIVE QUOTE" : "LIVE FEED UNAVAILABLE"}</span></div>
        <div className="tt-market-price">{currentMarket ? `$${price(currentMarket.markPrice)}` : "—"}<small>MARK PRICE · USD</small></div>
        <div className="tt-stats">
          <div className="tt-stat"><span>24h change</span><strong className={(currentMarket?.dayChangePct ?? 0) >= 0 ? "tt-positive" : "tt-negative"}>{currentMarket ? `${currentMarket.dayChangePct >= 0 ? "+" : ""}${number(currentMarket.dayChangePct)}%` : "—"}</strong></div>
          <div className="tt-stat"><span>Index</span><strong>{currentMarket ? `$${price(currentMarket.indexPrice)}` : "—"}</strong></div>
          <div className="tt-stat"><span>Relative funding rate</span><strong>{currentMarket ? `${number(currentMarket.fundingRate * 100, 4)}%` : "—"}</strong></div>
          <div className="tt-stat"><span>24h volume</span><strong>{currentMarket ? `$${number(currentMarket.volume24h / 1_000_000, 1)}m` : "—"}</strong></div>
        </div>
      </div>
      <div className="tt-workspace">
        <div className="tt-left">
          <PriceChart market={currentMarket} />
          <div className="tt-trade-grid">
            <section className="tt-panel">
              <div className="tt-panel-head"><h3><CandlestickChart size={13} /> Order ticket</h3><span>SIMULATED ONLY</span></div>
              <form className="tt-form" onSubmit={submitOrder}>
                <div className="tt-side-toggle" role="group" aria-label="Order direction"><button type="button" className={side === "long" ? "active long" : ""} onClick={() => setSide("long")}>LONG</button><button type="button" className={side === "short" ? "active short" : ""} onClick={() => setSide("short")}>SHORT</button></div>
                <div className="tt-form-grid">
                  <label className="tt-field">Order type<select value={orderType} onChange={(event) => setOrderType(event.target.value as typeof orderType)}><option value="market">Market</option><option value="limit">Limit</option><option value="stop">Stop</option><option value="trailing">Trailing stop</option></select></label>
                  <label className="tt-field">Trigger mode<select value={triggerMode} onChange={(event) => setTriggerMode(event.target.value as typeof triggerMode)}><option value="price">Price condition</option><option value="webhook">Webhook condition</option></select></label>
                  <label className="tt-field">Paper size (base-equivalent)<input type="number" min="0.000001" step="any" required value={size} onChange={(event) => setSize(event.target.value)} /></label>
                  <label className="tt-field">Leverage<input type="number" min="1" max="100" step="1" required value={leverage} onChange={(event) => setLeverage(event.target.value)} /></label>
                  {orderType === "limit" && <label className="tt-field full">Limit price<input type="number" min="0" step="any" required value={limitPrice} onChange={(event) => setLimitPrice(event.target.value)} placeholder="USD" /></label>}
                  {(orderType === "stop" || orderType === "trailing") && <label className="tt-field full">Trigger price<input type="number" min="0" step="any" required={triggerMode === "price"} value={triggerPrice} onChange={(event) => setTriggerPrice(event.target.value)} placeholder={triggerMode === "webhook" ? "Optional for webhook trigger" : "USD"} /></label>}
                  {orderType === "trailing" && <label className="tt-field full">Trail distance (%)<input type="number" min="0.01" step="any" required value={trailingPercent} onChange={(event) => setTrailingPercent(event.target.value)} /></label>}
                </div>
                <div className="tt-form-section">
                  <div className="tt-section-title"><span>TAKE-PROFIT TARGETS</span><button className="tt-button small quiet" type="button" onClick={() => setTargets((current) => [...current, { triggerMode: "price", triggerPrice: currentMarket?.markPrice, quantityPercent: 50 }])}><Plus size={11} />Add target</button></div>
                  {targets.map((target, index) => <div className="tt-target-row" key={index}>
                    <label className="tt-field">Condition<select value={target.triggerMode} onChange={(event) => setTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, triggerMode: event.target.value as Target["triggerMode"] } : item))}><option value="price">Price</option><option value="webhook">Webhook</option></select></label>
                    {target.triggerMode === "price" ? <label className="tt-field">Trigger price<input type="number" min="0" step="any" value={target.triggerPrice ?? ""} onChange={(event) => setTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, triggerPrice: Number(event.target.value) } : item))} /></label> : <label className="tt-field">Quantity %<input type="number" min="1" max="100" value={target.quantityPercent} onChange={(event) => setTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantityPercent: Number(event.target.value) } : item))} /></label>}
                    {target.triggerMode === "price" && <label className="tt-field">Qty %<input type="number" min="1" max="100" value={target.quantityPercent} onChange={(event) => setTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantityPercent: Number(event.target.value) } : item))} /></label>}
                    <button type="button" className="tt-button small danger" aria-label={`Remove take profit target ${index + 1}`} onClick={() => setTargets((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={11} /></button>
                  </div>)}
                </div>
                <div className="tt-form-section"><div className="tt-form-grid">
                  <label className="tt-field">Stop loss<select value={stopLossMode} onChange={(event) => setStopLossMode(event.target.value as typeof stopLossMode)}><option value="disabled">Disabled</option><option value="price">Price condition</option><option value="webhook">Webhook condition</option></select></label>
                  {stopLossMode === "price" && <label className="tt-field">Stop price<input type="number" min="0" step="any" required value={stopLossPrice} onChange={(event) => setStopLossPrice(event.target.value)} placeholder="USD" /></label>}
                </div></div>
                <button className={`tt-button order-submit tt-order-submit ${side === "long" ? "primary" : "danger"}`} type="submit" disabled={busy || !currentSymbol || !liveMarket}>Place paper {side} order</button>
                <div className="tt-order-note">No exchange credentials or live execution are connected.</div>
              </form>
            </section>
            <section className="tt-panel">
              <div className="tt-panel-head"><h3>Kraken top of book</h3><span>{liveMarket ? "LEVEL 1 · LIVE TICKER" : marketFreshness === "stale" ? "STALE · LAST TICKER" : "FEED UNAVAILABLE"}</span></div>
              <div className="tt-depth">
                {currentMarket?.bestBid != null && currentMarket.bestAsk != null ? <>
                  <div className="tt-depth-line ask"><span>Best ask · size {currentMarket.askSize == null ? "—" : number(currentMarket.askSize, 4)}</span><strong>${price(currentMarket.bestAsk)}</strong></div>
                  <div className="tt-depth-line"><span>Spread</span><strong>${price(currentMarket.bestAsk - currentMarket.bestBid)}</strong></div>
                  <div className="tt-depth-line"><span>Best bid · size {currentMarket.bidSize == null ? "—" : number(currentMarket.bidSize, 4)}</span><strong>${price(currentMarket.bestBid)}</strong></div>
                </> : <div className="tt-book-empty">Kraken did not return a verified best bid and ask. No synthetic levels are shown.</div>}
              </div>
            </section>
          </div>
        </div>
        <aside className="tt-right">
          <section className="tt-mini-card tt-account">
            <div className="tt-account-name"><span>Paper account</span><strong>{data?.account?.label ?? "Account unavailable"} <span className="tt-badge">PAPER</span></strong></div>
            <div><span>Account status</span><strong>{data?.account?.status ?? "—"}</strong></div>
            <div><span>Open positions</span><strong>{data?.positions?.filter((position) => position.status === "open").length ?? 0}</strong></div>
          </section>
          <section className="tt-mini-card">
            <div className="tt-tabs" role="tablist" aria-label="Trading records">
              {(["orders", "positions", "bots", "history"] as const).map((key) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{key === "orders" ? `Orders ${openOrders.length}` : key === "positions" ? `Positions ${openPositions.length}` : key === "bots" ? `Bots ${data?.bots?.length ?? ""}` : "History"}</button>)}
            </div>
            <div className="tt-list">
              {tab === "orders" && (openOrders.length ? openOrders.map((order) => <div className="tt-list-row" key={order.id}><div className="tt-list-main"><strong>{order.market} · {order.side.toUpperCase()} <span className="tt-badge">PAPER</span></strong><small>{order.orderType} · {number(order.size, 4)} · {order.leverage}× · {order.status}</small></div><button className="tt-button small danger" onClick={() => cancel("orders", order.id)} disabled={busy}>Cancel</button></div>) : <div className="tt-empty">No open paper orders.</div>)}
              {tab === "positions" && (openPositions.length ? openPositions.map((position) => <div className="tt-list-row" key={position.id}><div className="tt-list-main"><strong>{position.market} · {position.side.toUpperCase()}</strong><small>{number(position.size, 4)} · Entry ${price(position.avgEntryPrice)} · {position.leverage}×</small></div><div className={position.unrealizedPnl >= 0 ? "tt-positive" : "tt-negative"}>{position.unrealizedPnl >= 0 ? "+" : ""}${number(position.unrealizedPnl)}</div><button className="tt-button small danger" onClick={() => closePosition(position.id)} disabled={busy || !liveMarket}>Close</button></div>) : <div className="tt-empty">No open paper positions.</div>)}
              {tab === "bots" && (data?.bots?.length ? data.bots.map((bot) => <div className="tt-list-row" key={bot.id}><div className="tt-list-main"><strong>{bot.market} · {bot.type.toUpperCase()} <span className="tt-badge">PAPER</span></strong><small>{bot.side} · {bot.status} · {bot.entryMode} entry · {bot.averagingCount} steps</small></div><button className="tt-button small danger" onClick={() => cancel("bots", bot.id)} disabled={busy}>Stop</button></div>) : <div className="tt-empty">No configured paper bots. Use Configure bot to create one.</div>)}
              {tab === "history" && (data?.executions?.length ? data.executions.slice(0, 12).map((item) => <div className="tt-history-grid" key={item.id}><div>{item.market} · {item.action}<small>{dateTime(item.createdAt)}</small></div><span>{number(item.size, 4)} @ ${price(item.price)}</span><strong className={item.pnl >= 0 ? "tt-positive" : "tt-negative"}>{item.pnl >= 0 ? "+" : ""}${number(item.pnl)}</strong></div>) : <div className="tt-empty">No paper executions recorded yet.</div>)}
            </div>
          </section>
          <section className="tt-mini-card">
            <div className="tt-panel-head"><h3><Activity size={12} /> Activity</h3><span>{data?.events?.length ?? 0} events</span></div>
            <div className="tt-activity">{data?.events?.length ? data.events.slice(0, 5).map((event) => <div className="tt-activity-row" key={event.id}><i className="tt-activity-dot" /><div><strong>{event.message}</strong><small>{event.eventType} · {dateTime(event.createdAt)}</small></div></div>) : <div className="tt-empty">Trading events will appear here.</div>}</div>
          </section>
        </aside>
      </div>
      <div className="tt-bottom">
        <section className="tt-panel tt-watch">
          <div className="tt-panel-head"><h3>Market watch</h3><button className="tt-button small quiet" onClick={() => void fetchMarkets()}><RefreshCw size={11} />Refresh markets</button></div>
          {watchedMarkets.length ? watchedMarkets.map((market) => <button type="button" className={`tt-watch-row ${market.symbol === currentSymbol ? "selected" : ""}`} key={market.symbol} onClick={() => setSelected(market.symbol)}><strong>{market.symbol}</strong><span>${price(market.markPrice)}</span><span className={market.dayChangePct >= 0 ? "tt-positive" : "tt-negative"}>{market.dayChangePct >= 0 ? "+" : ""}{number(market.dayChangePct)}%</span></button>) : <div className="tt-empty">No live Kraken Futures markets available. No fallback quotes are shown.</div>}
        </section>
        <section className="tt-panel">
          <div className="tt-panel-head"><h3>Webhook controls</h3><span>PAPER TESTS ONLY</span></div>
          {data?.webhooks?.length ? <div className="tt-webhook-list">{data.webhooks.map((hook) => <div className="tt-webhook" key={hook.id}><div className="tt-webhook-copy"><strong>{hook.ownerType} · {hook.action} {hook.active ? <span className="tt-badge neutral">ACTIVE</span> : <span className="tt-badge neutral">INACTIVE</span>}</strong><small>{absoluteWebhookUrl(hook.url)}</small></div><div className="tt-webhook-controls"><button className="tt-button small quiet" title="Copy webhook URL" aria-label={`Copy ${hook.action} webhook URL`} onClick={() => void copyWebhook(hook.url)}><Copy size={10} /></button><button className="tt-button small" onClick={() => testWebhook(hook)} disabled={busy || !hook.active || !liveMarket}>Test</button></div></div>)}</div> : <div className="tt-empty">No webhook endpoints configured.</div>}
          <div className="tt-lab"><strong>Paper webhook tests</strong><p>Test triggers use the latest verified Kraken Futures mark. If the live feed is stale or unavailable, tests and new paper orders are paused.</p><div className="tt-order-note">{liveMarket ? `Current verified ${currentSymbol} mark: $${price(currentMarket?.markPrice)}` : "Waiting for a verified live quote."}</div></div>
        </section>
      </div>
      {data?.account?.mode !== "paper" && data?.account && <div className="tt-error"><ShieldAlert size={13} /> Unexpected account mode. Trading controls remain explicitly simulated.</div>}
    </>}
    {showBot && <BotDialog market={currentSymbol} markPrice={currentMarket?.markPrice} marketReady={liveMarket} busy={busy} onClose={() => setShowBot(false)} onSubmit={(payload) => void mutate(async () => { await post("/api/trading/bots", payload); setShowBot(false); notify("Paper bot configured."); })} />}
    {message && <div className="tt-toast" role="status">{message}</div>}
  </section>;
}

function BotDialog({ market, markPrice, marketReady, busy, onClose, onSubmit }: { market: string; markPrice?: number; marketReady: boolean; busy: boolean; onClose: () => void; onSubmit: (payload: Record<string, unknown>) => void }) {
  const [type, setType] = useState<"dca" | "grid">("dca");
  const [side, setSide] = useState<"long" | "short">("long");
  const [size, setSize] = useState("0.01");
  const [leverage, setLeverage] = useState("3");
  const [entryMode, setEntryMode] = useState<"webhook" | "price">("price");
  const [entryPrice, setEntryPrice] = useState(markPrice ? String(markPrice) : "");
  const [averagingCount, setAveragingCount] = useState("3");
  const [stepPercent, setStepPercent] = useState("1.5");
  const [sizeMultiplier, setSizeMultiplier] = useState("1.4");
  const [repeatOnClose, setRepeatOnClose] = useState(false);
  const [botTargets, setBotTargets] = useState<Target[]>([
    { triggerMode: "price", triggerPrice: markPrice ? markPrice * 1.02 : undefined, quantityPercent: 100 },
  ]);
  const [stopLossMode, setStopLossMode] = useState<"disabled" | "webhook" | "price">("disabled");
  const [stopLossPrice, setStopLossPrice] = useState(markPrice ? String(markPrice * .97) : "");
  const [gridLower, setGridLower] = useState(markPrice ? String(markPrice * .97) : "");
  const [gridUpper, setGridUpper] = useState(markPrice ? String(markPrice * 1.03) : "");
  const [gridLevels, setGridLevels] = useState("8");
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit({
      market, type, side, size: Number(size), leverage: Number(leverage), entryMode,
      ...(entryMode === "price" ? { entryPrice: Number(entryPrice) } : {}),
      averagingCount: Number(averagingCount), stepPercent: Number(stepPercent), sizeMultiplier: Number(sizeMultiplier), repeatOnClose,
      takeProfitMode: botTargets[0]?.triggerMode ?? "webhook",
      takeProfitTargets: type === "dca" ? botTargets.map((target) => ({
        ...target,
        ...(target.triggerMode === "price" ? { triggerPrice: Number(target.triggerPrice) } : {}),
      })) : [],
      stopLossMode: type === "dca" ? stopLossMode : "disabled",
      ...(type === "dca" && stopLossMode === "price" ? { stopLossPrice: Number(stopLossPrice) } : {}),
      ...(type === "grid" ? { gridLower: Number(gridLower), gridUpper: Number(gridUpper), gridLevels: Number(gridLevels) } : {}),
    });
  };
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler); return () => window.removeEventListener("keydown", handler);
  }, [onClose]);
  return <div className="tt-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="tt-dialog" role="dialog" aria-modal="true" aria-labelledby="tt-bot-title">
      <header className="tt-dialog-head"><div><h3 id="tt-bot-title">Configure a paper bot</h3><p>Automation uses simulated execution and the same paper event engine.</p></div><button className="tt-button small quiet" onClick={onClose} aria-label="Close bot dialog"><X size={13} /></button></header>
      <form onSubmit={submit}>
        <div className="tt-dialog-form">
          <div className="tt-form-grid">
            <label className="tt-field">Strategy<select value={type} onChange={(event) => { const next = event.target.value as typeof type; setType(next); if (next === "grid") setEntryMode("price"); }}><option value="dca">DCA</option><option value="grid">Grid</option></select></label>
            <label className="tt-field">Side<select value={side} onChange={(event) => setSide(event.target.value as typeof side)}><option value="long">Long</option><option value="short">Short</option></select></label>
            <label className="tt-field">Paper size (base-equivalent)<input type="number" min="0.000001" step="any" required value={size} onChange={(event) => setSize(event.target.value)} /></label>
            <label className="tt-field">Leverage<input type="number" min="1" max="100" required value={leverage} onChange={(event) => setLeverage(event.target.value)} /></label>
            {type === "dca" && <>
              <label className="tt-field">Entry condition<select value={entryMode} onChange={(event) => setEntryMode(event.target.value as typeof entryMode)}><option value="price">Price</option><option value="webhook">Webhook</option></select></label>
              {entryMode === "price" && <label className="tt-field">Entry price<input type="number" min="0" step="any" required value={entryPrice} onChange={(event) => setEntryPrice(event.target.value)} /></label>}
              <label className="tt-field">Averaging count<input type="number" min="0" max="100" required value={averagingCount} onChange={(event) => setAveragingCount(event.target.value)} /></label>
              <label className="tt-field">Step (%)<input type="number" min=".01" step="any" required value={stepPercent} onChange={(event) => setStepPercent(event.target.value)} /></label>
              <label className="tt-field">Size multiplier<input type="number" min=".01" step="any" required value={sizeMultiplier} onChange={(event) => setSizeMultiplier(event.target.value)} /></label>
              <div className="tt-form-section tt-field full">
                <div className="tt-section-title"><span>TAKE-PROFIT TARGETS</span><button className="tt-button small quiet" type="button" onClick={() => setBotTargets((current) => [...current, { triggerMode: "webhook", quantityPercent: 50 }])}><Plus size={11} />Add target</button></div>
                {botTargets.map((target, index) => <div className="tt-target-row" key={index}>
                  <label className="tt-field">Condition<select value={target.triggerMode} onChange={(event) => setBotTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, triggerMode: event.target.value as Target["triggerMode"] } : item))}><option value="price">Price</option><option value="webhook">Webhook</option></select></label>
                  {target.triggerMode === "price" && <label className="tt-field">Trigger price<input type="number" min="0" step="any" required value={target.triggerPrice ?? ""} onChange={(event) => setBotTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, triggerPrice: Number(event.target.value) } : item))} /></label>}
                  <label className="tt-field">Qty %<input type="number" min="1" max="100" required value={target.quantityPercent} onChange={(event) => setBotTargets((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, quantityPercent: Number(event.target.value) } : item))} /></label>
                  <button type="button" className="tt-button small danger" aria-label={`Remove take profit target ${index + 1}`} onClick={() => setBotTargets((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={11} /></button>
                </div>)}
              </div>
              <label className="tt-field">Stop loss<select value={stopLossMode} onChange={(event) => setStopLossMode(event.target.value as typeof stopLossMode)}><option value="disabled">Disabled</option><option value="price">Price</option><option value="webhook">Webhook</option></select></label>
              {stopLossMode === "price" && <label className="tt-field">Stop price<input type="number" min="0" step="any" required value={stopLossPrice} onChange={(event) => setStopLossPrice(event.target.value)} /></label>}
            </>}
            {type === "grid" && <>
              <label className="tt-field">Grid lower bound<input type="number" min="0" step="any" required value={gridLower} onChange={(event) => setGridLower(event.target.value)} /></label>
              <label className="tt-field">Grid upper bound<input type="number" min="0" step="any" required value={gridUpper} onChange={(event) => setGridUpper(event.target.value)} /></label>
              <label className="tt-field">Grid levels<input type="number" min="2" max="40" required value={gridLevels} onChange={(event) => setGridLevels(event.target.value)} /></label>
              <div className="tt-hint tt-field full">Each crossing opens a paper position in the selected direction; the adjacent grid level is its exit target.</div>
            </>}
            {type === "dca" && <label className="tt-check tt-field full"><input type="checkbox" checked={repeatOnClose} onChange={(event) => setRepeatOnClose(event.target.checked)} /> Repeat strategy after close</label>}
          </div>
        </div>
        <div className="tt-dialog-actions"><button type="button" className="tt-button quiet" onClick={onClose}>Back</button><button type="submit" className="tt-button primary" disabled={busy || !market || !marketReady}><Bot size={12} />Create paper bot</button></div>
      </form>
    </section>
  </div>;
}
