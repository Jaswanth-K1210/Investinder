import { createBullQueue, startBullWorker } from '@investinder/server';
import { pino } from 'pino';
import { createHandlers, QUEUE_NAME, type Jobs } from './jobs';

const redisUrl = process.env.REDIS_URL;
if (!redisUrl)
  throw new Error('REDIS_URL is required. For local work without Redis run: pnpm dev:local');

const logger = pino();
const queue = createBullQueue<Jobs>(redisUrl, QUEUE_NAME);
const stop = startBullWorker<Jobs>(
  redisUrl,
  QUEUE_NAME,
  createHandlers({ log: (message, details) => logger.info(details, message) }),
  { onError: (job, error) => logger.error({ job, err: error }, 'job failed') },
);
await queue.enqueue('heartbeat', { sentAt: new Date().toISOString() });
logger.info('worker started');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void Promise.all([stop(), queue.close()]).then(() => process.exit(0)));
}
