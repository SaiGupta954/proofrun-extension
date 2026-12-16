import { getTest, saveSuiteRun, type SuiteRun } from '@/shared/library';
import { getActiveRun, setActiveRun, type RunRecord } from '@/shared/run';
import { getActiveSuite, setActiveSuite } from '@/shared/suite';
import { suiteSentence } from '@/shared/voice';
import { announce, setRunFinishedHook, startRun } from './agent';
import { updateStatus } from './control';
import { ensureAllowed } from './tabs';

/**
 * Runs saved tests one after another in the same tab, using each test's
 * reviewed plan (no re-planning). State lives in chrome.storage.session so a
 * service-worker restart mid-suite carries on.
 */
export async function startSuite(opts: {
  tabId: number;
  testIds: string[];
  name: string;
  suiteId?: string;
  projectId?: string;
}): Promise<SuiteRun> {
  if ((await getActiveRun())?.status === 'running')
    throw new Error('A test is already running. Stop it first.');
  if ((await getActiveSuite())?.status === 'running')
    throw new Error('A suite is already running.');
  if (!opts.testIds.length) throw new Error('The suite has no tests.');
  await ensureAllowed(opts.tabId);
  const items: SuiteRun['items'] = [];
  for (const id of opts.testIds) {
    const t = await getTest(id);
    items.push({
      testId: id,
      name: t?.name ?? 'Deleted test',
      status: t ? 'pending' : 'skipped',
      error: t ? undefined : 'Test was deleted.',
    });
  }
  const suite: SuiteRun = {
    id: crypto.randomUUID(),
    suiteId: opts.suiteId,
    name: opts.name,
    projectId: opts.projectId,
    tabId: opts.tabId,
    status: 'running',
    startedAt: Date.now(),
    items,
  };
  await setActiveSuite(suite);
  await setActiveRun(null);
  void runNext();
  return suite;
}

async function runNext(): Promise<void> {
  const suite = await getActiveSuite();
  if (suite?.status !== 'running') return;
  const item = suite.items.find((i) => i.status === 'pending');
  if (!item) return finalize(suite);

  const test = await getTest(item.testId);
  if (!test) {
    Object.assign(item, { status: 'skipped', error: 'Test was deleted.' });
    await setActiveSuite(suite);
    return runNext();
  }
  try {
    item.status = 'running';
    await setActiveSuite(suite);
    const run = await startRun(suite.tabId, test.test, test.plan, undefined, undefined, {
      testId: test.id,
      projectId: test.projectId,
      suiteRunId: suite.id,
      startUrl: test.startUrl,
    });
    const latest = (await getActiveSuite()) ?? suite;
    const cur = latest.items.find((i) => i.testId === item.testId && i.status === 'running');
    if (cur && !cur.runId) cur.runId = run.id;
    await setActiveSuite(latest);
  } catch (err) {
    const latest = (await getActiveSuite()) ?? suite;
    const cur = latest.items.find(
      (i) => i.testId === item.testId && (i.status === 'pending' || i.status === 'running'),
    );
    if (cur) Object.assign(cur, { status: 'error', error: (err as Error).message });
    await setActiveSuite(latest);
    return runNext();
  }
}

async function onRunFinished(run: RunRecord) {
  const suite = await getActiveSuite();
  if (!suite || suite.id !== run.suiteRunId) return;
  const item =
    suite.items.find((i) => i.runId === run.id) ?? suite.items.find((i) => i.status === 'running');
  if (item)
    Object.assign(item, {
      runId: run.id,
      status: run.status,
      error: run.status === 'passed' ? undefined : run.error,
    });
  if (run.status === 'stopped' || suite.status !== 'running') {
    // Stopping one test stops the whole suite.
    suite.status = 'stopped';
    return finalize(suite);
  }
  await setActiveSuite(suite);
  // Let the finished run's loop unwind and the page settle before the next test.
  setTimeout(() => void runNext(), 600);
}

async function finalize(suite: SuiteRun) {
  for (const i of suite.items)
    if (i.status === 'pending' || i.status === 'running') i.status = 'skipped';
  if (suite.status === 'running')
    suite.status = suite.items.every((i) => i.status === 'passed') ? 'passed' : 'failed';
  suite.endedAt = Date.now();
  await setActiveSuite(suite);
  await saveSuiteRun(suite).catch(() => {});
  void announce(suiteSentence(suite));
}

export async function stopSuite(): Promise<void> {
  const suite = await getActiveSuite();
  if (suite?.status !== 'running') return;
  suite.status = 'stopped';
  await setActiveSuite(suite);
  const run = await getActiveRun();
  if (run?.status === 'running' && run.suiteRunId === suite.id) await updateStatus('stopping');
  else await finalize(suite);
}

export async function dismissSuite(): Promise<void> {
  const suite = await getActiveSuite();
  if (suite?.status === 'running') throw new Error('Stop the suite first.');
  await setActiveSuite(null);
}

/** Service-worker start: re-attach the hook and pick up an interrupted suite. */
export async function initSuites(): Promise<void> {
  setRunFinishedHook(onRunFinished);
  const suite = await getActiveSuite();
  if (suite?.status !== 'running') return;
  const run = await getActiveRun();
  const current = suite.items.find((i) => i.status === 'running');
  if (run && run.suiteRunId === suite.id && run.status !== 'running' && current)
    await onRunFinished(run);
  else if (!current) void runNext();
  // Otherwise the run is still going; resumeRunIfNeeded() continues it and the hook fires at its end.
}
