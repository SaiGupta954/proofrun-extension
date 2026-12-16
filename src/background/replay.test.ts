import { describe, expect, it } from 'vitest';
import type { ElementInfo, Observation } from '@/shared/dom';
import { fingerprint } from '@/shared/fingerprint';
import type { ReplayState } from '@/shared/replay';
import { replayNext } from './replay';

const rect = { x: 0, y: 0, w: 1, h: 1 };
const obs = (elements: ElementInfo[]): Observation => ({
  url: 'u',
  title: '',
  viewport: { w: 1, h: 1 },
  scroll: { y: 0, maxY: 0 },
  elements,
  truncated: false,
  tookMs: 0,
});
const total = (name: string, ref = 'e1'): ElementInfo => ({
  ref,
  kind: 'text',
  role: 'text',
  name,
  tag: 'p',
  rect,
});

describe('replayNext checks', () => {
  const before = obs([total('Order total: $25.00')]);
  const state = (): ReplayState => ({
    cursor: 0,
    active: true,
    replayed: 0,
    aiChecks: 0,
    steps: [
      {
        label: 'Checking total',
        action: {
          type: 'assert',
          description: 'Total is $25.00',
          expected: '$25.00',
          actual: '$25.00',
          pass: true,
          evidenceRefs: ['e1'],
        },
        evidence: [fingerprint(before.elements[0]!, before)],
      },
    ],
  });

  it('re-verifies a check against the current page', () => {
    const r = replayNext(state(), obs([total('Order total: $25.00', 'e7')]));
    expect(r).toMatchObject({
      kind: 'replay',
      decision: { action: { type: 'assert', evidenceRefs: ['e7'], pass: true } },
    });
  });

  it('never replays a pass when the value changed', () => {
    const r = replayNext(state(), obs([total('Order total: $27.50', 'e7')]));
    expect(r).toMatchObject({
      kind: 'check',
      reason: expect.stringMatching(/"\$25.00" does not appear/),
    });
  });

  const noErrors = (description: string) => {
    const s = state();
    s.steps[0] = {
      label: description,
      action: {
        type: 'assert',
        description,
        expected: 'ok',
        actual: 'ok',
        pass: true,
        evidenceRefs: [],
      },
    };
    return s;
  };

  it('replays "no errors" checks unless the page shows an error', () => {
    const s = noErrors('No errors appear');
    expect(replayNext(s, obs([total('Order total: $25.00')])).kind).toBe('replay');
    expect(replayNext(s, obs([total('Something went wrong. Try again.')]))).toMatchObject({
      kind: 'check',
      reason: expect.stringMatching(/went wrong/),
    });
    expect(replayNext(s, obs([{ ...total('Card declined'), role: 'alert' }])).kind).toBe('check');
  });

  it('hands other checks without evidence to the AI', () => {
    expect(replayNext(noErrors('The layout looks tidy'), obs([])).kind).toBe('check');
  });

  it('reports the end of the cache as a miss', () => {
    const s = state();
    s.cursor = 1;
    expect(replayNext(s, obs([]))).toMatchObject({ kind: 'miss' });
  });

  it('needs every word seen last time, not just most of them', () => {
    const b = obs([total('Hello there friend Ada')]);
    const s: ReplayState = {
      cursor: 0,
      active: true,
      replayed: 0,
      aiChecks: 0,
      steps: [
        {
          label: 'Greeting',
          action: {
            type: 'assert',
            description: 'Greets the user',
            expected: 'greeting',
            actual: 'Hello there friend Ada',
            pass: true,
            evidenceRefs: ['e1'],
          },
          evidence: [fingerprint(b.elements[0]!, b)],
        },
      ],
    };
    expect(replayNext(s, obs([total('Hello there friend Ada')])).kind).toBe('replay');
    expect(replayNext(s, obs([total('Hello there friend Bob')]))).toMatchObject({
      kind: 'check',
      reason: expect.stringMatching(/"ada" is gone/),
    });
  });
});
