import { describe, expect, it } from 'vitest';
import { isUrlAllowed, looksLikeProduction, matchesPattern, normalizePattern } from './domains';
import { DEFAULT_ALLOWED_DOMAINS } from './settings';

describe('allowed domains', () => {
  it('allows the defaults', () => {
    expect(isUrlAllowed('http://localhost:3000/cart', DEFAULT_ALLOWED_DOMAINS)).toBe(true);
    expect(isUrlAllowed('http://127.0.0.1:5173', DEFAULT_ALLOWED_DOMAINS)).toBe(true);
    expect(isUrlAllowed('https://shop.test/login', DEFAULT_ALLOWED_DOMAINS)).toBe(true);
    expect(isUrlAllowed('https://myapp.local', DEFAULT_ALLOWED_DOMAINS)).toBe(true);
  });

  it('rejects other hosts and non-web schemes', () => {
    expect(isUrlAllowed('https://example.com', DEFAULT_ALLOWED_DOMAINS)).toBe(false);
    expect(isUrlAllowed('https://localhost.evil.com', DEFAULT_ALLOWED_DOMAINS)).toBe(false);
    expect(isUrlAllowed('chrome://extensions', DEFAULT_ALLOWED_DOMAINS)).toBe(false);
    expect(isUrlAllowed('not a url', DEFAULT_ALLOWED_DOMAINS)).toBe(false);
  });

  it('wildcards match the bare domain and subdomains only', () => {
    expect(matchesPattern('example.com', '*.example.com')).toBe(true);
    expect(matchesPattern('a.b.example.com', '*.example.com')).toBe(true);
    expect(matchesPattern('notexample.com', '*.example.com')).toBe(false);
  });

  it('normalizes pasted URLs', () => {
    expect(normalizePattern(' https://Staging.Acme.io:8443/path ')).toBe('staging.acme.io');
  });
});

describe('production heuristic', () => {
  it.each([
    ['http://localhost:3000', false],
    ['http://192.168.1.4', false],
    ['https://staging.acme.com', false],
    ['https://acme-dev.vercel.app', false],
    ['https://qa2.acme.com', false],
    ['https://app.acme.com', true],
    ['https://acme.com', true],
  ])('%s → %s', (url, expected) => {
    expect(looksLikeProduction(url)).toBe(expected);
  });
});
