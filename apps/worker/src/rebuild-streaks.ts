import { connect } from '@investinder/db';
import { createBullQueue, QUEUE_NAME, rebuildStreaks, type Jobs } from '@investinder/server';

/** pnpm --filter @investinder/worker rebuild-streaks [slug]. Without a slug: every startup. */
const { REDIS_URL: redisUrl, DATABASE_URL: databaseUrl } = process.env;
if (!redisUrl || !databaseUrl) throw new Error('REDIS_URL and DATABASE_URL are required');

const db = connect(databaseUrl);
const queue = createBullQueue<Jobs>(redisUrl, QUEUE_NAME);
const wrong = await rebuildStreaks({ db, queue, now: () => new Date() }, process.argv[2]);
process.stdout.write(
  wrong.length === 0
    ? 'Every stored streak was right.\n'
    : `Corrected ${wrong.length}: ${wrong.join(', ')}\n`,
);
await queue.close();
await db.$disconnect();
