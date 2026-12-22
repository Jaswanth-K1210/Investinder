import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBullQueue, startBullWorker, type JobQueue } from '../index';

type Jobs = { greet: { name: string } };
const url = process.env.TEST_REDIS_URL;
const name = `test-${process.pid}-${Date.now()}`;

async function until(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('Timed out');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe('BullMQ on real Redis', () => {
  let queue: JobQueue<Jobs>;
  let stop: () => Promise<void>;
  const seen: string[] = [];

  beforeAll(() => {
    if (!url) throw new Error('TEST_REDIS_URL is required for integration tests');
    queue = createBullQueue<Jobs>(url, name);
    stop = startBullWorker<Jobs>(url, name, { greet: async (job) => void seen.push(job.name) });
  });
  afterAll(async () => {
    await stop();
    await queue.close();
  });

  it('runs a job, and holds a delayed one', async () => {
    const start = Date.now();
    await queue.enqueue(
      'greet',
      { name: 'later' },
      { runAt: new Date(start + 600), jobId: 'later' },
    );
    await queue.enqueue(
      'greet',
      { name: 'later' },
      { runAt: new Date(start + 600), jobId: 'later' },
    );
    await queue.enqueue('greet', { name: 'now' });
    await until(() => seen.length === 2);
    expect(seen).toEqual(['now', 'later']);
    expect(Date.now() - start).toBeGreaterThanOrEqual(590);
  });
});
