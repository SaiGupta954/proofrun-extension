/**
 * Allowed-domain matching. Patterns are hostnames, optionally with a leading
 * "*." wildcard that matches the bare domain and any subdomain. Ports and
 * schemes are ignored: "localhost" allows http://localhost:3000.
 */
export function hostnameOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return null;
  }
}

export function normalizePattern(pattern: string): string {
  let p = pattern.trim().toLowerCase();
  p = p.replace(/^[a-z]+:\/\//, ''); // drop scheme if pasted as a URL
  p = p.replace(/[/?#].*$/, ''); // drop path
  p = p.replace(/:\d+$/, ''); // drop port
  return p;
}

export function matchesPattern(hostname: string, pattern: string): boolean {
  const p = normalizePattern(pattern);
  if (!p) return false;
  if (p.startsWith('*.')) {
    const base = p.slice(2);
    return hostname === base || hostname.endsWith(`.${base}`);
  }
  return hostname === p;
}

export function isUrlAllowed(url: string, patterns: readonly string[]): boolean {
  const host = hostnameOf(url);
  return host !== null && patterns.some((p) => matchesPattern(host, p));
}

const LOCAL_SUFFIXES = ['.test', '.local', '.localhost', '.internal', '.example'];
const NON_PROD_LABELS =
  /(^|[.-])(staging|stage|stg|dev|develop|test|testing|qa|uat|sandbox|preview|demo)([.-]|\d|$)/;

/** Heuristic: true when a host looks like a live production site. */
export function looksLikeProduction(url: string): boolean {
  const host = hostnameOf(url);
  if (!host) return false;
  if (host === 'localhost' || host === '::1') return false;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return false;
  if (LOCAL_SUFFIXES.some((s) => host.endsWith(s))) return false;
  // Only look at subdomain labels, not the registrable domain itself.
  const sub = host.split('.').slice(0, -2).join('.');
  return !NON_PROD_LABELS.test(sub);
}
