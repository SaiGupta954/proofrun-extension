import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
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
    indexes: { byStart: number };
  };
}

let dbp: Promise<IDBPDatabase<ProofrunDB>> | null = null;
export function db() {
  dbp ??= openDB<ProofrunDB>('proofrun', 1, {
    upgrade(d) {
      d.createObjectStore('media', { keyPath: 'id' }).createIndex('byRun', 'runId');
      d.createObjectStore('runs', { keyPath: 'id' }).createIndex('byStart', 'startedAt');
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
  await (await db()).put('runs', run);
}
