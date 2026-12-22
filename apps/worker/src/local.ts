import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp, providersFrom, readConfig } from '@investinder/api';
import { openLocalDb } from '@investinder/db/local';
import {
  createConsoleMailer,
  createLocalStorage,
  createLocalTranscoder,
  createMemoryQueue,
  type Jobs,
  type MediaDeps,
  type OnJobError,
} from '@investinder/server';
import { pino } from 'pino';
import { createHandlers, createJobErrorHandler, scheduleRepeating, type Log } from './jobs';

/** API and worker in one process, for development only: no Docker, PostgreSQL, Redis or AWS. */
const logger = pino();
const log: Log = (message, details) => logger.info(details, message);
const config = readConfig(process.env);
const now = () => new Date();

// Everything is kept in .data, which git ignores. Delete that folder to start again.
const dataDir = process.env.LOCAL_DATA_DIR ?? join(import.meta.dirname, '../../../.data');
mkdirSync(dataDir, { recursive: true });
const local = await openLocalDb({ dataDir: join(dataDir, 'db') });
const storage = createLocalStorage({
  folder: join(dataDir, 'storage'),
  // On a phone, set this to the computer's network address, like EXPO_PUBLIC_API_URL.
  baseUrl: `${process.env.API_PUBLIC_URL ?? `http://localhost:${config.port}`}/local-storage`,
  secret: config.authSecret,
});

let onError: OnJobError = () => undefined;
const queue = createMemoryQueue<Jobs>({ onError: (job, error) => onError(job, error) });
const media: MediaDeps = {
  db: local.db,
  storage,
  transcoder: createLocalTranscoder(storage),
  queue,
  now,
};
onError = createJobErrorHandler({ log, media });
const stop = queue.start(createHandlers({ log, media }));
await scheduleRepeating(queue);

const app = await buildApp({
  db: local.db,
  config,
  storage,
  localStorage: storage,
  queue,
  now,
  mailer: createConsoleMailer((text) => {
    process.stdout.write(`${text}\n`);
    appendFileSync(join(dataDir, 'outbox.txt'), `${text}\n`);
  }),
  providers: providersFrom(config),
});
await app.listen({ host: config.host, port: config.port });
// The queue forgets everything when it stops, so pick up what an earlier run left behind.
await queue.enqueue('posts.sweep', {});
await queue.enqueue('streak.sweep', {});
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
