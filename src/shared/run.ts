import type { Plan } from '@/agent/schemas';
import type { Action } from './actions';
import type { ProviderId } from './settings';

/**
 * A test run as the UI sees it. The active run lives in
 * chrome.storage.session (survives service-worker restarts); finished runs
 * are also written to IndexedDB. Screenshots are referenced by media id.
 */
export type RunStatus = 'running' | 'passed' | 'failed' | 'stopped' | 'error';
export type StepStatus = 'thinking' | 'running' | 'ok' | 'failed' | 'blocked' | 'pass' | 'fail';

export interface RunStep {
  index: number;
  label: string;
  thought?: string;
  action?: Action;
  status: StepStatus;
  message?: string;
  startedAt: number;
  endedAt?: number;
  screenshotId?: string;
  url: string;
  source: 'ai' | 'replay';
  retried?: boolean;
}

export interface AssertionResult {
  /** Index into plan.assertions, or -1 for a check the plan did not list. */
  planIndex: number;
  description: string;
  expected: string;
  actual: string;
  pass: boolean;
  evidenceRefs: string[];
  /** Text of the cited elements at the time of the check. */
  evidence: string[];
  /** Why a claimed PASS was turned into a FAIL. */
  downgraded?: string;
  step: number;
  screenshotId?: string;
}

export interface RunRecord {
  id: string;
  test: string;
  plan: Plan;
  tabId: number;
  startUrl: string;
  status: RunStatus;
  startedAt: number;
  endedAt?: number;
  provider: ProviderId;
  model: string;
  vision: boolean;
  maxSteps: number;
  steps: RunStep[];
  assertions: AssertionResult[];
  summary?: string;
  error?: string;
  usage: { input: number; output: number };
  llmCalls: number;
  /** Page text that tried to instruct the agent. */
  injectionFlags: string[];
  pendingConfirm?: { step: number; label: string; answer?: boolean };
  explanation?: string;
  /** Element list the model saw last; used by "Explain failure". */
  lastPageText?: string;
}

const KEY = 'proofrun:activeRun';

export async function getActiveRun(): Promise<RunRecord | null> {
  const r = await chrome.storage.session.get(KEY);
  return (r[KEY] as RunRecord | undefined) ?? null;
}

export async function setActiveRun(run: RunRecord | null): Promise<void> {
  if (run) await chrome.storage.session.set({ [KEY]: run });
  else await chrome.storage.session.remove(KEY);
}

export function watchActiveRun(cb: (run: RunRecord | null) => void): () => void {
  const l = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'session' && KEY in changes)
      cb((changes[KEY]?.newValue as RunRecord | undefined) ?? null);
  };
  chrome.storage.onChanged.addListener(l);
  return () => chrome.storage.onChanged.removeListener(l);
}

export const isFinished = (s: RunStatus) => s !== 'running';
