import { afterAll, beforeAll, expect, it } from 'vitest';
import { openTestDb, type TestDb } from './testing';

let test: TestDb;
beforeAll(async () => void (test = await openTestDb()));
afterAll(() => test.close());

it('opens a migrated, empty database and can empty it again', async () => {
  expect(await test.db.user.count()).toBe(0);
  await test.db.user.create({ data: { email: 'asha@example.com' } });
  expect(await test.db.user.count()).toBe(1);
  await test.reset();
  expect(await test.db.user.count()).toBe(0);
});
