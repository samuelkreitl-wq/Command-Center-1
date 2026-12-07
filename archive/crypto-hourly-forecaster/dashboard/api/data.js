// Serves the forecaster database export (data/dashboard.json) from the GitHub repo.
const URL = "https://raw.githubusercontent.com/samuelkreitl-wq/crypto-hourly-forecaster/main/data/dashboard.json";
export default async function handler(req, res) {
  try {
    const r = await fetch(`${URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`GitHub raw ${r.status}`);
    const j = await r.json();
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=60");
    res.status(200).json(j);
  } catch (e) { res.status(502).json({ error: String(e.message || e) }); }
}
