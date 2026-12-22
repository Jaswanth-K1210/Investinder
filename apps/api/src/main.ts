import { connect } from '@investinder/db';
import {
  createBullQueue,
  createConsoleMailer,
  createSesMailer,
  mediaFromEnv,
  QUEUE_NAME,
  type Jobs,
} from '@investinder/server';
import { Redis } from 'ioredis';
import { buildApp } from './app';
import { providersFrom } from './auth/providers';
import { readConfig } from './config';

const config = readConfig(process.env);
const { DATABASE_URL: databaseUrl, REDIS_URL: redisUrl } = process.env;
if (!databaseUrl || !redisUrl)
  throw new Error('DATABASE_URL and REDIS_URL are required. For local work run: pnpm dev:local');

const db = connect(databaseUrl);
const redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
const queue = createBullQueue<Jobs>(redisUrl, QUEUE_NAME);
const app = await buildApp({
  db,
  config,
  // readConfig refuses to start production without a real mailer, so codes never reach real logs.
  mailer: config.mail
    ? createSesMailer(config.mail)
    : createConsoleMailer((line) => process.stdout.write(`${line}\n`)),
  providers: providersFrom(config),
  now: () => new Date(),
  storage: mediaFromEnv(process.env).storage,
  queue,
  redis,
  logger: true,
});
await app.listen({ host: config.host, port: config.port });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app
      .close()
      .then(() => Promise.all([db.$disconnect(), redis.quit(), queue.close()]))
      .then(() => process.exit(0));
  });
}
