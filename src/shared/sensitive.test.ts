import { describe, expect, it } from 'vitest';
import { checkSensitiveTyping, classifyField } from './sensitive';

describe('sensitive field detection', () => {
  it.each([
    [{ autocomplete: 'cc-number' }, 'card'],
    [{ autocomplete: 'cc-csc' }, 'cvv'],
    [{ name: 'cardNumber' }, 'card'],
    [{ label: 'Credit card' }, 'card'],
    [{ placeholder: 'CVC' }, 'cvv'],
    [{ id: 'security-code' }, 'cvv'],
    [{ label: 'Social Security Number' }, 'ssn'],
    [{ name: 'ssn' }, 'ssn'],
    [{ name: 'email', label: 'Email' }, null],
    [{ label: 'Card holder name' }, null],
  ] as const)('%o → %s', (field, kind) => {
    expect(classifyField(field)).toBe(kind);
  });
});

describe('sensitive typing policy', () => {
  it('blocks everything outside localhost', () => {
    expect(checkSensitiveTyping('card', '4242 4242 4242 4242', 'shop.example.com').allowed).toBe(
      false,
    );
    expect(checkSensitiveTyping('cvv', '123', 'staging.acme.io').allowed).toBe(false);
  });

  it('allows only test values on localhost', () => {
    expect(checkSensitiveTyping('card', '4242 4242 4242 4242', 'localhost').allowed).toBe(true);
    expect(checkSensitiveTyping('card', '4532 0151 1283 0366', 'localhost').allowed).toBe(false);
    expect(checkSensitiveTyping('cvv', '123', '127.0.0.1').allowed).toBe(true);
    expect(checkSensitiveTyping('ssn', '000-12-3456', 'localhost').allowed).toBe(true);
    expect(checkSensitiveTyping('ssn', '123-45-6789', 'localhost').allowed).toBe(false);
  });
});
