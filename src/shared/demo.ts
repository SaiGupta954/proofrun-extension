import { DEMO_SECRETS, DEMO_TESTS, DEMO_URL } from './examples';
import { saveProject, saveSuite, saveTest } from './library';
import { loadSecretStore, saveSecretStore } from './secrets';

export const DEMO_PROJECT_ID = 'demo-shop';

/**
 * Adds the demo shop project: five saved tests, a smoke suite, and the demo
 * account as project secrets. Safe to run again: it refreshes the same records,
 * keeps replay caches and run history, and never overwrites secrets you changed.
 */
export async function installDemo(baseUrl = DEMO_URL): Promise<{ tests: number }> {
  const base = baseUrl.replace(/\/+$/, '');
  await saveProject({ id: DEMO_PROJECT_ID, name: 'Demo shop', baseUrl: base });
  // Saved last-to-first: the Library lists the newest first.
  for (const t of [...DEMO_TESTS].reverse())
    await saveTest({
      id: t.id,
      projectId: DEMO_PROJECT_ID,
      name: t.name,
      test: t.test,
      plan: t.plan,
      startUrl: base + t.path,
    });
  await saveSuite({
    id: 'demo-smoke',
    projectId: DEMO_PROJECT_ID,
    name: 'Demo smoke',
    testIds: DEMO_TESTS.map((t) => t.id),
  });
  const store = await loadSecretStore();
  store.projects[DEMO_PROJECT_ID] = { ...DEMO_SECRETS, ...store.projects[DEMO_PROJECT_ID] };
  await saveSecretStore(store);
  return { tests: DEMO_TESTS.length };
}
