import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import {
  assertJobId,
  DEFAULT_ATTEMPTS,
  RETRY_DELAY_MS,
  type JobHandlers,
  type JobMap,
  type JobQueue,
  type OnJobError,
} from './types';

export function createBullQueue<Jobs extends JobMap>(
  redisUrl: string,
  name: string,
): JobQueue<Jobs> {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(name, { connection });
  return {
    async enqueue(job, data, { jobId, runAt, attempts = DEFAULT_ATTEMPTS } = {}) {
      if (jobId) assertJobId(jobId);
      await queue.add(job, data, {
        ...(jobId ? { jobId } : {}),
        delay: Math.max(0, (runAt?.getTime() ?? 0) - Date.now()),
        attempts,
        backoff: { type: 'exponential', delay: RETRY_DELAY_MS },
        // Finished jobs are removed so that their id can be used again.
        removeOnComplete: true,
        removeOnFail: true,
      });
    },
    async every(job, ms, data) {
      await queue.upsertJobScheduler(`every-${job}`, { every: ms }, { name: job, data });
    },
    async cancel(jobId) {
      await queue.remove(jobId);
    },
    async close() {
      await queue.close();
      await connection.quit();
    },
  };
}

/** Starts processing. Returns a function that finishes the current jobs and then stops. */
export function startBullWorker<Jobs extends JobMap>(
  redisUrl: string,
  name: string,
  handlers: JobHandlers<Jobs>,
  options: { concurrency?: number; onError?: OnJobError } = {},
): () => Promise<void> {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const worker = new Worker(
    name,
    async (job) => {
      const handler = handlers[job.name as keyof Jobs & string];
      if (!handler) throw new Error(`No handler for job ${job.name}`);
      await handler(job.data as never);
    },
    { connection, concurrency: options.concurrency ?? 5 },
  );
  worker.on('failed', (job, error) => {
    if (!job) return;
    const final = job.attemptsMade >= (job.opts.attempts ?? 1);
    options.onError?.({ name: job.name, attempt: job.attemptsMade, final, data: job.data }, error);
  });
  worker.on('error', (error) =>
    options.onError?.({ name: 'worker', attempt: 0, final: false }, error),
  );
  return async () => {
    await worker.close();
    await connection.quit();
  };
}
