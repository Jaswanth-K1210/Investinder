import { pageOf, reelSchema } from '@investinder/contracts';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHarness, START, type Harness, type Person } from '../testing/harness';

/** plan.md section 11: 95% of answers under 300 ms, with 1,000 startups and 20,000 posts. */
const LIMIT_MS = 300;
const STARTUPS = 1_000;
const POSTS = 20;

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
  const { db } = h.test;
  await db.$executeRaw`
    INSERT INTO startups (id, slug, name, one_liner, sector, stage, city, time_zone, cadence_days, updated_at)
    SELECT gen_random_uuid(), 'load-' || n, 'Load ' || n, 'One line', (ARRAY['saas','climate','fintech'])[1 + n % 3],
      (ARRAY['idea','prototype','launched','growing'])[1 + n % 4]::"Stage", 'Pune', 'Asia/Kolkata', 1, ${START}
    FROM generate_series(1, ${STARTUPS}::int) n`;
  await db.$executeRaw`
    INSERT INTO streaks (startup_id, current, longest, cadence_days, first_day, last_day)
    SELECT id, 1 + length(name), 40, 1, '2026-12-01', '2026-12-23' FROM startups`;
  await db.$executeRaw`
    INSERT INTO posts (id, startup_id, client_key, format, caption, tags, status, base_points, published_at, ready_at, views, completions, updated_at)
    SELECT gen_random_uuid(), s.id, gen_random_uuid(), 'video', 'Update ' || n, '{product}', 'published', 1,
      ${START}::timestamptz - (n * 20 + random() * 20) * interval '1 hour', ${START}, (random() * 50)::int, (random() * 20)::int, ${START}
    FROM startups s, generate_series(1, ${POSTS}::int) n`;
  await db.$executeRaw`
    INSERT INTO media_assets (id, post_id, position, content_type, size_bytes, status, duration_ms, playback_key, thumbnail_key)
    SELECT gen_random_uuid(), id, 0, 'video/mp4', 1, 'ready', 40000, 'media/x/index.m3u8', 'media/x/thumb.jpg' FROM posts`;
  // PostgreSQL does this by itself a little after a large change.
  await db.$executeRawUnsafe('ANALYZE');
}, 120_000);
afterAll(() => h.close());

/** An investor with a history: watched reels, cooldowns and follows. */
async function investor(name: string): Promise<Person> {
  const person = await h.investor(name);
  const { db } = h.test;
  await db.$executeRaw`
    INSERT INTO seen_posts (user_id, post_id, completed, seen_at)
    SELECT ${person.id}::uuid, id, true, ${START} FROM posts ORDER BY id LIMIT 2000`;
  await db.$executeRaw`
    INSERT INTO passes (id, user_id, startup_id, count, passed_at, hidden_until, streak_then)
    SELECT gen_random_uuid(), ${person.id}::uuid, id, 1, ${START}::timestamptz - interval '20 days',
      ${START}::timestamptz + CASE WHEN row_number() OVER (ORDER BY id) % 2 = 0 THEN interval '9 days' ELSE interval '-6 days' END, 3
    FROM startups ORDER BY id LIMIT 200`;
  await db.$executeRaw`
    INSERT INTO follows (user_id, startup_id, created_at)
    SELECT ${person.id}::uuid, id, ${START} FROM startups ORDER BY id DESC LIMIT 200`;
  return person;
}

it('answers Discover and Following within the limit', async () => {
  const people: Person[] = [];
  for (let i = 0; i < 5; i += 1) people.push(await investor(`Load ${i}`));
  const times: Record<string, number[]> = { first: [], next: [], following: [] };
  async function read(kind: string, as: Person, url: string) {
    const start = performance.now();
    const reply = await h.call(as, 'GET', url);
    times[kind]!.push(performance.now() - start);
    expect(reply.status).toBe(200);
    const page = pageOf(reelSchema).parse(reply.body);
    expect(page.items).toHaveLength(10);
    return page;
  }
  // One warm-up for connections and prepared statements, as on a server that is already running.
  await read('first', people[0]!, '/feed/discover');
  times.first = [];
  for (let round = 0; round < 8; round += 1) {
    for (const person of people) {
      const page = await read('first', person, '/feed/discover');
      await read('next', person, `/feed/discover?cursor=${page.nextCursor}`);
      await read('following', person, '/feed/following');
    }
  }
  for (const [kind, all] of Object.entries(times)) {
    const sorted = all.sort((a, b) => a - b);
    const at = (share: number) => Math.round(sorted[Math.ceil(sorted.length * share) - 1]!);
    process.stdout.write(
      `feed ${kind}: ${all.length} requests, median ${at(0.5)} ms, 95% ${at(0.95)} ms\n`,
    );
    expect(at(0.95), kind).toBeLessThan(LIMIT_MS);
  }
  // Five people at the same moment.
  const start = performance.now();
  await Promise.all(people.map((person) => h.call(person, 'GET', '/feed/discover')));
  process.stdout.write(`five at once: ${Math.round(performance.now() - start)} ms\n`);
}, 120_000);
