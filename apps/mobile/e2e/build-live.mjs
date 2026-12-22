/* Builds the browser version that talks to the real API instead of the mock world. */
import { spawnSync } from 'node:child_process';

const result = spawnSync('pnpm exec expo export --platform web --output-dir dist-live', {
  shell: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    EXPO_PUBLIC_DATA: 'live',
    EXPO_PUBLIC_API_URL: 'http://127.0.0.1:4099',
  },
});
process.exit(result.status ?? 1);
