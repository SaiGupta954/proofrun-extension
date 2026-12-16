import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deleteRun, getMedia, listRuns, putScreenshot, saveRun } from './db';
import {
  deleteProject,
  deleteTest,
  listSuites,
  listTests,
  saveProject,
  saveSuite,
  saveTest,
  slug,
} from './library';
import type { RunRecord } from './run';

const plan = { title: 'Login works', steps: ['Log in'], assertions: ['Dashboard shows'] };
const run = (over: Partial<RunRecord>): RunRecord =>
  ({
    id: crypto.randomUUID(),
    test: 't',
    plan,
    tabId: 1,
    startUrl: '',
    status: 'passed',
    startedAt: Date.now(),
    provider: 'anthropic',
    model: 'm',
    vision: true,
    maxSteps: 40,
    steps: [],
    assertions: [],
    usage: { input: 0, output: 0 },
    llmCalls: 0,
    injectionFlags: [],
    console: [],
    network: [],
    telemetry: 'on',
    ...over,
  }) as RunRecord;

describe('library', () => {
  it('saves tests, tracks last run, and cleans up suites and projects', async () => {
    const p = await saveProject({ name: ' Shop ', baseUrl: 'http://localhost:3000 ' });
    expect(p).toMatchObject({ name: 'Shop', baseUrl: 'http://localhost:3000' });
    const a = await saveTest({ name: '', test: 'log in', plan, projectId: p.id });
    expect(a.name).toBe('Login works');
    const b = await saveTest({ name: 'Checkout', test: 'buy', plan });
    const s = await saveSuite({ name: 'Smoke', testIds: [a.id, b.id], projectId: p.id });

    await saveRun(run({ testId: a.id, status: 'failed', endedAt: 5 }));
    expect((await listTests(p.id))[0]!.lastRun).toMatchObject({ status: 'failed', at: 5 });
    expect(await listTests(null)).toHaveLength(1);
    expect(await listRuns(10, a.id)).toHaveLength(1);

    await deleteTest(b.id);
    expect((await listSuites())[0]!.testIds).toEqual([a.id]);
    await deleteProject(p.id);
    expect((await listTests(null)).map((t) => t.id)).toEqual([a.id]);
    expect((await listSuites(null))[0]!.id).toBe(s.id);
  });

  it('deletes a run with its media', async () => {
    const r = run({});
    await saveRun(r);
    const mid = await putScreenshot(r.id, new Blob(['f']), new Blob(['t']));
    await deleteRun(r.id);
    expect(await getMedia(mid)).toBeUndefined();
    expect((await listRuns(100)).find((x) => x.id === r.id)).toBeUndefined();
  });

  it('slugs names for file names', () => {
    expect(slug('Cart total — $25.00!')).toBe('cart-total-25-00');
    expect(slug('***')).toBe('proofrun');
  });
});
