import type { Plan } from '@/agent/schemas';
import type { Action } from './actions';
import type { Fingerprint } from './fingerprint';
import type { ReplayState } from './replay';
import type { ProviderId } from './settings';
import type { ConsoleEntry, NetworkEntry } from './telemetry';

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
  /** Element the action used, for the replay cache. */
  target?: Fingerprint;
  /** Elements an assertion cited, for the replay cache. */
  evidenceTargets?: Fingerprint[];
  /** Why the replay handed this step to the AI. */
  healed?: string;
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

export interface RunMeta {
  /** Saved test this run came from. */
  testId?: string;
  projectId?: string;
  /** Set when the run is part of a suite run. */
  suiteRunId?: string;
}

export interface RunRecord extends RunMeta {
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
  /** site: asking to let the agent use a site that is not on the allowed list. */
  pendingConfirm?: { step: number; label: string; site?: string; answer?: boolean };
  /** Sites the user declined during this run; their pages stay hidden from the model. */
  deniedHosts?: string[];
  explanation?: string;
  /** Element list the model saw last; used by "Explain failure". */
  lastPageText?: string;
  console: ConsoleEntry[];
  network: NetworkEntry[];
  /** on: captured; off: disabled in settings; lost: debugger detached mid-run; failed: could not attach. */
  telemetry: 'on' | 'off' | 'lost' | 'failed';
  telemetryError?: string;
  /** Set while the offscreen recorder is running. */
  recording?: { startedAt: number; mimeType: string };
  video?: { id: string; startedAt: number; durationMs: number; bytes: number; mimeType: string };
  videoError?: string;
  /** Set when the run started from a saved test's replay cache. */
  replay?: ReplayState;
  /** Names of the secrets the run filled in (never the values). */
  secretsUsed?: string[];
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
