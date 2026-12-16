import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { planSchema } from '@/agent/schemas';
import { DEMO_PROJECT_ID, installDemo } from './demo';
import { DEMO_TESTS } from './examples';
import { getSuite, getTest, listTests, saveTest } from './library';
import { loadSecretStore, placeholdersIn, saveSecretStore } from './secrets';

describe('demo tests', () => {
  it('are five valid plans whose secrets the demo account provides', () => {
    expect(DEMO_TESTS).toHaveLength(5);
    for (const t of DEMO_TESTS) {
      expect(planSchema.safeParse(t.plan).success).toBe(true);
      for (const name of placeholdersIn(`${t.test} ${t.plan.steps.join(' ')}`))
        expect(['TEST_EMAIL', 'TEST_PASSWORD']).toContain(name);
    }
  });

  it("install once, refresh on reinstall, and keep the user's own data", async () => {
    await saveSecretStore({
      global: {},
      projects: { [DEMO_PROJECT_ID]: { TEST_PASSWORD: 'changed' } },
    });
    await installDemo('http://localhost:5000/');
    const first = await getTest('demo-checkout');
    expect(first).toMatchObject({
      projectId: DEMO_PROJECT_ID,
      startUrl: 'http://localhost:5000/#/login',
    });
    await saveTest({ ...first!, lastRun: { id: 'r1', status: 'passed', at: 1 } });

    await installDemo();
    const tests = (await listTests()).filter((t) => t.projectId === DEMO_PROJECT_ID);
    expect(tests).toHaveLength(5);
    expect(await getTest('demo-checkout')).toMatchObject({
      startUrl: 'http://localhost:4173/#/login',
      lastRun: { id: 'r1' },
    });
    expect((await getSuite('demo-smoke'))!.testIds).toEqual(DEMO_TESTS.map((t) => t.id));
    expect((await loadSecretStore()).projects[DEMO_PROJECT_ID]).toEqual({
      TEST_EMAIL: 'demo@proofrun.test',
      TEST_PASSWORD: 'changed',
    });
  });
});
