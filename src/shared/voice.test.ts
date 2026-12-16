import { describe, expect, it } from 'vitest';
import type { SuiteRun } from './library';
import type { RunRecord } from './run';
import { pickVoice, runSentence, speakable, suiteSentence } from './voice';

const assertion = (description: string, pass: boolean, actual: string, planIndex = 0) => ({
  planIndex,
  description,
  expected: '',
  actual,
  pass,
  evidenceRefs: [],
  evidence: [],
  step: 1,
});
const run = (over: Partial<RunRecord>): RunRecord =>
  ({
    plan: { title: 'Login works', steps: [], assertions: [] },
    status: 'passed',
    assertions: [],
    steps: [],
    llmCalls: 3,
    ...over,
  }) as unknown as RunRecord;

describe('spoken results', () => {
  it('never reads a secret value: placeholders become words', () => {
    expect(speakable('Typed {{TEST_PASSWORD}} into Password')).toBe(
      'Typed test password into Password',
    );
    expect(speakable('Open https://localhost:4173/#/cart now')).toBe('Open a link now');
  });

  it('says what passed, and when it came from the cache', () => {
    expect(
      runSentence(run({ assertions: [assertion('Welcome shown', true, 'Welcome back')] })),
    ).toBe('Login works: passed. 1 check passed.');
    expect(
      runSentence(
        run({
          llmCalls: 0,
          replay: { replayed: 4, aiChecks: 0, active: true, cursor: 4, steps: [] },
        }),
      ),
    ).toMatch(/Replayed from cache/);
    expect(
      runSentence(
        run({
          replay: {
            replayed: 2,
            aiChecks: 0,
            active: false,
            cursor: 2,
            steps: [],
            healed: { step: 3, reason: 'x' },
          },
        }),
      ),
    ).toMatch(/Self-healed at step 3/);
  });

  it('says the first failing check and what was seen, using the latest result', () => {
    const r = run({
      status: 'failed',
      assertions: [
        assertion('The total is $25.00', false, 'Total $26.00', 1),
        assertion('The total is $25.00', false, 'Total $27.50', 1),
        assertion('No errors appear', false, '(never checked)', 2),
      ],
    });
    expect(runSentence(r)).toBe(
      'Login works: failed. The total is $25.00. Saw: Total $27.50. 1 more check also failed.',
    );
  });

  it('keeps long sentences short', () => {
    const r = run({ status: 'error', error: 'word '.repeat(200) });
    expect(runSentence(r).length).toBeLessThanOrEqual(222);
  });

  it('summarizes a suite', () => {
    const suite = {
      name: 'Demo smoke',
      status: 'failed',
      items: [
        { testId: 'a', name: 'Login works', status: 'passed' },
        { testId: 'b', name: 'Cart total', status: 'failed' },
        { testId: 'c', name: 'Search', status: 'skipped' },
      ],
    } as SuiteRun;
    expect(suiteSentence(suite)).toBe(
      'Suite Demo smoke: 1 test failed, 1 passed. First failure: Cart total.',
    );
    expect(suiteSentence({ ...suite, status: 'passed', items: [suite.items[0]!] })).toBe(
      'Suite Demo smoke: all 1 test passed.',
    );
  });

  it('picks a clear local voice, never a novelty or online one', () => {
    const v = (voiceName: string, lang = 'en-US', remote = false) => ({ voiceName, lang, remote });
    expect(
      pickVoice([v('Bad News'), v('Bells'), v('Google US English', 'en-US', true), v('Samantha')]),
    ).toBe('Samantha');
    expect(pickVoice([v('Boing'), v('Zoe (Premium)')])).toBe('Zoe (Premium)');
    expect(pickVoice([v('Google US English', 'en-US', true)])).toBeNull();
    expect(pickVoice([v('Daniel', 'en-GB'), v('Alex')], 'en-GB')).toBe('Daniel');
  });
});
