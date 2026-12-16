import { describe, expect, it, vi } from 'vitest';

// Capture the debugger event listener the module registers at import time.
type Listener = (source: { tabId?: number }, method: string, params: unknown) => void;
let onEvent: Listener = () => {};
let onDetach: (s: { tabId?: number }) => void = () => {};
vi.stubGlobal('chrome', {
  debugger: {
    onEvent: { addListener: (l: Listener) => (onEvent = l) },
    onDetach: { addListener: (l: typeof onDetach) => (onDetach = l) },
  },
});
vi.mock('./cdp', () => ({ attach: async () => {}, cdp: async () => ({}) }));

const t = await import('./telemetry');

describe('CDP telemetry', () => {
  it('turns CDP events into step-stamped console and network entries', async () => {
    await t.startTelemetry(7);
    t.setTelemetryStep(2);
    onEvent({ tabId: 7 }, 'Runtime.consoleAPICalled', {
      type: 'error',
      args: [
        { type: 'string', value: 'Checkout failed:' },
        { type: 'object', subtype: 'error', description: 'Error: 500\n    at cart.js:4:35' },
        {
          type: 'object',
          description: 'Object',
          preview: { properties: [{ name: 'a', value: '1' }] },
        },
      ],
      stackTrace: {
        callFrames: [{ url: 'http://localhost:3000/src/cart.js?t=123', lineNumber: 41 }],
      },
    });
    onEvent({ tabId: 7 }, 'Runtime.consoleAPICalled', {
      type: 'log',
      args: [{ type: 'string', value: 'ignored' }],
    });
    onEvent({ tabId: 7 }, 'Runtime.exceptionThrown', {
      exceptionDetails: {
        text: 'Uncaught',
        exception: { description: 'TypeError: price is undefined\n    at total (cart.js:3)' },
      },
    });
    onEvent({ tabId: 99 }, 'Runtime.exceptionThrown', { exceptionDetails: { text: 'other tab' } });
    t.setTelemetryStep(3);
    onEvent({ tabId: 7 }, 'Network.requestWillBeSent', {
      requestId: 'r1',
      type: 'Fetch',
      request: { url: 'http://localhost:3000/api/checkout?card=4242', method: 'POST' },
    });
    onEvent({ tabId: 7 }, 'Network.responseReceived', {
      requestId: 'r1',
      type: 'Fetch',
      response: {
        status: 500,
        statusText: 'Internal Server Error',
        url: 'http://localhost:3000/api/checkout?card=4242',
      },
    });
    onEvent({ tabId: 7 }, 'Network.requestWillBeSent', {
      requestId: 'r2',
      type: 'Image',
      request: { url: 'http://localhost:3000/a.png', method: 'GET' },
    });
    onEvent({ tabId: 7 }, 'Network.responseReceived', {
      requestId: 'r2',
      type: 'Image',
      response: { status: 200, statusText: 'OK', url: 'http://localhost:3000/a.png' },
    });
    onEvent({ tabId: 7 }, 'Network.requestWillBeSent', {
      requestId: 'r3',
      type: 'XHR',
      request: { url: 'http://localhost:9/x', method: 'GET' },
    });
    onEvent({ tabId: 7 }, 'Network.loadingFailed', {
      requestId: 'r3',
      type: 'XHR',
      errorText: 'net::ERR_CONNECTION_REFUSED',
      canceled: false,
    });
    onEvent({ tabId: 7 }, 'Network.requestWillBeSent', {
      requestId: 'r4',
      type: 'Document',
      request: { url: 'http://localhost:3000/', method: 'GET' },
    });
    onEvent({ tabId: 7 }, 'Network.loadingFailed', {
      requestId: 'r4',
      errorText: 'net::ERR_ABORTED',
      canceled: true,
    });

    const snap = t.telemetrySnapshot()!;
    expect(snap.console).toEqual([
      expect.objectContaining({
        step: 2,
        level: 'error',
        source: 'console',
        text: 'Checkout failed: Error: 500 {a: 1}',
        url: 'http://localhost:3000/src/cart.js?t=…',
        line: 42,
      }),
      expect.objectContaining({
        step: 2,
        level: 'error',
        source: 'exception',
        text: 'TypeError: price is undefined',
      }),
    ]);
    expect(snap.network).toEqual([
      expect.objectContaining({
        step: 3,
        method: 'POST',
        url: 'http://localhost:3000/api/checkout?card=…',
        status: 500,
      }),
      expect.objectContaining({ step: 3, method: 'GET', error: 'net::ERR_CONNECTION_REFUSED' }),
    ]);

    // drainNewIssues returns everything once, then nothing new.
    expect(t.drainNewIssues().console).toHaveLength(2);
    expect(t.drainNewIssues().console).toHaveLength(0);

    onDetach({ tabId: 7 });
    expect(t.telemetrySnapshot()!.lost).toBe(true);
    t.stopTelemetry();
    expect(t.telemetrySnapshot()).toBeNull();
  });
});
