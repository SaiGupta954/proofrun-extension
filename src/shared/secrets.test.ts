import { describe, expect, it } from 'vitest';
import { makeMasker, maskDeep, placeholdersIn, resolveSecrets, substitute } from './secrets';

const secrets = { TEST_EMAIL: 'qa+1@acme.test', TEST_PASSWORD: 'hunter2!', PIN: '42' };

describe('substitute', () => {
  it('swaps known placeholders and reports unknown ones', () => {
    const r = substitute('{{TEST_EMAIL}} / {{ TEST_PASSWORD }} / {{NOPE}}', secrets);
    expect(r.text).toBe('qa+1@acme.test / hunter2! / {{NOPE}}');
    expect(r.used).toEqual(['TEST_EMAIL', 'TEST_PASSWORD']);
    expect(r.missing).toEqual(['NOPE']);
  });
  it('lists placeholders', () => {
    expect(placeholdersIn('a {{X}} b {{X}} {{Y_2}}')).toEqual(['X', 'Y_2']);
  });
});

describe('masking', () => {
  const mask = makeMasker({ ...secrets, LONG: 'hunter2!xyz' });
  it('masks values, longest first, and URL-encoded forms', () => {
    expect(mask('Welcome qa+1@acme.test')).toBe('Welcome {{TEST_EMAIL}}');
    expect(mask('pw=hunter2!xyz and hunter2!')).toBe('pw={{LONG}} and {{TEST_PASSWORD}}');
    expect(mask('/login?u=qa%2B1%40acme.test')).toBe('/login?u={{TEST_EMAIL}}');
  });
  it('does not mask very short values', () => {
    expect(mask('Order 42 shipped')).toBe('Order 42 shipped');
  });
  it('masks deeply without touching non-strings', () => {
    const obs = { url: 'x', n: 3, ok: true, elements: [{ value: 'hunter2!', rect: { x: 1 } }] };
    expect(maskDeep(obs, mask)).toEqual({
      url: 'x',
      n: 3,
      ok: true,
      elements: [{ value: '{{TEST_PASSWORD}}', rect: { x: 1 } }],
    });
    expect(obs.elements[0]!.value).toBe('hunter2!');
  });
  it('is a no-op with no secrets', () => {
    expect(makeMasker({})('hunter2!')).toBe('hunter2!');
  });
});

describe('resolveSecrets', () => {
  it('lets project values override global ones', () => {
    const store = { global: { A: 'g', B: 'g' }, projects: { p1: { B: 'p' } } };
    expect(resolveSecrets(store, 'p1')).toEqual({ A: 'g', B: 'p' });
    expect(resolveSecrets(store)).toEqual({ A: 'g', B: 'g' });
  });
});
