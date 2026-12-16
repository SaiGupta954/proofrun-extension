import { useEffect, useState } from 'react';
import { getControl, IDLE, watchControl, type ControlState } from '@/shared/control';
import type { SuiteRun } from '@/shared/library';
import { getActiveRun, watchActiveRun, type RunRecord } from '@/shared/run';
import { getActiveSuite, watchActiveSuite } from '@/shared/suite';

export function useActiveRun(): { run: RunRecord | null; loaded: boolean } {
  const [state, setState] = useState<{ run: RunRecord | null; loaded: boolean }>({
    run: null,
    loaded: false,
  });
  useEffect(() => {
    void getActiveRun().then((run) => setState({ run, loaded: true }));
    return watchActiveRun((run) => setState({ run, loaded: true }));
  }, []);
  return state;
}

export function useControl(): ControlState {
  const [state, setState] = useState<ControlState>(IDLE);
  useEffect(() => {
    void getControl().then(setState);
    return watchControl(setState);
  }, []);
  return state;
}

/** Current time, ticking while `active`. */
export function useNow(active: boolean, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [active, everyMs]);
  return now;
}

export function useActiveSuite(): SuiteRun | null {
  const [suite, setSuite] = useState<SuiteRun | null>(null);
  useEffect(() => {
    void getActiveSuite().then(setSuite);
    return watchActiveSuite(setSuite);
  }, []);
  return suite;
}
