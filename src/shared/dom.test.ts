import { describe, expect, it } from 'vitest';
import { formatElement, formatObservation, type ElementInfo } from './dom';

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
