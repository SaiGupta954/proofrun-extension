import type { Action } from '@/shared/actions';
import type { ElementInfo } from '@/shared/dom';
import { hostnameOf } from '@/shared/domains';

const DESTRUCTIVE =
  /\b(delete|remove|destroy|erase|wipe|pay|purchase|buy now|place order|complete order|confirm order|submit order|confirm payment|send|publish|post|deploy|transfer|withdraw|cancel (subscription|account|order)|unsubscribe|deactivate|close account|revoke)\b/i;

export const isLocalHost = (host: string) =>
  host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost');

/** True when a click looks final or destructive on a non-local site, so the user must confirm. */
export function needsConfirmation(
  action: Action,
  target: ElementInfo | undefined,
  url: string,
): boolean {
  if (action.type !== 'click' || !target) return false;
  const host = hostnameOf(url);
  if (!host || isLocalHost(host)) return false;
  return DESTRUCTIVE.test(`${target.name} ${target.value ?? ''}`);
}
