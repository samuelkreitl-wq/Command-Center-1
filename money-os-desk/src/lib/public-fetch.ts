/** Shared public GET for the desk feeds. No credentials. */
export async function fetchPublicJson(url: string, source: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`${source} HTTP ${res.status} ${url}`);
  return res.json();
}
