import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Project, SavedTest, Suite, SuiteRun } from './library';
import type { RunRecord } from './run';

/** IndexedDB for anything large or long-lived: screenshots and finished runs. */
interface ProofrunDB extends DBSchema {
  media: {
    key: string;
    value: {
      id: string;
      runId: string;
      kind: 'screenshot';
      full: Blob;
      thumb: Blob;
      createdAt: number;
    };
    indexes: { byRun: string };
  };
  runs: {
    key: string;
    value: RunRecord;
    indexes: { byStart: number; byTest: string };
  };
  projects: { key: string; value: Project };
  tests: { key: string; value: SavedTest; indexes: { byProject: string } };
  suites: { key: string; value: Suite; indexes: { byProject: string } };
  suiteRuns: { key: string; value: SuiteRun; indexes: { byStart: number } };
  videos: {
    key: string;
    value: {
      id: string;
      runId: string;
      blob: Blob;
      mimeType: string;
      durationMs: number;
      createdAt: number;
    };
    indexes: { byRun: string };
  };
}

let dbp: Promise<IDBPDatabase<ProofrunDB>> | null = null;
export function db() {
  dbp ??= openDB<ProofrunDB>('proofrun', 3, {
    upgrade(d, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        d.createObjectStore('media', { keyPath: 'id' }).createIndex('byRun', 'runId');
        d.createObjectStore('runs', { keyPath: 'id' }).createIndex('byStart', 'startedAt');
      }
      if (oldVersion < 2)
        d.createObjectStore('videos', { keyPath: 'id' }).createIndex('byRun', 'runId');
      if (oldVersion < 3) {
        tx.objectStore('runs').createIndex('byTest', 'testId');
        d.createObjectStore('projects', { keyPath: 'id' });
        d.createObjectStore('tests', { keyPath: 'id' }).createIndex('byProject', 'projectId');
        d.createObjectStore('suites', { keyPath: 'id' }).createIndex('byProject', 'projectId');
        d.createObjectStore('suiteRuns', { keyPath: 'id' }).createIndex('byStart', 'startedAt');
      }
    },
  });
  return dbp;
}

export async function putScreenshot(runId: string, full: Blob, thumb: Blob): Promise<string> {
  const id = crypto.randomUUID();
  await (
    await db()
  ).put('media', { id, runId, kind: 'screenshot', full, thumb, createdAt: Date.now() });
  return id;
}

export async function getMedia(id: string) {
  return (await db()).get('media', id);
}

export async function saveRun(run: RunRecord): Promise<void> {
  const d = await db();
  await d.put('runs', run);
  // Keep the saved test's "last run" badge current.
  if (run.testId && run.status !== 'running') {
    const t = await d.get('tests', run.testId);
    if (t)
      await d.put('tests', {
        ...t,
        lastRun: { id: run.id, status: run.status, at: run.endedAt ?? Date.now() },
      });
  }
}

export async function getRun(id: string) {
  return (await db()).get('runs', id);
}

/** Newest first. */
export async function listRuns(limit = 50, testId?: string): Promise<RunRecord[]> {
  const d = await db();
  const all = testId
    ? await d.getAllFromIndex('runs', 'byTest', testId)
    : await d.getAllFromIndex('runs', 'byStart');
  return all.sort((a, b) => b.startedAt - a.startedAt).slice(0, limit);
}

/** Deletes a run with its screenshots and video. */
export async function deleteRun(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(['runs', 'media', 'videos'], 'readwrite');
  for (const store of ['media', 'videos'] as const) {
    const keys = await tx.objectStore(store).index('byRun').getAllKeys(id);
    await Promise.all(keys.map((k) => tx.objectStore(store).delete(k)));
  }
  await tx.objectStore('runs').delete(id);
  await tx.done;
}

export async function putVideo(
  runId: string,
  blob: Blob,
  mimeType: string,
  durationMs: number,
): Promise<string> {
  const id = crypto.randomUUID();
  await (
    await db()
  ).put('videos', { id, runId, blob, mimeType, durationMs, createdAt: Date.now() });
  return id;
}

export async function getVideo(id: string) {
  return (await db()).get('videos', id);
}
