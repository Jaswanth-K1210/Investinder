import { defineConfig } from '@playwright/test';

/** Runs the browser build at iPhone 13 size. It proves flows, not native behaviour. */
export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/live*.spec.ts',
  workers: process.env.CI ? 2 : 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    actionTimeout: 7_000,
    baseURL: 'http://127.0.0.1:8099',
    viewport: { width: 390, height: 844 },
    // CI installs Chromium. A development PC can use the Chrome it already has.
    ...(process.env.CI ? {} : { channel: 'chrome' }),
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: 'http://127.0.0.1:8099',
    reuseExistingServer: false,
  },
});
