import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunRecord } from '@/shared/run';

const session: Record<string, unknown> = {};
const updates: string[] = [];
vi.stubGlobal('chrome', {
  storage: {
    session: {
      get: async (k: string) => ({ [k]: structuredClone(session[k]) }),
      set: async (o: Record<string, unknown>) => Object.assign(session, structuredClone(o)),
      remove: async (k: string) => void delete session[k],
    },
    local: { get: async () => ({}) },
    onChanged: { addListener: () => {}, removeListener: () => {} },
  },
  tabs: { update: async (_id: number, p: { url: string }) => void updates.push(p.url) },
});

const tests: Record<
  string,
  { id: string; name: string; test: string; plan: object; startUrl?: string }
> = {
  a: {
    id: 'a',
    name: 'Login',
    test: 'log in',
    plan: { title: 'Login', steps: ['x'], assertions: [] },
    startUrl: 'http://localhost:3000/login',
  },
  b: { id: 'b', name: 'Cart', test: 'cart', plan: { title: 'Cart', steps: ['x'], assertions: [] } },
  c: {
    id: 'c',
    name: 'Prod',
    test: 'p',
    plan: { title: 'P', steps: ['x'], assertions: [] },
    startUrl: 'https://shop.example.com/',
  },
};
const saved: unknown[] = [];
vi.mock('@/shared/library', () => ({
  getTest: async (id: string) => tests[id],
  saveSuiteRun: async (r: unknown) => void saved.push(r),
}));
let hook: ((r: RunRecord) => Promise<void>) | null = null;
const started: { test: string; meta: { testId: string; suiteRunId: string; startUrl?: string } }[] =
  [];
const spoken: string[] = [];
vi.mock('./agent', () => ({
  announce: async (text: string) => void spoken.push(text),
  setRunFinishedHook: (fn: typeof hook) => (hook = fn),
  startRun: async (
    _tab: number,
    test: string,
    _plan: unknown,
    _u: unknown,
    _s: unknown,
    meta: { testId: string; suiteRunId: string; startUrl?: string },
  ) => {
    // The real startRun refuses start pages outside the allowed domains.
    if (meta.startUrl?.includes('example.com'))
      throw new Error('shop.example.com is not on your allowed domains.');
    started.push({ test, meta });
    return { id: `run-${meta.testId}` };
  },
}));
vi.mock('./control', () => ({ updateStatus: vi.fn(async () => {}) }));
vi.mock('./tabs', () => ({ ensureAllowed: async () => ({}), waitForLoad: async () => {} }));

const { initSuites, startSuite, stopSuite } = await import('./suite');
const { getActiveSuite } = await import('@/shared/suite');
const finishRun = (testId: string, status: RunRecord['status'], suiteRunId: string) =>
  hook!({
    id: `run-${testId}`,
    status,
    suiteRunId,
    error: status === 'passed' ? undefined : 'nope',
  } as RunRecord);
const flush = () => vi.advanceTimersByTimeAsync(1000);

describe('suite runner', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    for (const k of Object.keys(session)) delete session[k];
    started.length = updates.length = saved.length = 0;
    await initSuites();
  });

  it('runs tests in order with their saved plans and records each verdict', async () => {
    const s = await startSuite({ tabId: 1, testIds: ['a', 'b', 'gone', 'c'], name: 'Smoke' });
    await flush();
    expect(started.map((x) => x.test)).toEqual(['log in']);
    expect(started[0]!.meta).toMatchObject({
      testId: 'a',
      suiteRunId: s.id,
      startUrl: 'http://localhost:3000/login',
    });

    await finishRun('a', 'passed', s.id);
    await flush();
    expect(started.map((x) => x.test)).toEqual(['log in', 'cart']);
    await finishRun('b', 'failed', s.id);
    await flush();

    const done = (await getActiveSuite())!;
    expect(done.status).toBe('failed');
    expect(done.items.map((i) => i.status)).toEqual(['passed', 'failed', 'skipped', 'error']);
    expect(done.items[3]!.error).toMatch(/not on your allowed domains/);
    expect(saved).toHaveLength(1);
  });

  it('stopping a test stops the suite and skips the rest', async () => {
    const s = await startSuite({ tabId: 1, testIds: ['a', 'b'], name: 'Smoke' });
    await flush();
    await finishRun('a', 'stopped', s.id);
    await flush();
    const done = (await getActiveSuite())!;
    expect(done.status).toBe('stopped');
    expect(done.items.map((i) => i.status)).toEqual(['stopped', 'skipped']);
    expect(started).toHaveLength(1);
  });

  it('Stop suite asks the current run to stop', async () => {
    const { updateStatus } = await import('./control');
    session['proofrun:activeRun'] = { id: 'run-a', status: 'running', suiteRunId: 'x' };
    const s = await startSuite({ tabId: 1, testIds: ['b'], name: 'One' }).catch((e) => e);
    expect(String(s)).toMatch(/already running/);
    delete session['proofrun:activeRun'];
    const s2 = await startSuite({ tabId: 1, testIds: ['b', 'a'], name: 'Two' });
    await flush();
    session['proofrun:activeRun'] = { id: 'run-b', status: 'running', suiteRunId: s2.id };
    await stopSuite();
    expect(updateStatus).toHaveBeenCalledWith('stopping');
    delete session['proofrun:activeRun'];
    await finishRun('b', 'stopped', s2.id);
    expect((await getActiveSuite())!.items.map((i) => i.status)).toEqual(['stopped', 'skipped']);
  });

  it('two passing tests make a passing suite', async () => {
    const s = await startSuite({ tabId: 1, testIds: ['a', 'b'], name: 'Smoke' });
    await flush();
    await finishRun('a', 'passed', s.id);
    await flush();
    await finishRun('b', 'passed', s.id);
    await flush();
    expect((await getActiveSuite())!.status).toBe('passed');
  });
});
