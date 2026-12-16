// Kept free of zod so the content script stays small.
import type { Action } from './actions';

/** Short human label for the overlay and timeline, e.g. "Clicking: Add to cart". */
export function describeAction(a: Action, targetName?: string): string {
  const t = targetName ? `: ${truncate(targetName, 40)}` : '';
  switch (a.type) {
    case 'click':
      return `Clicking${t}`;
    case 'type':
      return `Typing into${t || ' field'}`;
    case 'select':
      return `Selecting "${truncate(a.value, 24)}"${t ? ` in${t.slice(1)}` : ''}`;
    case 'press':
      return `Pressing ${a.key}`;
    case 'scroll':
      return `Scrolling ${a.direction}`;
    case 'navigate':
      return `Opening ${truncate(a.url, 48)}`;
    case 'wait':
      return a.text ? `Waiting for "${truncate(a.text, 30)}"` : `Waiting ${a.ms ?? 1000} ms`;
    case 'assert':
      return `Checking: ${truncate(a.description, 48)}`;
    case 'done':
      return 'Done';
    case 'fail':
      return 'Failed';
  }
}

export const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
