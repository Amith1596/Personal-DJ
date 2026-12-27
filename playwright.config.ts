import { defineConfig } from '@playwright/test';

const port = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 800 },
    serviceWorkers: 'block',
    // Uses Playwright's own browser, never the installed Chrome: starting several
    // hidden copies of that can crash and show the owner a crash report.
    // STUDIO_TEST_BROWSER points at another Chromium if that one is not installed.
    launchOptions: { executablePath: process.env.STUDIO_TEST_BROWSER || undefined, args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: `pnpm start -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
