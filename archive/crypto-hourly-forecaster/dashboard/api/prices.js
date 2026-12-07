// Live spot prices proxy (Kraken public Ticker; Kraken sends no CORS headers). Read-only, no keys.
const PAIRS = { BTC: "XBTUSD", ETH: "ETHUSD", SOL: "SOLUSD", HYPE: "HYPEUSD" };
export default async function handler(req, res) {
  const out = { fetched_at_utc: new Date().toISOString(), source: "Kraken public Ticker", prices: {}, gaps: [] };
  await Promise.all(Object.entries(PAIRS).map(async ([a, p]) => {
    try {
      const r = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${p}`, { cache: "no-store" });
      const j = await r.json();
      if (j.error && j.error.length) throw new Error(j.error.join(","));
      const t = Object.values(j.result)[0];
      out.prices[a] = { pair: p, last: +t.c[0], bid: +t.b[0], ask: +t.a[0], open_today: +t.o, high24: +t.h[1], low24: +t.l[1], vol24: +t.v[1] };
    } catch (e) { out.gaps.push(`${a}: ${e.message}`); }
  }));
  res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=15");
  res.status(200).json(out);
}
