import type { SuiteRun } from './library';

/** The suite run in progress (or just finished), in chrome.storage.session. */
const KEY = 'proofrun:suite';

export async function getActiveSuite(): Promise<SuiteRun | null> {
  return ((await chrome.storage.session.get(KEY))[KEY] as SuiteRun | undefined) ?? null;
}

export async function setActiveSuite(s: SuiteRun | null): Promise<void> {
  if (s) await chrome.storage.session.set({ [KEY]: s });
  else await chrome.storage.session.remove(KEY);
}

export function watchActiveSuite(cb: (s: SuiteRun | null) => void): () => void {
  const l = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'session' && KEY in changes)
      cb((changes[KEY]?.newValue as SuiteRun | undefined) ?? null);
  };
  chrome.storage.onChanged.addListener(l);
  return () => chrome.storage.onChanged.removeListener(l);
}
