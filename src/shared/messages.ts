import type { ProviderId } from './settings';

/**
 * Typed request/response bus between extension contexts. Every message type
 * maps to a request payload and a response payload; handlers live in the
 * background service worker.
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
}

export type MessageType = keyof MessageMap;
export type Envelope<K extends MessageType = MessageType> = {
  type: K;
  payload: MessageMap[K]['req'];
};
type Reply<K extends MessageType> =
  { ok: true; data: MessageMap[K]['res'] } | { ok: false; error: string };

export async function send<K extends MessageType>(
  type: K,
  payload: MessageMap[K]['req'],
): Promise<MessageMap[K]['res']> {
  const reply = (await chrome.runtime.sendMessage({ type, payload } satisfies Envelope<K>)) as
    Reply<K> | undefined;
  if (!reply) throw new Error(`No handler responded to ${type}`);
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

export type Handlers = {
  [K in MessageType]?: (
    payload: MessageMap[K]['req'],
    sender: chrome.runtime.MessageSender,
  ) => Promise<MessageMap[K]['res']> | MessageMap[K]['res'];
};

export function registerHandlers(handlers: Handlers): void {
  chrome.runtime.onMessage.addListener((msg: Envelope, sender, sendResponse) => {
    const handler = handlers[msg?.type] as
      ((p: unknown, s: chrome.runtime.MessageSender) => unknown) | undefined;
    if (!handler) return false;
    Promise.resolve()
      .then(() => handler(msg.payload, sender))
      .then(
        (data) => sendResponse({ ok: true, data }),
        (err: unknown) =>
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true; // keep the channel open for the async reply
  });
}
