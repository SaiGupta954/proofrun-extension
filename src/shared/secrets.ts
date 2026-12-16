/**
 * Test secrets: values such as TEST_PASSWORD that tests refer to as
 * {{TEST_PASSWORD}}. They live only in chrome.storage.local. The model only
 * ever sees the placeholder; the real value is swapped in right before an
 * action runs, and masked back out of everything the model, the UI and
 * exports receive.
 */
export type SecretMap = Record<string, string>;

export interface SecretStore {
  global: SecretMap;
  /** Per-project values override global ones with the same name. */
  projects: Record<string, SecretMap>;
}

export const SECRETS_KEY = 'proofrun:secrets';
export const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;
/** Values shorter than this are not masked: "1" would mask every digit on the page. */
export const MIN_MASK_LENGTH = 3;

export const emptyStore = (): SecretStore => ({ global: {}, projects: {} });

export async function loadSecretStore(): Promise<SecretStore> {
  const raw = (await chrome.storage.local.get(SECRETS_KEY))[SECRETS_KEY] as
    Partial<SecretStore> | undefined;
  return { global: raw?.global ?? {}, projects: raw?.projects ?? {} };
}

export async function saveSecretStore(store: SecretStore): Promise<void> {
  await chrome.storage.local.set({ [SECRETS_KEY]: store });
}

export function resolveSecrets(store: SecretStore, projectId?: string): SecretMap {
  return { ...store.global, ...(projectId ? store.projects[projectId] : undefined) };
}

export async function loadSecrets(projectId?: string): Promise<SecretMap> {
  return resolveSecrets(await loadSecretStore(), projectId);
}

/** Placeholder names a text refers to. */
export function placeholdersIn(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!))];
}

/** Replaces {{NAME}} with its value. Unknown names are left as they are and reported. */
export function substitute(
  text: string,
  secrets: SecretMap,
): { text: string; used: string[]; missing: string[] } {
  const used = new Set<string>();
  const missing = new Set<string>();
  const out = text.replace(PLACEHOLDER, (whole, name: string) => {
    const value = secrets[name];
    if (value === undefined) {
      missing.add(name);
      return whole;
    }
    used.add(name);
    return value;
  });
  return { text: out, used: [...used], missing: [...missing] };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds a masker that replaces every secret value with its {{NAME}} placeholder. */
export function makeMasker(secrets: SecretMap): (text: string) => string {
  const entries = Object.entries(secrets)
    .filter(([, v]) => v.length >= MIN_MASK_LENGTH)
    // Longest first, so "hunter2!" is masked before its prefix "hunter2".
    .sort((a, b) => b[1].length - a[1].length);
  if (!entries.length) return (t) => t;
  const re = new RegExp(entries.map(([, v]) => escapeRe(v)).join('|'), 'g');
  const byValue = new Map(entries.map(([k, v]) => [v, k]));
  // URL-encoded forms show up in network URLs (e.g. user%40test.com).
  const encoded = entries
    .map(([k, v]) => [k, encodeURIComponent(v)] as const)
    .filter(([k, e]) => e !== secrets[k]);
  const reEnc = encoded.length
    ? new RegExp(encoded.map(([, e]) => escapeRe(e)).join('|'), 'g')
    : null;
  const byEnc = new Map(encoded.map(([k, e]) => [e, k]));
  return (text) => {
    let out = text.replace(re, (m) => `{{${byValue.get(m)}}}`);
    if (reEnc) out = out.replace(reEnc, (m) => `{{${byEnc.get(m)}}}`);
    return out;
  };
}

/** Masks every string inside a JSON-like value (objects, arrays). Returns a copy. */
export function maskDeep<T>(value: T, mask: (s: string) => string): T {
  if (typeof value === 'string') return mask(value) as T;
  if (Array.isArray(value)) return value.map((v) => maskDeep(v, mask)) as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = maskDeep(v, mask);
    return out as T;
  }
  return value;
}
