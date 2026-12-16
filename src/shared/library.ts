import type { Plan } from '@/agent/schemas';
import { db } from './db';
import { buildCache, cacheKey, type ReplayCache } from './replay';
import type { RunRecord, RunStatus } from './run';

/** Saved tests grouped into projects; suites are ordered lists of tests. All in IndexedDB. */
export interface Project {
  id: string;
  name: string;
  /** Where the project's tests start, e.g. http://localhost:3000. */
  baseUrl?: string;
  createdAt: number;
}

export interface SavedTest {
  id: string;
  projectId?: string;
  name: string;
  /** The plain-English test. */
  test: string;
  /** The reviewed plan; suites run it without re-planning. */
  plan: Plan;
  /** Page the test starts on; suites navigate here first. */
  startUrl?: string;
  createdAt: number;
  updatedAt: number;
  lastRun?: { id: string; status: RunStatus; at: number };
  /** Steps of the last passing run, replayed without the model next time. */
  replay?: ReplayCache;
}

export interface Suite {
  id: string;
  projectId?: string;
  name: string;
  testIds: string[];
  createdAt: number;
}

export type SuiteItemStatus = 'pending' | 'running' | RunStatus | 'skipped';

export interface SuiteRun {
  id: string;
  suiteId?: string;
  name: string;
  projectId?: string;
  tabId: number;
  status: 'running' | 'passed' | 'failed' | 'stopped';
  startedAt: number;
  endedAt?: number;
  items: {
    testId: string;
    name: string;
    runId?: string;
    status: SuiteItemStatus;
    error?: string;
  }[];
}

const now = () => Date.now();

export async function listProjects(): Promise<Project[]> {
  return (await (await db()).getAll('projects')).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveProject(
  p: Omit<Project, 'id' | 'createdAt'> & Partial<Pick<Project, 'id' | 'createdAt'>>,
): Promise<Project> {
  const project: Project = {
    id: p.id ?? crypto.randomUUID(),
    createdAt: p.createdAt ?? now(),
    name: p.name.trim() || 'Untitled project',
    baseUrl: p.baseUrl?.trim() || undefined,
  };
  await (await db()).put('projects', project);
  return project;
}

/** Deletes the project; its tests and suites move to "No project". */
export async function deleteProject(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['projects', 'tests', 'suites'], 'readwrite');
  for (const store of ['tests', 'suites'] as const)
    for (const item of await tx.objectStore(store).index('byProject').getAll(id))
      await tx.objectStore(store).put({ ...item, projectId: undefined });
  await tx.objectStore('projects').delete(id);
  await tx.done;
}

export async function listTests(projectId?: string | null): Promise<SavedTest[]> {
  const all = await (await db()).getAll('tests');
  const filtered =
    projectId === undefined ? all : all.filter((t) => (t.projectId ?? null) === projectId);
  return filtered.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getTest(id: string) {
  return (await db()).get('tests', id);
}

export async function saveTest(
  t: Omit<SavedTest, 'id' | 'createdAt' | 'updatedAt'> &
    Partial<Pick<SavedTest, 'id' | 'createdAt'>>,
): Promise<SavedTest> {
  const existing = t.id ? await getTest(t.id) : undefined;
  const test: SavedTest = {
    ...existing,
    ...t,
    id: t.id ?? crypto.randomUUID(),
    name: t.name.trim() || t.plan.title || 'Untitled test',
    createdAt: existing?.createdAt ?? now(),
    updatedAt: now(),
  };
  await (await db()).put('tests', test);
  return test;
}

/** Deletes the test and removes it from suites. Its past runs stay in history. */
export async function deleteTest(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['tests', 'suites'], 'readwrite');
  for (const s of await tx.objectStore('suites').getAll())
    if (s.testIds.includes(id))
      await tx.objectStore('suites').put({ ...s, testIds: s.testIds.filter((x) => x !== id) });
  await tx.objectStore('tests').delete(id);
  await tx.done;
}

export async function listSuites(projectId?: string | null): Promise<Suite[]> {
  const all = await (await db()).getAll('suites');
  const filtered =
    projectId === undefined ? all : all.filter((s) => (s.projectId ?? null) === projectId);
  return filtered.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getSuite(id: string) {
  return (await db()).get('suites', id);
}

export async function saveSuite(
  s: Omit<Suite, 'id' | 'createdAt'> & Partial<Pick<Suite, 'id' | 'createdAt'>>,
): Promise<Suite> {
  const suite: Suite = {
    ...s,
    id: s.id ?? crypto.randomUUID(),
    createdAt: s.createdAt ?? now(),
    name: s.name.trim() || 'Untitled suite',
  };
  await (await db()).put('suites', suite);
  return suite;
}

export async function deleteSuite(id: string): Promise<void> {
  await (await db()).delete('suites', id);
}

export async function saveSuiteRun(r: SuiteRun): Promise<void> {
  await (await db()).put('suiteRuns', r);
}

export async function listSuiteRuns(limit = 20): Promise<SuiteRun[]> {
  return (await (await db()).getAll('suiteRuns'))
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit);
}

/** Short, filesystem-safe name for exports. */
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'proofrun';

/** The test's cache, if it still matches the test's text and plan. */
export function validCache(t: SavedTest): ReplayCache | undefined {
  return t.replay && t.replay.key === cacheKey(t.test, t.plan) ? t.replay : undefined;
}

/** After a passing run of a saved test, remember its steps (only if the test is unchanged). */
export async function updateReplayCache(run: RunRecord): Promise<boolean> {
  if (!run.testId) return false;
  const cache = buildCache(run);
  if (!cache) return false;
  const d = await db();
  const t = await d.get('tests', run.testId);
  if (!t || cacheKey(t.test, t.plan) !== cache.key) return false;
  await d.put('tests', { ...t, replay: cache });
  return true;
}

export async function clearReplayCache(testId: string): Promise<void> {
  const d = await db();
  const t = await d.get('tests', testId);
  if (t) await d.put('tests', { ...t, replay: undefined });
}
