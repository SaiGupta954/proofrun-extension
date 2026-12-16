/**
 * Console and network evidence captured during a run, lined up with steps
 * by timestamp and step index.
 */
export interface ConsoleEntry {
  ts: number;
  step: number;
  level: 'error' | 'warning';
  source: 'console' | 'exception' | 'browser';
  text: string;
  url?: string;
  line?: number;
}

export interface NetworkEntry {
  ts: number;
  step: number;
  method: string;
  url: string;
  resourceType?: string;
  status?: number;
  statusText?: string;
  /** Set when the request never got a response (DNS, CORS, blocked, …). */
  error?: string;
}

export const MAX_ENTRIES = 200;

/** Drops query-string values (tokens, emails, …) so URLs are safe in reports. */
export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const keys = [...u.searchParams.keys()];
    u.hash = '';
    u.search = '';
    const base = u.toString();
    return keys.length ? `${base}?${[...new Set(keys)].map((k) => `${k}=…`).join('&')}` : base;
  } catch {
    return raw.slice(0, 200);
  }
}

/** Failures that should count against a "no errors" check. 4xx is often expected (e.g. favicon). */
export function isSeriousNetwork(n: NetworkEntry): boolean {
  return !!n.error || (n.status ?? 0) >= 500;
}

export function formatConsole(c: ConsoleEntry): string {
  const where = c.url
    ? ` (${c.url.split('/').pop()}${c.line !== undefined ? `:${c.line}` : ''})`
    : '';
  return `[console.${c.level}] ${c.text}${where}`;
}

export function formatNetwork(n: NetworkEntry): string {
  // Plain string surgery: re-parsing would percent-encode the "…" placeholders.
  const path = n.url.replace(/^[a-z]+:\/\/[^/]+/i, '') || '/';
  return `[network] ${n.method} ${path} → ${n.error ?? `${n.status} ${n.statusText ?? ''}`.trim()}`;
}

/** Short lines for the model: errors only, newest last, bounded. */
export function issuesForModel(
  console: ConsoleEntry[],
  network: NetworkEntry[],
  max = 6,
): string[] {
  const items = [
    ...console
      .filter((c) => c.level === 'error')
      .map((c) => ({ ts: c.ts, line: formatConsole(c) })),
    ...network.map((n) => ({ ts: n.ts, line: formatNetwork(n) })),
  ].sort((a, b) => a.ts - b.ts);
  return items.slice(-max).map((i) => i.line.slice(0, 300));
}
