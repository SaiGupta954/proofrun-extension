import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
// @ts-expect-error: plain JS helpers
import { startDemo } from '../demo-shop/server.mjs';
import { DEMO_TESTS } from '../src/shared/examples';
// @ts-expect-error: plain JS helpers
import { startFakeModel } from './fake-model.mjs';

const EXT = resolve(import.meta.dirname, '../.output/chrome-mv3');
const PORT = 4174;
const SHOP = `http://localhost:${PORT}`;

let ctx: BrowserContext;
let ext: Page; // an extension page, for chrome.* calls
let shop: Page;
let model: { prompts: unknown[]; url: string; server: { close(): void } };
let demo: { close(): void };

const testById = (id: string) => DEMO_TESTS.find((t) => t.id === id)!;
const bug = (name: string, on: boolean) =>
  fetch(`${SHOP}/api/bugs`, { method: 'POST', body: JSON.stringify({ bug: name, on }) });

type Run = {
  error?: string;
  status: string;
  llmCalls: number;
  steps: { source: string; label: string }[];
  assertions: { description: string; pass: boolean; actual: string }[];
  replay?: { replayed: number; active: boolean; healed?: { step: number; reason: string } };
};

async function run(id: string, opts: { replay?: boolean } = {}): Promise<Run> {
  await shop.goto(`${SHOP}/#/shop`);
  await shop.evaluate(() => localStorage.clear());
  const t = testById(id);
  const tabId = await ext.evaluate(
    async (url) => (await chrome.tabs.query({ url: `${url}/*` }))[0]!.id!,
    SHOP,
  );
  const res = await ext.evaluate(
    (payload) => chrome.runtime.sendMessage({ type: 'run:start', payload }),
    {
      tabId,
      test: t.test,
      plan: t.plan,
      testId: t.id,
      projectId: 'demo-shop',
      startUrl: SHOP + t.path,
      ...opts,
    },
  );
  expect(res, JSON.stringify(res)).toMatchObject({ ok: true });
  let r: Run | undefined;
  await expect
    .poll(
      async () => {
        r = await ext.evaluate(
          async () =>
            (await chrome.storage.session.get('proofrun:activeRun'))['proofrun:activeRun'] as Run,
        );
        return r?.status;
      },
      { timeout: 60_000, intervals: [300] },
    )
    .not.toBe('running');
  // Let finish() save the run and its replay cache.
  await ext.waitForTimeout(500);
  if (process.env.DEBUG_E2E) console.log(JSON.stringify(r, null, 1).slice(0, 4000));
  return r!;
}

