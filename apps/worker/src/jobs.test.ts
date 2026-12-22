import { createMemoryQueue, type Jobs, type MediaDeps } from '@investinder/server';
import { expect, it } from 'vitest';
import { createHandlers } from './jobs';

const media = {} as MediaDeps;

it('runs the sample job from the queue', async () => {
  const lines: unknown[] = [];
  const queue = createMemoryQueue<Jobs>();
  await queue.enqueue('heartbeat', { sentAt: '2026-12-23T00:00:00.000Z' });
  await queue.runDue(
    createHandlers({ media, log: (message, details) => lines.push([message, details]) }),
  );
  expect(lines).toEqual([['heartbeat', { sentAt: '2026-12-23T00:00:00.000Z' }]]);
});
