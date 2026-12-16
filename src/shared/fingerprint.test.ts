import { describe, expect, it } from 'vitest';
import type { ElementInfo, Observation } from './dom';
import { fingerprint, matchFingerprint } from './fingerprint';

let n = 0;
const el = (over: Partial<ElementInfo>): ElementInfo => ({
  ref: `e${++n}`,
  kind: 'interactive',
  role: 'button',
  name: '',
  tag: 'button',
  rect: { x: 10, y: 10, w: 80, h: 30 },
  ...over,
});
const obs = (elements: ElementInfo[], scrollY = 0): Observation => ({
  url: 'http://l/',
  title: '',
  viewport: { w: 1000, h: 800 },
  scroll: { y: scrollY, maxY: 2000 },
  elements,
  truncated: false,
  tookMs: 1,
});

describe('fingerprints', () => {
  it('finds the same element after refs and layout change', () => {
    const before = obs([
      el({ name: 'Email', role: 'textbox', tag: 'input', type: 'email' }),
      el({ name: 'Sign in', rect: { x: 10, y: 200, w: 80, h: 30 } }),
    ]);
    const fp = fingerprint(before.elements[1]!, before);
    const after = obs([
      el({ name: 'Forgot password?', role: 'link', tag: 'a', href: '/forgot' }),
      el({ name: 'Email', role: 'textbox', tag: 'input' }),
      el({ name: 'Sign in', rect: { x: 10, y: 260, w: 80, h: 30 } }),
    ]);
    expect(matchFingerprint(fp, after)).toMatchObject({ ref: after.elements[2]!.ref });
  });

  it('matches text with changed numbers (for checks) and tolerates renamed buttons only by role', () => {
    const before = obs([el({ kind: 'text', role: 'text', tag: 'p', name: 'Order total: $25.00' })]);
    const fp = fingerprint(before.elements[0]!, before);
    const after = obs([el({ kind: 'text', role: 'text', tag: 'p', name: 'Order total: $27.50' })]);
    expect(matchFingerprint(fp, after).ref).toBe(after.elements[0]!.ref);

    const btn = obs([el({ name: 'Checkout' })]);
    const renamed = obs([el({ name: 'Proceed to payment' })]);
    expect(matchFingerprint(fingerprint(btn.elements[0]!, btn), renamed)).toMatchObject({
      ref: null,
      reason: expect.stringMatching(/Could not find the button "Checkout"/),
    });
  });

  it('uses the original order to pick among identical elements', () => {
    const mk = () =>
      obs([
        el({ name: 'Add to cart', rect: { x: 10, y: 100, w: 1, h: 1 } }),
        el({ name: 'Add to cart', rect: { x: 10, y: 300, w: 1, h: 1 } }),
        el({ name: 'Add to cart', rect: { x: 10, y: 500, w: 1, h: 1 } }),
      ]);
    const before = mk();
    const fp = fingerprint(before.elements[1]!, before);
    expect(fp.nth).toBe(1);
    const after = mk();
    expect(matchFingerprint(fp, after).ref).toBe(after.elements[1]!.ref);
  });

  it('ignores disabled controls and wrong roles', () => {
    const before = obs([el({ name: 'Pay now' })]);
    const fp = fingerprint(before.elements[0]!, before);
    expect(matchFingerprint(fp, obs([el({ name: 'Pay now', disabled: true })])).ref).toBeNull();
    expect(
      matchFingerprint(fp, obs([el({ name: 'Pay now', role: 'heading', tag: 'h2', kind: 'text' })]))
        .ref,
    ).toBeNull();
    expect(
      matchFingerprint(fp, obs([el({ name: 'Pay now', role: 'link', tag: 'a' })])).ref,
    ).not.toBeNull();
  });
});
