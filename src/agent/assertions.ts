import type { Action } from '@/shared/actions';
import type { Observation } from '@/shared/dom';

type AssertAction = Extract<Action, { type: 'assert' }>;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$€£.,%-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const tokens = (s: string) =>
  new Set(
    norm(s)
      .split(' ')
      .filter((t) => t.length > 1),
  );

/** Maps the model's assertion description back to a plan assertion index. */
export function matchAssertion(planAssertions: string[], description: string): number {
  const d = norm(description);
  const exact = planAssertions.findIndex((a) => norm(a) === d);
  if (exact >= 0) return exact;
  const tag = /^a(\d+)\b/.exec(d);
  if (tag && Number(tag[1]) >= 1 && Number(tag[1]) <= planAssertions.length)
    return Number(tag[1]) - 1;
  const dt = tokens(description);
  let best = -1;
  let bestScore = 0;
  planAssertions.forEach((a, i) => {
    const at = tokens(a);
    const inter = [...dt].filter((t) => at.has(t)).length;
    const score = inter / Math.max(1, Math.min(dt.size, at.size));
    if (score > bestScore) [best, bestScore] = [i, score];
  });
  return bestScore >= 0.6 ? best : -1;
}

/** Numbers, prices and percentages: the parts of "actual" that must match exactly. */
const KEY_TOKENS = /[$€£]?\d[\d,]*(?:\.\d+)?%?/g;
const NEGATIVE = /\b(no|not|none|without|never|absent|isn't|doesn't|don't|zero)\b/i;

export interface EvidenceVerdict {
  pass: boolean;
  evidence: string[];
  downgraded?: string;
}

/**
 * Enforces "never PASS without evidence": a passing assertion must cite
 * elements that exist on the page, and its quoted "actual" value must be
 * found in their text. Absence checks ("no errors") may pass without refs;
 * their evidence is the page snapshot and screenshot.
 */
export function verifyEvidence(a: AssertAction, obs: Observation): EvidenceVerdict {
  const cited = a.evidenceRefs
    .map((ref) => obs.elements.find((e) => e.ref === ref))
    .filter((e): e is NonNullable<typeof e> => !!e);
  const evidence = cited.map((e) => `[${e.ref}] ${e.name}${e.value ? ` = ${e.value}` : ''}`);
  if (!a.pass) return { pass: false, evidence };

  if (!cited.length) {
    if (NEGATIVE.test(`${a.description} ${a.expected}`))
      return {
        pass: true,
        evidence: ['(absence check: page snapshot and screenshot at this step)'],
      };
    return {
      pass: false,
      evidence,
      downgraded: 'No evidence: the model cited no elements on the current page.',
    };
  }

  const haystack = norm(cited.map((e) => `${e.name} ${e.value ?? ''}`).join(' '));
  const keys = (a.actual.match(KEY_TOKENS) ?? []).map(norm);
  // A key must appear whole: "$2" must not match "$25.00".
  const appears = (k: string) =>
    new RegExp(`(^|[^\\d.,])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d]|[.,]\\d)`).test(
      haystack,
    );
  const missingKey = keys.find((k) => !appears(k));
  if (missingKey)
    return {
      pass: false,
      evidence,
      downgraded: `"${missingKey}" does not appear in the cited elements.`,
    };
  if (!keys.length) {
    const at = tokens(a.actual);
    const found = [...at].filter((t) => haystack.includes(t)).length;
    if (at.size && found / at.size < 0.6)
      return {
        pass: false,
        evidence,
        downgraded: 'The quoted value does not match the cited elements.',
      };
  }
  return { pass: true, evidence };
}

const ERRORS_TOPIC = /\b(errors?|exceptions?|crash(es)?|fail(ures?|ed)?|broken)\b/i;

/** True for checks like "no errors appear" / "page loads without errors". */
export function isNoErrorsAssertion(text: string): boolean {
  return ERRORS_TOPIC.test(text) && NEGATIVE.test(text);
}

/**
 * A "no errors" check cannot pass while console errors or failed requests
 * were captured, whatever the model saw on screen.
 */
export function checkNoErrors(
  description: string,
  expected: string,
  issues: string[],
): string | undefined {
  if (!isNoErrorsAssertion(`${description} ${expected}`) || !issues.length) return undefined;
  return `${issues.length} console/network error(s) were captured, e.g. ${issues[0]}`;
}
