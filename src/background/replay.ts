import { isNoErrorsAssertion, verifyEvidence } from '@/agent/assertions';
import type { Decision } from '@/agent/schemas';
import type { Observation } from '@/shared/dom';
import { EVIDENCE_THRESHOLD, matchFingerprint } from '@/shared/fingerprint';
import type { ReplayState } from '@/shared/replay';

/**
 * Next step from the replay cache, without calling the model:
 * - replay: run this decision (refs re-resolved by fingerprint).
 * - check:  an assertion the cache cannot verify on its own; the AI checks
 *           it, and replay continues afterwards (checks do not change the page).
 * - miss:   the page no longer matches; the AI takes over for the rest.
 */
export type ReplayNext =
  | { kind: 'replay'; decision: Decision }
  | { kind: 'check'; reason: string }
  | { kind: 'miss'; reason: string };

const ERROR_TEXT =
  /\b(error|exception|failed|failure|went wrong|not valid|invalid|cannot|can't|unable|denied|forbidden|not found|500|404)\b/i;

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}$€£.,%-]+/u)
      .map((w) => w.replace(/^[.,]+|[.,]+$/g, ''))
      .filter(Boolean),
  );

export function replayNext(state: ReplayState, obs: Observation): ReplayNext {
  const cached = state.steps[state.cursor];
  if (!cached) return { kind: 'miss', reason: 'The cached steps ended before the test finished.' };
  const a = cached.action;
  const thought = 'Same step as the last passing run.';

  if (a.type === 'done') return { kind: 'replay', decision: { thought, action: a } };

  if (a.type === 'assert') {
    // "No errors" needs no element: the loop fails it on captured console and
    // network errors. Anything on screen that looks like an error goes to the AI.
    if (!cached.evidence?.length && isNoErrorsAssertion(`${a.description} ${a.expected}`)) {
      const shown = obs.elements.find(
        (e) => e.role === 'alert' || (e.kind === 'text' && ERROR_TEXT.test(e.name)),
      );
      if (!shown) return { kind: 'replay', decision: { thought, action: a } };
      return {
        kind: 'check',
        reason: `The page shows "${shown.name.slice(0, 80)}", so the AI checked for errors.`,
      };
    }
    if (!cached.evidence?.length)
      return {
        kind: 'check',
        reason: 'This check has no element to re-read, so the AI looked at the page.',
      };
    const refs: string[] = [];
    for (const fp of cached.evidence) {
      const m = matchFingerprint(fp, obs, EVIDENCE_THRESHOLD);
      if (m.ref === null)
        return { kind: 'check', reason: `${m.reason} The AI re-checked instead.` };
      refs.push(m.ref);
    }
    // Same claim, same quoted value, current elements: it must still hold.
    const action = { ...a, pass: true, evidenceRefs: refs };
    const verdict = verifyEvidence(action, obs);
    if (!verdict.pass)
      return {
        kind: 'check',
        reason: `The cached check no longer holds (${verdict.downgraded}) The AI re-checked it.`,
      };
    // Stricter than a model's claim: every word of the value seen last time must still be there.
    const seen = words(
      refs
        .map((r) => obs.elements.find((e) => e.ref === r))
        .map((e) => `${e?.name ?? ''} ${e?.value ?? ''}`)
        .join(' '),
    );
    const missing = [...words(a.actual)].filter((w) => !seen.has(w));
    if (missing.length)
      return {
        kind: 'check',
        reason: `The cached check no longer holds ("${missing.join(' ')}" is gone). The AI re-checked it.`,
      };
    return { kind: 'replay', decision: { thought, action } };
  }

  if ('ref' in a && a.ref) {
    if (!cached.target)
      return { kind: 'miss', reason: 'The cached step has no element description.' };
    const m = matchFingerprint(cached.target, obs);
    if (m.ref === null) return { kind: 'miss', reason: m.reason };
    return { kind: 'replay', decision: { thought, action: { ...a, ref: m.ref } } };
  }
  // navigate, scroll, wait, press without a target
  return { kind: 'replay', decision: { thought, action: a } };
}
