import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** The same browser build against the real API, on a new database that lives in a temp folder. */
process.env.LIVE_DATA_DIR ??= mkdtempSync(join(tmpdir(), 'investinder-live-'));

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: '**/live*.spec.ts',
  workers: 1,
  timeout: 60_000,
  use: { ...base.use, baseURL: 'http://127.0.0.1:8098' },
  webServer: [
    {
      command: 'node e2e/serve.mjs',
      env: { DIST: 'dist-live', PORT: '8098' },
      url: 'http://127.0.0.1:8098',
      reuseExistingServer: false,
    },
    {
      command: 'pnpm --filter @investinder/worker exec tsx src/local.ts',
      env: {
        LOCAL_DATA_DIR: process.env.LIVE_DATA_DIR,
        API_HOST: '127.0.0.1',
        API_PORT: '4099',
        API_PUBLIC_URL: 'http://127.0.0.1:4099',
        WEB_ORIGINS: 'http://127.0.0.1:8098',
      },
      url: 'http://127.0.0.1:4099/health',
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
