/**
 * Shared settings. Two workers at most: the build machine has little memory.
 * Files named *.integration.test.ts need real PostgreSQL or Redis. They run with
 * TEST_SUITE=integration, for which CI provides the services.
 */
const integration = process.env.TEST_SUITE === 'integration';
const ignored = ['**/node_modules/**', '**/dist/**'];

/** @type {import('vitest/config').ViteUserConfig} */
export const base = {
  test: {
    maxWorkers: process.env.CI ? 4 : 2,
    testTimeout: 15_000,
    include: [integration ? 'src/**/*.integration.test.ts' : 'src/**/*.test.{ts,tsx}'],
    exclude: integration ? ignored : [...ignored, 'src/**/*.integration.test.ts'],
  },
};
