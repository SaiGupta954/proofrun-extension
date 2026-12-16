import { defineConfig } from '@playwright/test';

// End-to-end tests load the built extension (.output/chrome-mv3) into Chromium.
// Run `pnpm test:e2e`, which builds first. Set PROOFRUN_CHROMIUM to use a
// specific Chromium binary instead of Playwright's own.
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
});
