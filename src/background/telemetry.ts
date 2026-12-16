import { MAX_ENTRIES, redactUrl, type ConsoleEntry, type NetworkEntry } from '@/shared/telemetry';
import { attach, cdp } from './cdp';

/**
 * Captures console errors/warnings, uncaught exceptions and failed network
 * requests through the DevTools protocol (chrome.debugger) while a run is
 * active. Each entry is stamped with the current step.
 */
interface Session {
  tabId: number;
  step: number;
  console: ConsoleEntry[];
  network: NetworkEntry[];
  requests: Map<string, { method: string; url: string; type?: string }>;
  /** Entries ever captured, and how many of those the model has been shown (lists are capped, so counts, not indexes). */
  total: { console: number; network: number };
  seen: { console: number; network: number };
  lost: boolean;
}

let session: Session | null = null;

type RemoteObject = {
  type: string;
  subtype?: string;
  value?: unknown;
  description?: string;
  unserializableValue?: string;
  preview?: { properties: { name: string; value?: string }[]; overflow?: boolean };
};
function fmtArg(a: RemoteObject): string {
  if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
  if (a.unserializableValue) return a.unserializableValue;
  // Errors: the message line only; the stack is noise in a report.
  if (a.subtype === 'error') return (a.description ?? 'Error').split('\n')[0]!;
  if (a.preview && (a.type === 'object' || a.subtype === 'array')) {
    const props = a.preview.properties
      .map((p) => (a.subtype === 'array' ? p.value : `${p.name}: ${p.value}`))
      .join(', ');
    const more = a.preview.overflow ? ', …' : '';
    return a.subtype === 'array' ? `[${props}${more}]` : `{${props}${more}}`;
  }
  return a.description ?? `[${a.type}]`;
}
const clip = (s: string, n = 500) => (s.length > n ? `${s.slice(0, n)}…` : s);

function push<K extends 'console' | 'network'>(s: Session, kind: K, item: Session[K][number]) {
  const list = s[kind] as Session[K][number][];
  list.push(item);
  s.total[kind]++;
  if (list.length > MAX_ENTRIES) list.shift();
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  const s = session;
  if (!s || source.tabId !== s.tabId) return;
  const p = (params ?? {}) as Record<string, unknown>;
  const requestId = p.requestId as string;
  const resourceType = p.type as string | undefined;
  const now = Date.now();
  switch (method) {
    case 'Runtime.consoleAPICalled': {
      const type = p.type as string;
      const level =
        type === 'error' || type === 'assert' ? 'error' : type === 'warning' ? 'warning' : null;
      if (!level) return;
      const frame = (
        p.stackTrace as { callFrames?: { url: string; lineNumber: number }[] } | undefined
      )?.callFrames?.[0];
      push(s, 'console', {
        ts: now,
        step: s.step,
        level,
        source: 'console',
        text: clip((p.args as RemoteObject[]).map(fmtArg).join(' ')),
        url: frame?.url ? redactUrl(frame.url) : undefined,
        line: frame ? frame.lineNumber + 1 : undefined,
      });
      return;
    }
    case 'Runtime.exceptionThrown': {
      const d = p.exceptionDetails as {
        text: string;
        url?: string;
        lineNumber?: number;
        exception?: { description?: string };
      };
      push(s, 'console', {
        ts: now,
        step: s.step,
        level: 'error',
        source: 'exception',
        text: clip(d.exception?.description?.split('\n')[0] ?? d.text),
        url: d.url ? redactUrl(d.url) : undefined,
        line: d.lineNumber !== undefined ? d.lineNumber + 1 : undefined,
      });
      return;
    }
    case 'Log.entryAdded': {
      const e = p.entry as { source: string; level: string; text: string; url?: string };
      // Network-sourced log lines duplicate Network.loadingFailed / 4xx-5xx below.
      if (e.level !== 'error' || e.source === 'network') return;
      push(s, 'console', {
        ts: now,
        step: s.step,
        level: 'error',
        source: 'browser',
        text: clip(e.text),
        url: e.url ? redactUrl(e.url) : undefined,
      });
      return;
    }
    case 'Network.requestWillBeSent': {
      const r = p.request as { url: string; method: string };
      // The browser's own favicon probe 404s on many dev servers; not an app failure.
      if (!/^https?:/.test(r.url) || /\/favicon\.ico(\?|$)/.test(r.url)) return;
      s.requests.set(requestId, { method: r.method, url: r.url, type: resourceType });
      if (s.requests.size > 2000) s.requests.delete(s.requests.keys().next().value!);
      return;
    }
    case 'Network.responseReceived': {
      const res = p.response as { status: number; statusText: string; url: string };
      const req = s.requests.get(requestId);
      if (res.status >= 400 && req)
        push(s, 'network', {
          ts: now,
          step: s.step,
          method: req.method,
          url: redactUrl(res.url),
          resourceType,
          status: res.status,
          statusText: res.statusText,
        });
      return;
    }
    case 'Network.loadingFailed': {
      const req = s.requests.get(requestId);
      if (!req || p.canceled) return; // canceled = navigation away, not an app error
      push(s, 'network', {
        ts: now,
        step: s.step,
        method: req.method,
        url: redactUrl(req.url),
        resourceType,
        error: (p.blockedReason as string | undefined)
          ? `blocked (${p.blockedReason})`
          : (p.errorText as string),
      });
      return;
    }
  }
});

chrome.debugger.onDetach.addListener((source) => {
  if (session && source.tabId === session.tabId) session.lost = true;
});

export async function startTelemetry(
  tabId: number,
  existing?: { console: ConsoleEntry[]; network: NetworkEntry[] },
) {
  await attach(tabId);
  await Promise.all(['Runtime.enable', 'Log.enable', 'Network.enable'].map((m) => cdp(tabId, m)));
  session = {
    tabId,
    step: 0,
    console: [...(existing?.console ?? [])],
    network: [...(existing?.network ?? [])],
    requests: new Map(),
    total: { console: existing?.console.length ?? 0, network: existing?.network.length ?? 0 },
    seen: { console: existing?.console.length ?? 0, network: existing?.network.length ?? 0 },
    lost: false,
  };
}

export function setTelemetryStep(step: number) {
  if (session) session.step = step;
}

/** Everything captured so far (copied). */
export function telemetrySnapshot() {
  return session
    ? { console: [...session.console], network: [...session.network], lost: session.lost }
    : null;
}

/** Entries since the previous call, for the model's next prompt. */
export function drainNewIssues() {
  if (!session) return { console: [], network: [] };
  const s = session;
  const fresh = <K extends 'console' | 'network'>(k: K) => {
    const n = Math.min(s.total[k] - s.seen[k], s[k].length);
    s.seen[k] = s.total[k];
    return n > 0 ? s[k].slice(-n) : [];
  };
  return {
    console: fresh('console') as ConsoleEntry[],
    network: fresh('network') as NetworkEntry[],
  };
}

export function stopTelemetry() {
  session = null;
}
