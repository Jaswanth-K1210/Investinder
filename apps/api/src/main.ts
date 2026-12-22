import { connect } from '@investinder/db';
import { createConsoleMailer, createSesMailer } from '@investinder/server';
import { Redis } from 'ioredis';
import { buildApp } from './app';
import { providersFrom } from './auth/providers';
import { readConfig } from './config';

const config = readConfig(process.env);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error(
    'DATABASE_URL is required. For local work without PostgreSQL run: pnpm dev:local',
  );

const db = connect(databaseUrl);
const redis = process.env.REDIS_URL
  ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 })
  : undefined;
const app = await buildApp({
  db,
  config,
  // readConfig refuses to start production without a real mailer, so codes never reach real logs.
  mailer: config.mail
    ? createSesMailer(config.mail)
    : createConsoleMailer((line) => process.stdout.write(`${line}\n`)),
  providers: providersFrom(config),
  now: () => new Date(),
  ...(redis ? { redis } : {}),
  logger: true,
});
await app.listen({ host: config.host, port: config.port });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app
      .close()
      .then(() => Promise.all([db.$disconnect(), redis?.quit()]))
      .then(() => process.exit(0));
  });
}
