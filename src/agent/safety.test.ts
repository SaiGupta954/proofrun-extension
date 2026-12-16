import { describe, expect, it } from 'vitest';
import type { ElementInfo } from '@/shared/dom';
import { needsConfirmation } from './safety';

const el = (name: string): ElementInfo => ({
  ref: 'e1',
  kind: 'interactive',
  role: 'button',
  name,
  tag: 'button',
  rect: { x: 0, y: 0, w: 1, h: 1 },
});
const click = { type: 'click' as const, ref: 'e1' };

describe('needsConfirmation', () => {
  it('asks before destructive clicks on non-local sites', () => {
    expect(needsConfirmation(click, el('Delete project'), 'https://staging.acme.io/p/1')).toBe(
      true,
    );
    expect(needsConfirmation(click, el('Place order'), 'https://shop.test/checkout')).toBe(true);
    expect(needsConfirmation(click, el('Pay $25.00'), 'https://staging.acme.io')).toBe(true);
  });
  it('does not ask on localhost or for harmless clicks', () => {
    expect(needsConfirmation(click, el('Delete project'), 'http://localhost:3000')).toBe(false);
    expect(needsConfirmation(click, el('Add to cart'), 'https://staging.acme.io')).toBe(false);
    expect(
      needsConfirmation(
        { type: 'type', ref: 'e1', text: 'delete', clear: true },
        el('Search'),
        'https://staging.acme.io',
      ),
    ).toBe(false);
  });
});
