import { describe, expect, it } from 'vitest';
import { estimateCost, formatCost } from './cost';
import {
  formatNetwork,
  isSeriousNetwork,
  issuesForModel,
  redactUrl,
  type ConsoleEntry,
  type NetworkEntry,
} from './telemetry';

describe('redactUrl', () => {
  it('keeps query keys but drops values and fragments', () => {
    expect(redactUrl('https://api.test/login?email=a@b.c&token=xyz#top')).toBe(
      'https://api.test/login?email=…&token=…',
    );
    expect(redactUrl('http://localhost:3000/cart')).toBe('http://localhost:3000/cart');
  });
});

describe('network classification', () => {
  const n = (over: Partial<NetworkEntry>): NetworkEntry => ({
    ts: 1,
    step: 1,
    method: 'GET',
    url: 'http://localhost/api/x',
    ...over,
  });
  it('treats 5xx and transport errors as serious, 4xx as not', () => {
    expect(isSeriousNetwork(n({ status: 500 }))).toBe(true);
    expect(isSeriousNetwork(n({ error: 'net::ERR_CONNECTION_REFUSED' }))).toBe(true);
    expect(isSeriousNetwork(n({ status: 404 }))).toBe(false);
  });
  it('keeps redaction placeholders readable', () => {
    expect(formatNetwork(n({ url: redactUrl('http://l:1/api/fail?token=abc'), status: 500 }))).toBe(
      '[network] GET /api/fail?token=… → 500',
    );
  });
  it('formats paths only', () => {
    expect(
      formatNetwork(
        n({
          method: 'POST',
          url: 'http://localhost:3000/api/checkout',
          status: 500,
          statusText: 'Internal Server Error',
        }),
      ),
    ).toBe('[network] POST /api/checkout → 500 Internal Server Error');
  });
});

describe('issuesForModel', () => {
  it('keeps errors only, oldest first, bounded', () => {
    const c: ConsoleEntry[] = [
      { ts: 3, step: 1, level: 'warning', source: 'console', text: 'deprecated' },
      {
        ts: 1,
        step: 1,
        level: 'error',
        source: 'exception',
        text: 'TypeError: x',
        url: 'http://l/app.js',
        line: 12,
      },
    ];
    const net: NetworkEntry[] = [
      { ts: 2, step: 1, method: 'GET', url: 'http://l/a', status: 500, statusText: 'ISE' },
    ];
    expect(issuesForModel(c, net)).toEqual([
      '[console.error] TypeError: x (app.js:12)',
      '[network] GET /a → 500 ISE',
    ]);
    expect(issuesForModel(c, net, 1)).toHaveLength(1);
  });
});

describe('cost', () => {
  it('estimates only when prices are set', () => {
    const pricing = { 'anthropic:m': { input: 3, output: 15 } };
    expect(
      estimateCost({ input: 1_000_000, output: 100_000 }, pricing, 'anthropic', 'm'),
    ).toBeCloseTo(4.5);
    expect(estimateCost({ input: 1, output: 1 }, pricing, 'openai', 'x')).toBeUndefined();
    expect(formatCost(0.004)).toBe('<$0.01');
    expect(formatCost(0.1234)).toBe('$0.123');
  });
});
