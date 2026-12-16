import type { Plan } from '@/agent/schemas';
import type { Action } from './actions';
import type { Fingerprint } from './fingerprint';
import type { RunRecord } from './run';

/**
 * The replay cache of a saved test: the steps of its last passing run, with
 * fingerprints instead of refs. Placeholders like {{TEST_PASSWORD}} stay as
 * placeholders. It is only valid for the exact test text and plan it was
 * recorded with.
 */
export interface CachedStep {
  action: Action;
  label: string;
  /** Element the action used. */
  target?: Fingerprint;
  /** Elements an assertion cited as evidence. */
  evidence?: Fingerprint[];
}

export interface ReplayCache {
  version: 1;
  key: string;
  runId: string;
  createdAt: number;
  steps: CachedStep[];
}

/** What the run is doing with the cache. */
export interface ReplayState {
  steps: CachedStep[];
  cursor: number;
  /** False once the AI has taken over for good. */
  active: boolean;
  replayed: number;
  /** Checks the replay handed to the AI (the page did not change). */
  aiChecks: number;
  healed?: { step: number; reason: string };
}

/** FNV-1a over the test text and plan (title excluded: renaming keeps the cache). */
export function cacheKey(test: string, plan: Plan): string {
  const s = JSON.stringify([
    test.trim(),
    plan.steps.map((x) => x.trim()),
    plan.assertions.map((x) => x.trim()),
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Builds a cache from a passing run: the steps that worked, in order, ending with done. */
export function buildCache(run: RunRecord): ReplayCache | null {
  if (run.status !== 'passed') return null;
  const steps: CachedStep[] = [];
  for (const s of run.steps) {
    const a = s.action;
    if (!a || a.type === 'fail') continue;
    const worked = a.type === 'assert' ? s.status === 'pass' : s.status === 'ok';
    if (!worked) continue;
    // Element actions without a fingerprint cannot be replayed safely.
    if ('ref' in a && a.ref && !s.target) return null;
    steps.push({ action: a, label: s.label, target: s.target, evidence: s.evidenceTargets });
  }
  if (steps.at(-1)?.action.type !== 'done') return null;
  return {
    version: 1,
    key: cacheKey(run.test, run.plan),
    runId: run.id,
    createdAt: Date.now(),
    steps,
  };
}
