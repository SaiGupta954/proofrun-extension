import type { ActResult, BrowserAction } from './actions';
import type { ControlStatus } from './control';
import type { Observation } from './dom';
import type { Plan } from '@/agent/schemas';
import type { RunRecord } from './run';
import type { ProviderId } from './settings';

/**
 * Typed request/response buses between extension contexts.
 * - MessageMap: handled by the background service worker (send()).
 * - ContentMessageMap: handled by the content script in a tab (sendToTab()).
 */
export interface TestConnectionResult {
  ok: boolean;
  latencyMs: number;
  models: string[];
  error?: string;
  hint?: string;
}

export interface MessageMap {
  'provider:test': {
    req: { provider: ProviderId; apiKey: string; baseUrl?: string };
    res: TestConnectionResult;
  };
  'ui:openReport': { req: { runId?: string }; res: void };
  'debug:observe': { req: { tabId: number }; res: Observation };
  'debug:screenshot': { req: { tabId: number }; res: string };
  'debug:act': { req: { tabId: number; action: BrowserAction }; res: ActResult };
  'debug:highlight': { req: { tabId: number; ref: string }; res: boolean };
  'debug:session': { req: { tabId: number; on: boolean }; res: void };
  'run:plan': {
    req: { tabId: number; test: string };
    res: { plan: Plan; usage: { input: number; output: number } };
  };
  'run:start': {
    req: { tabId: number; test: string; plan: Plan; planUsage?: { input: number; output: number } };
    res: RunRecord;
  };
  'run:confirm': { req: { approve: boolean }; res: void };
  'run:explain': { req: void; res: string };
  'run:dismiss': { req: void; res: void };
  /** From the in-page control bar or the side panel. */
  'control:set': { req: { status: ControlStatus }; res: void };
}

export interface BarState {
  visible: boolean;
  status?: ControlStatus;
  label?: string;
  step?: number;
  maxSteps?: number;
}

export interface ContentMessageMap {
  'dom:ping': { req: void; res: true };
  'dom:observe': { req: { maxElements?: number }; res: Observation };
  /** prepare=true: validate, scroll, highlight and focus only; return the point for trusted input. */
  'dom:act': { req: { action: BrowserAction; label?: string; prepare?: boolean }; res: ActResult };
  'dom:highlight': { req: { ref: string; label?: string }; res: boolean };
  'dom:settle': { req: { timeoutMs?: number }; res: void };
  'overlay:bar': { req: BarState; res: void };
  'overlay:ripple': { req: { x: number; y: number }; res: void };
  'overlay:clear': { req: void; res: void };
  'overlay:visibility': { req: { hidden: boolean }; res: void };
}

type AnyMap<M> = { [K in keyof M]: { req: unknown; res: unknown } };
type Envelope = { type: string; payload: unknown };
type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

function unwrap<T>(type: string, reply: Reply<T> | undefined): T {
  if (!reply) throw new Error(`No handler responded to ${type}`);
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

export async function send<K extends keyof MessageMap>(
  type: K,
  payload: MessageMap[K]['req'],
): Promise<MessageMap[K]['res']> {
  return unwrap(
    type,
    (await chrome.runtime.sendMessage({ type, payload })) as Reply<MessageMap[K]['res']>,
  );
}

export async function sendToTab<K extends keyof ContentMessageMap>(
  tabId: number,
  type: K,
  payload: ContentMessageMap[K]['req'],
): Promise<ContentMessageMap[K]['res']> {
  return unwrap(
    type,
    (await chrome.tabs.sendMessage(tabId, { type, payload }, { frameId: 0 })) as Reply<
      ContentMessageMap[K]['res']
    >,
  );
}

export type Handlers<M extends AnyMap<M>> = {
  [K in keyof M]?: (
    payload: M[K]['req'],
    sender: chrome.runtime.MessageSender,
  ) => Promise<M[K]['res']> | M[K]['res'];
};

/** Registers handlers for one bus; messages of other types are left for other listeners. */
export function registerHandlers<M extends AnyMap<M>>(handlers: Handlers<M>): () => void {
  const listener = (
    msg: Envelope,
    sender: chrome.runtime.MessageSender,
    sendResponse: (r: unknown) => void,
  ) => {
    const handler = (
      handlers as Record<
        string,
        ((p: unknown, s: chrome.runtime.MessageSender) => unknown) | undefined
      >
    )[msg?.type];
    if (!handler) return false;
    Promise.resolve()
      .then(() => handler(msg.payload, sender))
      .then(
        (data) => sendResponse({ ok: true, data }),
        (err: unknown) =>
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true; // keep the channel open for the async reply
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => chrome.runtime.onMessage.removeListener(listener);
}
