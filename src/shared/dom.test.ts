import { describe, expect, it } from 'vitest';
import {
  fitObservation,
  formatElement,
  formatObservation,
  type ElementInfo,
  type Observation,
} from './dom';

const rect = { x: 0, y: 0, w: 10, h: 10 };

describe('observation formatting', () => {
  it('formats controls compactly', () => {
    const e: ElementInfo = {
      ref: 'e4',
      kind: 'interactive',
      role: 'textbox',
      name: 'Email',
      tag: 'input',
      type: 'email',
      value: '',
      placeholder: 'you@example.com',
      required: true,
      rect,
    };
    expect(formatElement(e)).toBe(
      '[e4] textbox "Email" type=email placeholder="you@example.com" required',
    );
  });

  it('formats headings, selects and offscreen elements', () => {
    expect(
      formatElement({
        ref: 'e1',
        kind: 'text',
        role: 'heading',
        level: 2,
        name: 'Cart',
        tag: 'h2',
        rect,
      }),
    ).toBe('[e1] heading(2) "Cart"');
    expect(
      formatElement({
        ref: 'e9',
        kind: 'interactive',
        role: 'combobox',
        name: 'Size',
        tag: 'select',
        value: 'M',
        options: ['S', 'M'],
        offscreen: true,
        rect,
      }),
    ).toBe('[e9] combobox "Size" value="M" options=["S", "M"] (offscreen)');
  });

  it('includes page context', () => {
    const text = formatObservation({
      url: 'http://localhost:3000/',
      title: 'Shop',
      viewport: { w: 800, h: 600 },
      scroll: { y: 0, maxY: 1200 },
      elements: [
        { ref: 'e1', kind: 'interactive', role: 'button', name: 'Buy', tag: 'button', rect },
      ],
      truncated: true,
      tookMs: 3,
    });
    expect(text).toContain('URL: http://localhost:3000/');
    expect(text).toContain('[e1] button "Buy"');
    expect(text).toContain('more elements not shown');
  });
});

describe('fitObservation', () => {
  const el = (ref: string, over: Partial<ElementInfo> = {}): ElementInfo => ({
    ref,
    kind: 'text',
    role: 'text',
    name: `Item ${ref} `.repeat(4).trim(),
    tag: 'p',
    rect,
    ...over,
  });
  const obs = (elements: ElementInfo[]): Observation => ({
    url: 'u',
    title: 't',
    viewport: { w: 1, h: 1 },
    scroll: { y: 0, maxY: 0 },
    elements,
    truncated: false,
    tookMs: 0,
  });

  it('leaves a page that fits untouched', () => {
    const o = obs([el('e1'), el('e2')]);
    expect(fitObservation(o, 10_000)).toEqual(o);
  });

  it('keeps on-screen controls first, in page order, and marks the cut', () => {
    const o = obs([
      el('e1'),
      el('e2', { kind: 'interactive', role: 'button', offscreen: true }),
      el('e3'),
      el('e4', { kind: 'interactive', role: 'button' }),
      el('e5', { offscreen: true }),
    ]);
    const one = formatElement(o.elements[3]!).length + 1;
    const fitted = fitObservation(o, one * 2 + 4);
    expect(fitted.truncated).toBe(true);
    expect(fitted.elements.map((e) => e.ref)).toEqual(['e1', 'e4']);
  });

  it('shortens very long names', () => {
    const o = obs([el('e1', { name: 'x'.repeat(500) })]);
    expect(fitObservation(o, 10_000).elements[0]!.name).toHaveLength(160);
  });
});
