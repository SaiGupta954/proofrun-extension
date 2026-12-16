import { describe, expect, it } from 'vitest';
import type { Observation } from '@/shared/dom';
import { matchAssertion, verifyEvidence } from './assertions';

const rect = { x: 0, y: 0, w: 1, h: 1 };
const obs: Observation = {
  url: 'http://localhost:3000/checkout',
  title: 'Checkout',
  viewport: { w: 1, h: 1 },
  scroll: { y: 0, maxY: 0 },
  truncated: false,
  tookMs: 1,
  elements: [
    { ref: 'e1', kind: 'text', role: 'text', name: 'Order total: $25.00', tag: 'p', rect },
    {
      ref: 'e2',
      kind: 'interactive',
      role: 'textbox',
      name: 'Qty',
      tag: 'input',
      value: '2',
      rect,
    },
    { ref: 'e3', kind: 'text', role: 'heading', name: 'Thanks for your order', tag: 'h1', rect },
  ],
};
const assert = (over: object) => ({
  type: 'assert' as const,
  description: 'Total is $25.00',
  expected: '$25.00',
  actual: '$25.00',
  pass: true,
  evidenceRefs: ['e1'],
  ...over,
});

describe('verifyEvidence', () => {
  it('passes when the cited element shows the value', () => {
    expect(verifyEvidence(assert({}), obs)).toMatchObject({
      pass: true,
      evidence: ['[e1] Order total: $25.00'],
    });
  });
  it('fails a PASS with no cited elements', () => {
    expect(verifyEvidence(assert({ evidenceRefs: [] }), obs).downgraded).toMatch(/No evidence/);
    expect(verifyEvidence(assert({ evidenceRefs: ['e99'] }), obs).pass).toBe(false);
  });
  it('fails when numbers do not match, including prefixes', () => {
    expect(verifyEvidence(assert({ actual: '$35.00' }), obs).pass).toBe(false);
    expect(verifyEvidence(assert({ actual: '$2' }), obs).pass).toBe(false);
    expect(verifyEvidence(assert({ actual: '25.00' }), obs).pass).toBe(true);
  });
  it('checks words when there are no numbers', () => {
    expect(
      verifyEvidence(assert({ actual: 'Thanks for your order', evidenceRefs: ['e3'] }), obs).pass,
    ).toBe(true);
    expect(
      verifyEvidence(assert({ actual: 'Payment failed', evidenceRefs: ['e3'] }), obs).pass,
    ).toBe(false);
  });
  it('allows absence checks without refs, and keeps honest FAILs', () => {
    expect(
      verifyEvidence(
        assert({
          description: 'No errors are shown',
          expected: 'no errors',
          actual: 'none visible',
          evidenceRefs: [],
        }),
        obs,
      ).pass,
    ).toBe(true);
    const honest = verifyEvidence(assert({ pass: false, actual: '$35.00' }), obs);
    expect(honest.pass).toBe(false);
    expect(honest.downgraded).toBeUndefined();
  });
});

describe('matchAssertion', () => {
  const plan = ['Cart total shows $25.00', 'No error messages are visible'];
  it('matches exact, tagged and paraphrased descriptions', () => {
    expect(matchAssertion(plan, 'cart total shows $25.00')).toBe(0);
    expect(matchAssertion(plan, 'A2: errors')).toBe(1);
    expect(matchAssertion(plan, 'No error messages visible')).toBe(1);
    expect(matchAssertion(plan, 'The logo is blue')).toBe(-1);
  });
});

describe('no-errors checks', async () => {
  const { checkNoErrors, isNoErrorsAssertion } = await import('./assertions');
  it('recognises "no errors" style assertions', () => {
    expect(isNoErrorsAssertion('No errors appear')).toBe(true);
    expect(isNoErrorsAssertion('The page loads without errors')).toBe(true);
    expect(isNoErrorsAssertion('An error message is shown for a bad password')).toBe(false);
    expect(isNoErrorsAssertion('Cart total is $25')).toBe(false);
  });
  it('downgrades only when issues exist', () => {
    expect(checkNoErrors('No errors appear', 'none', [])).toBeUndefined();
    expect(checkNoErrors('No errors appear', 'none', ['[network] POST /api → 500'])).toMatch(
      /1 console\/network error/,
    );
  });
});
