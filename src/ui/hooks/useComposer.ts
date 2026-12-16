import { create } from 'zustand';
import type { Plan } from '@/agent/schemas';

type Stage = 'compose' | 'planning' | 'review';
const PROJECT_KEY = 'proofrun:panelProject';

/**
 * The side panel's test draft, shared by the composer and the library (which
 * can load a saved test into it).
 */
interface ComposerState {
  stage: Stage;
  draft: string;
  plan: Plan | null;
  planUsage?: { input: number; output: number };
  /** The saved test being edited, if any. */
  testId?: string;
  testName?: string;
  /** Project used for new tests and for secrets. Remembered per browser. */
  projectId?: string;
  set: (patch: Partial<Omit<ComposerState, 'set' | 'load' | 'reset' | 'setProject'>>) => void;
  load: (t: { id: string; name: string; test: string; plan: Plan; projectId?: string }) => void;
  reset: () => void;
  setProject: (id?: string) => void;
}

export const useComposer = create<ComposerState>((set) => ({
  stage: 'compose',
  draft: '',
  plan: null,
  projectId: localStorage.getItem(PROJECT_KEY) ?? undefined,
  set: (patch) => set(patch),
  load: (t) =>
    set({
      stage: 'review',
      draft: t.test,
      plan: t.plan,
      planUsage: undefined,
      testId: t.id,
      testName: t.name,
      projectId: t.projectId,
    }),
  reset: () =>
    set({
      stage: 'compose',
      draft: '',
      plan: null,
      planUsage: undefined,
      testId: undefined,
      testName: undefined,
    }),
  setProject: (id) => {
    if (id) localStorage.setItem(PROJECT_KEY, id);
    else localStorage.removeItem(PROJECT_KEY);
    set({ projectId: id });
  },
}));
