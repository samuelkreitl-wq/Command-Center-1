/** Browser-only. The token stays in sessionStorage and is never written by the server. */
export function deskAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers = { ...extra };
  try {
    const token = sessionStorage.getItem("desk_api_token")?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* no session storage outside the browser */
  }
  return headers;
}

export function deskTokenSaved(): boolean {
  try {
    return Boolean(sessionStorage.getItem("desk_api_token")?.trim());
  } catch {
    return false;
  }
}

export function saveDeskToken(token: string): void {
  const trimmed = token.trim();
  if (trimmed) sessionStorage.setItem("desk_api_token", trimmed);
  else sessionStorage.removeItem("desk_api_token");
}
