import { useCallback, useEffect, useState } from 'react';
import {
  listProjects,
  listSuites,
  listTests,
  type Project,
  type SavedTest,
  type Suite,
} from '@/shared/library';
import { watchActiveRun } from '@/shared/run';

/** Tell every open Proofrun page that library data changed. */
const channel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('proofrun-library') : null;
export function libraryChanged() {
  channel?.postMessage('changed');
  window.dispatchEvent(new Event('proofrun-library'));
}

export interface LibraryData {
  projects: Project[];
  tests: SavedTest[];
  suites: Suite[];
  loaded: boolean;
  reload: () => void;
}

/** All projects, tests and suites; reloads on library changes and when a run ends. */
export function useLibrary(): LibraryData {
  const [data, setData] = useState<Omit<LibraryData, 'reload'>>({
    projects: [],
    tests: [],
    suites: [],
    loaded: false,
  });
  const reload = useCallback(() => {
    void Promise.all([listProjects(), listTests(), listSuites()]).then(
      ([projects, tests, suites]) => setData({ projects, tests, suites, loaded: true }),
    );
  }, []);
  useEffect(() => {
    reload();
    const on = () => reload();
    channel?.addEventListener('message', on);
    window.addEventListener('proofrun-library', on);
    // A finished run updates its test's "last run" badge.
    const off = watchActiveRun((r) => r && r.status !== 'running' && reload());
    return () => {
      channel?.removeEventListener('message', on);
      window.removeEventListener('proofrun-library', on);
      off();
    };
  }, [reload]);
  return { ...data, reload };
}
