import { buildApp } from '@investinder/api';
import { createMemoryQueue } from '@investinder/server';
import { pino } from 'pino';
import { createHandlers, type Jobs } from './jobs';

/** API and worker in one process with an in-memory queue. For development only: no Docker needed. */
const logger = pino();
const queue = createMemoryQueue<Jobs>({
  onError: (job, error) => logger.error({ job, err: error }, 'job failed'),
});
const stop = queue.start(
  createHandlers({ log: (message, details) => logger.info(details, message) }),
);
await queue.enqueue('heartbeat', { sentAt: new Date().toISOString() });

const app = await buildApp({
  webOrigins: (process.env.WEB_ORIGINS ?? 'http://localhost:3000,http://localhost:8081').split(','),
});
const port = Number(process.env.API_PORT ?? 4000);
await app.listen({ host: '0.0.0.0', port });
logger.info({ port }, 'local API and worker ready');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stop();
    void app.close().then(() => process.exit(0));
  });
}
