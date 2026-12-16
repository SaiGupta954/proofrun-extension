/**
 * Run control state (running / paused / stopping), kept in
 * chrome.storage.session so it survives service-worker restarts and every
 * extension page sees the same value.
 */
export type ControlStatus = 'idle' | 'running' | 'paused' | 'stopping';

export interface ControlState {
  status: ControlStatus;
  tabId?: number;
  source?: 'debug' | 'run';
  label?: string;
  step?: number;
  maxSteps?: number;
}

const KEY = 'proofrun:control';
export const IDLE: ControlState = { status: 'idle' };

export async function getControl(): Promise<ControlState> {
  const r = await chrome.storage.session.get(KEY);
  return (r[KEY] as ControlState | undefined) ?? IDLE;
}

export async function setControl(next: ControlState): Promise<void> {
  await chrome.storage.session.set({ [KEY]: next });
}

export function watchControl(cb: (s: ControlState) => void): () => void {
  const l = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'session' && KEY in changes)
      cb((changes[KEY]?.newValue as ControlState | undefined) ?? IDLE);
  };
  chrome.storage.onChanged.addListener(l);
  return () => chrome.storage.onChanged.removeListener(l);
}
