/* Fails when user-facing text uses wording that plan.md section 9 bans. Run by `pnpm lint`. */
import { globSync, readFileSync } from 'node:fs';
import { findBannedCopy } from './copy-rules.mjs';

/** Legal pages may use these words, and the solicitation filter has to list them. */
const EXEMPT = [
  /apps\/web\/src\/app\/\(legal\)\//,
  /packages\/core\/src\/solicitation\.ts$/,
  /\.test\.tsx?$/,
  /\/generated\//,
  /\.d\.ts$/,
];

let failures = 0;
for (const path of globSync(['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'])) {
  const file = path.replaceAll('\\', '/');
  if (EXEMPT.some((pattern) => pattern.test(file))) continue;
  for (const { line, word, text } of findBannedCopy(file, readFileSync(path, 'utf8'))) {
    failures += 1;
    console.error(`${file}:${line} banned wording "${word}" in: ${text}`);
  }
}
if (failures) process.exit(1);
console.log('Copy check passed');