test.beforeAll(async () => {
  // Its own shop on its own port, so a `pnpm demo` you have running is never touched.
  demo = await startDemo(PORT);
  model = await startFakeModel();
  ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'proofrun-e2e-')), {
    headless: true,
    channel: 'chromium',
    executablePath: process.env.PROOFRUN_CHROMIUM || undefined,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      // A site that is not on the default allowed list, served by the demo shop.
      '--host-resolver-rules=MAP lumen.example 127.0.0.1',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
    ],
    viewport: { width: 1280, height: 860 },
  });
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const id = new URL(sw.url()).host;
  ext = await ctx.newPage();
  await ext.goto(`chrome-extension://${id}/report.html`);
  await ext.evaluate(
    (baseUrl) =>
      chrome.storage.local.set({
        'proofrun:settings': {
          onboarded: true,
          activeProvider: 'ollama',
          providers: { ollama: { model: 'fake-e2e', baseUrl } },
        },
      }),
    model.url,
  );
  shop = await ctx.newPage();
  await shop.goto(SHOP);

  // Add the demo tests through the real side panel UI.
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${id}/sidepanel.html`);
  await panel
    .getByRole('radio', { name: 'Library' })
    .or(panel.getByRole('button', { name: 'Library' }))
    .first()
    .click();
  await panel.getByRole('button', { name: 'Add demo tests' }).click();
  await expect(panel.getByText('Demo smoke', { exact: true })).toBeVisible();
  for (const t of DEMO_TESTS) await expect(panel.getByText(t.name, { exact: true })).toBeVisible();
  await panel.close();
});

test.afterAll(async () => {
  await ctx?.close();
  model?.server.close();
  demo?.close();
});

test('a passing test, then a replay with no model calls', async () => {
  const first = await run('demo-cart-total');
  expect(first.status).toBe('passed');
  expect(first.assertions.map((a) => a.pass)).toEqual([true, true, true]);
  expect(first.llmCalls).toBeGreaterThan(0);

  const before = model.prompts.length;
  const second = await run('demo-cart-total');
  expect(second.status).toBe('passed');
  expect(second.llmCalls).toBe(0);
  expect(model.prompts.length).toBe(before);
  expect(second.steps.every((s) => s.source === 'replay')).toBe(true);
});

test('a switched-on bug makes the test fail with the real value', async () => {
  await bug('wrong-total', true);
  try {
    const r = await run('demo-cart-total');
    expect(r.status).toBe('failed');
    const total = r.assertions.find((a) => a.description.includes('total'))!;
    expect(total).toMatchObject({ pass: false, actual: expect.stringContaining('$27.50') });
  } finally {
    await bug('wrong-total', false);
  }
});

test('a JavaScript error downgrades the "no errors" check', async () => {
  await bug('console-error', true);
  try {
    const r = await run('demo-cart-total', { replay: false });
    expect(r.status).toBe('failed');
    expect(r.assertions.find((a) => /no errors/i.test(a.description))!.pass).toBe(false);
  } finally {
    await bug('console-error', false);
  }
});

test('login: passes, and fails when valid logins are rejected', async () => {
  const ok = await run('demo-login');
  expect(ok.status).toBe('passed');
  // The demo password never reaches the model.
  expect(JSON.stringify(model.prompts)).not.toContain('proofrun-demo');

  await bug('login-rejects', true);
  try {
    const bad = await run('demo-login', { replay: false });
    expect(bad.status).toBe('failed');
    expect(bad.assertions[0]).toMatchObject({
      pass: false,
      actual: expect.stringContaining('Invalid'),
    });
  } finally {
    await bug('login-rejects', false);
  }
});

test('promo code: 10% off, and a bug that ignores it', async () => {
  expect((await run('demo-promo')).status).toBe('passed');
  await bug('promo-ignored', true);
  try {
    const r = await run('demo-promo', { replay: false });
    expect(r.status).toBe('failed');
    expect(r.assertions.at(-1)).toMatchObject({
      pass: false,
      actual: expect.stringContaining('$25.00'),
    });
  } finally {
    await bug('promo-ignored', false);
  }
});

test('checkout: the test card is allowed on localhost, a renamed button self-heals, a 500 fails', async () => {
  const ok = await run('demo-checkout');
  expect(ok.status, ok.error).toBe('passed');

  await bug('renamed-checkout', true);
  try {
    const healed = await run('demo-checkout');
    expect(healed.status, healed.error).toBe('passed');
    expect(healed.replay).toMatchObject({
      active: false,
      healed: { reason: expect.stringContaining('Checkout') },
    });
    expect(healed.llmCalls).toBeGreaterThan(0);
    expect(healed.llmCalls).toBeLessThan(ok.llmCalls);
  } finally {
    await bug('renamed-checkout', false);
  }

  await bug('checkout-500', true);
  try {
    const bad = await run('demo-checkout', { replay: false });
    expect(bad.status).toBe('failed');
    expect(bad.assertions[0]).toMatchObject({
      pass: false,
      actual: expect.stringContaining('went wrong'),
    });
  } finally {
    await bug('checkout-500', false);
  }
});

test('a plain task from an empty tab: asks before opening a new site, then goes there', async () => {
  const blank = await ctx.newPage();
  // A marker tells this blank tab apart from the browser's first one.
  await blank.goto('about:blank#task');
  const tabId = await ext.evaluate(
    async () => (await chrome.tabs.query({})).find((t) => t.url === 'about:blank#task')!.id!,
  );
  const task = 'Open the Lumen shop';
  const res = await ext.evaluate(
    (payload) => chrome.runtime.sendMessage({ type: 'run:start', payload }),
    {
      tabId,
      test: task,
      plan: { title: task, steps: [`Open http://lumen.example:${PORT}`], assertions: [] },
    },
  );
  expect(res, JSON.stringify(res)).toMatchObject({ ok: true });
  const active = async () =>
    (await ext.evaluate(
      async () => (await chrome.storage.session.get('proofrun:activeRun'))['proofrun:activeRun'],
    )) as Run & {
      pendingConfirm?: { site?: string };
    };
  await expect
    .poll(async () => (await active())?.pendingConfirm?.site, { timeout: 30_000 })
    .toBe('lumen.example');
  expect(blank.url()).toBe('about:blank#task'); // nothing opened before the user agreed
  await ext.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'run:confirm', payload: { approve: true } }),
  );
  await expect.poll(async () => (await active())?.status, { timeout: 60_000 }).toBe('passed');
  expect(blank.url()).toContain(`lumen.example:${PORT}`);
  const settings = await ext.evaluate(
    async () => (await chrome.storage.local.get('proofrun:settings'))['proofrun:settings'],
  );
  expect((settings as { allowedDomains: string[] }).allowedDomains).toContain('lumen.example');
  await blank.close();
});

test('the microphone page asks for and confirms access', async () => {
  const id = new URL(ext.url()).host;
  const mic = await ctx.newPage();
  await mic.goto(`chrome-extension://${id}/mic.html`);
  await expect(mic.getByText('Microphone allowed')).toBeVisible();
});
