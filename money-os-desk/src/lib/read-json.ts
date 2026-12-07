import { deskAuthHeaders } from "./desk-auth";

/** Browser JSON fetch. Surfaces a server `error` string when the response has one. */
export async function readJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: deskAuthHeaders() });
  const data = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
