import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp, providersFrom, readConfig } from '@investinder/api';
import { openLocalDb } from '@investinder/db/local';
import { createConsoleMailer, createMemoryQueue } from '@investinder/server';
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

// PostgreSQL runs inside this process and keeps its files in .data, which git ignores.
const dataDir = process.env.LOCAL_DATA_DIR ?? join(import.meta.dirname, '../../../.data');
mkdirSync(dataDir, { recursive: true });
const local = await openLocalDb({ dataDir: join(dataDir, 'db') });
const config = readConfig(process.env);
const app = await buildApp({
  db: local.db,
  config,
  mailer: createConsoleMailer((text) => {
    process.stdout.write(`${text}\n`);
    appendFileSync(join(dataDir, 'outbox.txt'), `${text}\n`);
  }),
  providers: providersFrom(config),
  now: () => new Date(),
});
await app.listen({ host: config.host, port: config.port });
logger.info(
  { port: config.port },
  'local API and worker ready. Emails, with sign-in codes, are printed here',
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stop();
    void app
      .close()
      .then(() => local.close())
      .then(() => process.exit(0));
  });
}
