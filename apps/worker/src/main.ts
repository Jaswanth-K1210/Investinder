import { connect } from '@investinder/db';
import {
  closeOnSignal,
  createBullQueue,
  mediaFromEnv,
  QUEUE_NAME,
  startBullWorker,
  type Jobs,
  type MediaDeps,
} from '@investinder/server';
import { pino } from 'pino';
import { createHandlers, createJobErrorHandler, scheduleRepeating, type Log } from './jobs';

const { REDIS_URL: redisUrl, DATABASE_URL: databaseUrl } = process.env;
if (!redisUrl || !databaseUrl)
  throw new Error('REDIS_URL and DATABASE_URL are required. For local work run: pnpm dev:local');

const logger = pino();
const log: Log = (message, details) => logger.info(details, message);
const db = connect(databaseUrl);
const queue = createBullQueue<Jobs>(redisUrl, QUEUE_NAME);
const media: MediaDeps = { db, queue, now: () => new Date(), ...mediaFromEnv(process.env) };
const stop = startBullWorker<Jobs>(redisUrl, QUEUE_NAME, createHandlers({ log, media }), {
  concurrency: Number(process.env.WORKER_CONCURRENCY ?? 2),
  onError: createJobErrorHandler({ log, media }),
});
await scheduleRepeating(queue);
// Catch up at once with whatever happened while no worker was running.
await queue.enqueue('streak.sweep', {}, { jobId: 'streak-sweep-start' });
await queue.enqueue('heartbeat', { sentAt: new Date().toISOString() });
logger.info('worker started');

closeOnSignal({
  steps: { jobs: stop, queue: () => queue.close(), database: () => db.$disconnect() },
  // A long video can take more than this. Its job then runs again on the next worker.
  limitMs: 25_000,
  log,
});
