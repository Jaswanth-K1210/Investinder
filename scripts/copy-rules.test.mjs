import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISCLAIMER, findBannedCopy } from './copy-rules.mjs';

const words = (source) => findBannedCopy('x.tsx', source).map((hit) => hit.word.toLowerCase());

test('finds banned words in strings, templates and JSX', () => {
  assert.deepEqual(words("const a = 'See deal flow';"), ['deal', 'deal flow']);
  assert.deepEqual(words('const a = `They are raising ${x}`;'), ['raising']);
  assert.deepEqual(words('const a = <Text>Invest now</Text>;'), ['invest now']);
});
test('ignores code, comments and imports', () => {
  assert.deepEqual(words("import x from './offer'; // deal\nconst equity = 1;"), []);
});
test('allows the exact disclaimer, and only that', () => {
  assert.deepEqual(words(`const a = '${DISCLAIMER}';`), []);
  assert.deepEqual(words("const a = 'This is an offer of securities.';"), ['offer']);
});
