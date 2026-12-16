/**
 * Payment-card / CVV / SSN field detection. Typing into these is blocked
 * unless the page is local and the value is a well-known test value.
 */
export type SensitiveKind = 'card' | 'cvv' | 'ssn';

export interface FieldDescriptor {
  autocomplete?: string;
  name?: string;
  id?: string;
  placeholder?: string;
  label?: string;
  type?: string;
}

const CARD_AUTOCOMPLETE = /\bcc-(number|csc|exp)/;
const RULES: [SensitiveKind, RegExp][] = [
  ['cvv', /\b(cvv|cvc|cvn|csc|security[\s_-]?code|card[\s_-]?verification)\b/i],
  [
    'card',
    /(card[\s_-]?(number|no|num)|cc[\s_-]?(number|num)|credit[\s_-]?card|debit[\s_-]?card|\bpan\b)/i,
  ],
  ['ssn', /\b(ssn|social[\s_-]?security|tax[\s_-]?id|national[\s_-]?id|sin[\s_-]?number)\b/i],
];

export function classifyField(f: FieldDescriptor): SensitiveKind | null {
  const ac = (f.autocomplete ?? '').toLowerCase();
  if (CARD_AUTOCOMPLETE.test(ac)) return ac.includes('csc') ? 'cvv' : 'card';
  const hay = [f.name, f.id, f.placeholder, f.label].filter(Boolean).join(' ');
  for (const [kind, re] of RULES) if (re.test(hay)) return kind;
  return null;
}

/** Published processor test numbers (Stripe, Braintree, Adyen docs). */
export const TEST_CARD_NUMBERS = new Set([
  '4242424242424242',
  '4000056655665556',
  '4111111111111111',
  '5555555555554444',
  '2223003122003222',
  '5200828282828210',
  '378282246310005',
  '371449635398431',
  '6011111111111117',
  '3056930009020004',
  '4000000000000002',
  '4000000000009995',
]);

const isLocalHost = (h: string) =>
  h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.localhost');

export function checkSensitiveTyping(
  kind: SensitiveKind,
  value: string,
  hostname: string,
): { allowed: boolean; reason?: string } {
  if (!isLocalHost(hostname))
    return {
      allowed: false,
      reason: `Refusing to type into a ${kind.toUpperCase()} field outside localhost.`,
    };
  const digits = value.replace(/[\s-]/g, '');
  if (kind === 'card' && !TEST_CARD_NUMBERS.has(digits))
    return {
      allowed: false,
      reason: 'Only published test card numbers (e.g. 4242 4242 4242 4242) may be typed.',
    };
  if (kind === 'cvv' && !/^\d{3,4}$/.test(digits))
    return { allowed: false, reason: 'CVV must be 3–4 digits.' };
  // SSNs starting 000 or 9xx are never issued, so they are safe test values.
  if (kind === 'ssn' && !/^(000|9\d\d)\d{6}$/.test(digits))
    return { allowed: false, reason: 'Only never-issued SSNs (starting 000 or 9xx) may be typed.' };
  return { allowed: true };
}
