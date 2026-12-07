/** Id and clock helpers. AlfonzoCore imported these from utils.ts, which only exported the Tailwind `cn` helper. */

export function shortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function nowStamp(now = new Date()): string {
  return now.toTimeString().slice(0, 8);
}
