import { describe, expect, it } from 'vitest';
import { decisionSchema } from './schemas';
import { extractJson, normalizeDecision } from './json';

describe('extractJson', () => {
  it('handles plain, fenced and chatty replies', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Sure!\n```json\n{"a": {"b": "}"}}\n```')).toEqual({ a: { b: '}' } });
    expect(extractJson('Here you go: {"a":"x \\" y"} thanks')).toEqual({ a: 'x " y' });
  });
  it('throws when there is no object', () => {
    expect(() => extractJson('no json here')).toThrow();
    expect(() => extractJson('{"a": 1')).toThrow();
  });
});

describe('normalizeDecision', () => {
  it('wraps a top-level action and fixes refs', () => {
    const d = decisionSchema.parse(normalizeDecision({ thought: 't', type: 'click', ref: 12 }));
    expect(d.action).toEqual({ type: 'click', ref: 'e12' });
    const d2 = decisionSchema.parse(
      normalizeDecision({ action: { type: 'type', ref: '[e3]', text: 'hi' } }),
    );
    expect(d2.action).toMatchObject({ ref: 'e3', clear: true });
  });
  it('coerces string booleans and numeric evidence refs on asserts', () => {
    const d = decisionSchema.parse(
      normalizeDecision({
        action: {
          type: 'assert',
          description: 'd',
          expected: 'e',
          actual: 'a',
          pass: 'true',
          evidenceRefs: [4, '[e5]'],
        },
      }),
    );
    expect(d.action).toMatchObject({ pass: true, evidenceRefs: ['e4', 'e5'] });
  });
});
