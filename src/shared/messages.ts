import type { ActResult, BrowserAction } from './actions';
import type { ControlStatus } from './control';
import type { Observation } from './dom';
import type { Plan } from '@/agent/schemas';
import type { SuiteRun } from './library';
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
  'ui:openReport': { req: { runId?: string; testId?: string }; res: void };
  'debug:observe': { req: { tabId: number }; res: Observation };
  'debug:screenshot': { req: { tabId: number }; res: string };
  'debug:act': { req: { tabId: number; action: BrowserAction }; res: ActResult };
  'debug:highlight': { req: { tabId: number; ref: string }; res: boolean };
  'debug:session': { req: { tabId: number; on: boolean }; res: void };
  'run:plan': {
    req: { tabId: number; test: string; projectId?: string };
    res: { plan: Plan; usage: { input: number; output: number } };
  };
  'run:start': {
    req: {
      tabId: number;
      test: string;
      plan: Plan;
      planUsage?: { input: number; output: number };
      streamId?: string;
      testId?: string;
      projectId?: string;
      /** Opened after capture starts, so page-load errors are recorded. */
      startUrl?: string;
      /** false: ignore the saved test's replay cache. */
      replay?: boolean;
    };
    res: RunRecord;
  };
  'suite:start': {
    req: { tabId: number; testIds: string[]; name: string; suiteId?: string; projectId?: string };
    res: SuiteRun;
  };
  'suite:stop': { req: void; res: void };
  'suite:dismiss': { req: void; res: void };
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
  /** Hides secret values on screen before a screenshot; an empty list restores the page. */
  'dom:mask': { req: { values: string[] }; res: number };
  'overlay:bar': { req: BarState; res: void };
  'overlay:ripple': { req: { x: number; y: number }; res: void };
  'overlay:clear': { req: void; res: void };
  'overlay:visibility': { req: { hidden: boolean }; res: void };
}

/** Handled by the offscreen document (video recording). */
export interface OffscreenMessageMap {
  'rec:start': {
    req: { streamId: string; runId: string };
    res: { startedAt: number; mimeType: string };
  };
  'rec:stop': { req: void; res: { id: string; bytes: number; durationMs: number } | null };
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

export async function sendToOffscreen<K extends keyof OffscreenMessageMap>(
  type: K,
  payload: OffscreenMessageMap[K]['req'],
): Promise<OffscreenMessageMap[K]['res']> {
  return unwrap(
    type,
    (await chrome.runtime.sendMessage({ type, payload })) as Reply<OffscreenMessageMap[K]['res']>,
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
