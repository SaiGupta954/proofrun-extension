import { describe, expect, it } from 'vitest';
import { assertionRows, toGitHubIssue, toHTML, toJSON, toMarkdown, verdictOf } from './report';
import type { RunRecord } from './run';

const run: RunRecord = {
  id: 'r1',
  test: 'Log in as {{TEST_EMAIL}} and check the total',
  tabId: 1,
  startUrl: 'http://localhost:3000/',
  status: 'failed',
  startedAt: Date.UTC(2026, 11, 16, 10, 0, 0),
  endedAt: Date.UTC(2026, 11, 16, 10, 0, 42),
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
  vision: true,
  maxSteps: 40,
  llmCalls: 5,
  usage: { input: 9000, output: 400 },
  plan: {
    title: 'Cart <total>',
    steps: ['a'],
    assertions: ['Total is $25.00', 'No errors appear'],
  },
  steps: [
    {
      index: 1,
      label: 'Typing into: Email',
      status: 'ok',
      message: 'Typed',
      startedAt: 0,
      endedAt: 1,
      url: 'u',
      source: 'ai',
      action: { type: 'type', ref: 'e1', text: '{{TEST_EMAIL}}', clear: true },
      screenshotId: 'm1',
    },
    {
      index: 2,
      label: 'Clicking: Checkout',
      status: 'ok',
      startedAt: 0,
      url: 'u',
      source: 'ai',
      action: { type: 'click', ref: 'e2' },
    },
    {
      index: 3,
      label: 'Checking: Total is $25.00',
      status: 'fail',
      message: 'Expected $25.00 · saw $27.50',
      startedAt: 0,
      url: 'u',
      source: 'ai',
      action: {
        type: 'assert',
        description: 'Total is $25.00',
        expected: '$25.00',
        actual: '$27.50',
        pass: false,
        evidenceRefs: ['e9'],
      },
    },
  ],
  assertions: [
    {
      planIndex: 0,
      description: 'Total is $25.00',
      expected: '$25.00',
      actual: '$27.50 | incl. tax',
      pass: false,
      evidenceRefs: ['e9'],
      evidence: ['[e9] Total: $27.50'],
      step: 3,
    },
  ],
  error: '1 assertion(s) failed.',
  injectionFlags: [],
  console: [
    { ts: 1, step: 2, level: 'error', source: 'exception', text: 'TypeError: x is undefined' },
  ],
  network: [
    {
      ts: 1,
      step: 2,
      method: 'POST',
      url: 'http://localhost:3000/api/price?user=…',
      status: 500,
      statusText: 'ISE',
    },
  ],
  telemetry: 'on',
  secretsUsed: ['TEST_EMAIL'],
  lastPageText: 'Elements: ...',
  pendingConfirm: undefined,
};

describe('report builders', () => {
  it('derives verdict and rows', () => {
    expect(verdictOf(run)).toBe('FAIL');
    expect(assertionRows(run).map((r) => r.result?.pass)).toEqual([false, undefined]);
  });

  it('builds Markdown with escaped tables and evidence', () => {
    const m = toMarkdown(run);
    expect(m).toContain('# ❌ FAIL: Cart <total>');
    expect(m).toContain('0/2 assertions passed · 1 console error · 1 failed request (1 serious)');
    expect(m).toContain('| ❌ | Total is $25.00 | $25.00 | $27.50 \\| incl. tax |');
    expect(m).toContain('| ⚪ | No errors appear | — | _never checked_ |');
    expect(m).toContain('#2 [network] POST /api/price?user=… → 500 ISE');
    expect(m).toContain('`{{TEST_EMAIL}}`');
    expect(m).not.toContain('1 assertion(s) failed.');
  });

  it('builds a GitHub issue with repro steps and environment', () => {
    const { title, body } = toGitHubIssue(run, { userAgent: 'Chrome/145' });
    expect(title).toBe('Total is $25.00');
    expect(body).toContain(
      '1. Open http://localhost:3000/\n2. Typing into: Email\n3. Clicking: Checkout',
    );
    expect(body).toContain('  - Expected: $25.00\n  - Actual: $27.50 \\| incl. tax');
    expect(body).toContain('TypeError: x is undefined');
    expect(body).toContain('- Browser: Chrome/145');
  });

  it('builds JSON without transient fields', () => {
    const j = JSON.parse(toJSON(run));
    expect(j).toMatchObject({
      format: 'proofrun.run',
      version: 1,
      verdict: 'FAIL',
      id: 'r1',
      finalPage: 'Elements: ...',
    });
    expect(j).not.toHaveProperty('lastPageText');
    expect(j).not.toHaveProperty('pendingConfirm');
  });

  it('builds escaped, self-contained HTML with inline screenshots', () => {
    const h = toHTML(run, { m1: 'data:image/jpeg;base64,AAA' });
    expect(h).toContain('<h1>Cart &lt;total&gt;</h1>');
    expect(h).not.toContain('<total>');
    expect(h).toContain('src="data:image/jpeg;base64,AAA"');
    expect(h).toMatch(/<div class="big">FAIL<\/div>/);
    expect(h).not.toMatch(/<script/i);
  });
});
