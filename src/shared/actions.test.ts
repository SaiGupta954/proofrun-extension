import { describe, expect, it } from 'vitest';
import { actionSchema, describeAction, isBrowserAction } from './actions';

describe('action schema', () => {
  it('parses every action type', () => {
    const samples = [
      { type: 'click', ref: 'e1' },
      { type: 'type', ref: 'e2', text: 'hi' },
      { type: 'select', ref: 'e3', value: 'L' },
      { type: 'press', key: 'Enter' },
      { type: 'scroll', direction: 'down' },
      { type: 'navigate', url: '/cart' },
      { type: 'wait', ms: 500 },
      { type: 'assert', description: 'total', expected: '$25.00', actual: '$25.00', pass: true },
      { type: 'done', summary: 'ok' },
      { type: 'fail', reason: 'nope' },
    ];
    for (const s of samples) expect(actionSchema.safeParse(s).success, s.type).toBe(true);
  });

  it('defaults clear=true for type and evidenceRefs=[] for assert', () => {
    expect(actionSchema.parse({ type: 'type', ref: 'e2', text: 'x' })).toMatchObject({
      clear: true,
    });
    expect(
      actionSchema.parse({
        type: 'assert',
        description: 'd',
        expected: 'a',
        actual: 'a',
        pass: true,
      }),
    ).toMatchObject({
      evidenceRefs: [],
    });
  });

  it('rejects bad refs, unknown types and out-of-range waits', () => {
    expect(actionSchema.safeParse({ type: 'click', ref: '#submit' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'hover', ref: 'e1' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'wait', ms: 60_000 }).success).toBe(false);
  });

  it('classifies browser actions and describes them', () => {
    expect(isBrowserAction({ type: 'press', key: 'Tab' })).toBe(true);
    expect(isBrowserAction({ type: 'done', summary: '' })).toBe(false);
    expect(describeAction({ type: 'click', ref: 'e1' }, 'Add to cart')).toBe(
      'Clicking: Add to cart',
    );
    expect(describeAction({ type: 'type', ref: 'e1', text: 'x', clear: true })).toBe(
      'Typing into field',
    );
  });
});
