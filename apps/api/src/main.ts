import { connect } from '@investinder/db';
import {
  closeOnSignal,
  createBullQueue,
  createConsoleMailer,
  createSesMailer,
  mediaFromEnv,
  QUEUE_NAME,
  type Jobs,
} from '@investinder/server';
import { buildApp } from './app';
import { providersFrom } from './auth/providers';
import { readConfig } from './config';
import { closeRedis, connectRedis } from './redis';

const config = readConfig(process.env);
const { DATABASE_URL: databaseUrl, REDIS_URL: redisUrl } = process.env;
if (!databaseUrl || !redisUrl)
  throw new Error('DATABASE_URL and REDIS_URL are required. For local work run: pnpm dev:local');

const db = connect(databaseUrl);
const redis = connectRedis(redisUrl);
redis.on('error', (error) => app.log.warn({ error: error.name }, 'redis connection problem'));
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

closeOnSignal({
  steps: {
    http: () => app.close(),
    queue: () => queue.close(),
    redis: () => closeRedis(redis),
    database: () => db.$disconnect(),
  },
  log: (message, details) => app.log.error(details, message),
});
