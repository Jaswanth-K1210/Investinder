import { randomUUID } from 'node:crypto';
import { openTestDb, type TestDb } from '@investinder/db/testing';
import {
  createBullQueue,
  createStreakHandlers,
  refreshStreak,
  startBullWorker,
  type JobHandlers,
  type JobQueue,
  type Jobs,
  type StreakDeps,
} from '@investinder/server';
import { afterAll, beforeAll, expect, it } from 'vitest';

const url = process.env.TEST_REDIS_URL;
const name = `streaks-${process.pid}-${Date.now()}`;

/** Real Redis, real PostgreSQL and real waiting. Only the date is moved, to two seconds to midnight. */
const MIDNIGHT = Date.parse('2026-12-24T18:30:00Z');
const shift = MIDNIGHT - 2_000 - Date.now();
const now = () => new Date(Date.now() + shift);

let test: TestDb;
let queue: JobQueue<Jobs>;
let deps: StreakDeps;
let stop: (() => Promise<void>) | undefined;
const startWorker = () => {
  stop = startBullWorker<Jobs>(
    url!,
    name,
    createStreakHandlers(deps) as unknown as JobHandlers<Jobs>,
  );
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  if (!url) throw new Error('TEST_REDIS_URL is required for integration tests');
  test = await openTestDb();
  queue = createBullQueue<Jobs>(url, name);
  deps = {
    db: test.db,
    now,
    queue: {
      ...queue,
      enqueue: (job, data, { runAt, ...options } = {}) =>
        queue.enqueue(job, data, {
          ...options,
          ...(runAt ? { runAt: new Date(runAt.getTime() - shift) } : {}),
        }),
    },
  };
});
afterAll(async () => {
  await stop?.();
  await queue.close();
  await test.close();
});

it('a worker that was stopped across a deadline catches up when it starts again', async () => {
  const { id: startupId } = await test.db.startup.create({
    data: {
      slug: `restart-${randomUUID()}`,
      name: 'Restart Works',
      oneLiner: 'Stops at midnight',
      sector: 'other',
      stage: 'idea',
      city: 'Pune',
      timeZone: 'Asia/Kolkata',
      cadenceDays: 1,
      streak: { create: { cadenceDays: 1 } },
      posts: {
        create: {
          clientKey: randomUUID(),
          format: 'video',
          status: 'published',
          basePoints: 1,
          publishedAt: new Date(MIDNIGHT - 30 * 3_600_000),
        },
      },
    },
  });
  const states = async () =>
    (await test.db.streakWindow.findMany({ where: { startupId }, orderBy: { index: 'asc' } })).map(
      (window) => window.status,
    );

  startWorker();
  await refreshStreak(deps, startupId);
  expect(await states()).toEqual(['kept', 'open']);
  await stop!();
  await wait(MIDNIGHT + 500 - now().getTime());
  expect(await states()).toEqual(['kept', 'open']);

  startWorker();
  for (let i = 0; i < 100 && (await states()).length < 3; i += 1) await wait(50);
  expect(await states()).toEqual(['kept', 'at_risk', 'open']);
});
