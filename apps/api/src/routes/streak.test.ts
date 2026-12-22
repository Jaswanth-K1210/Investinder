import { randomUUID } from 'node:crypto';
import { startupProfileSchema, streakControlsSchema } from '@investinder/contracts';
import {
  markStreak,
  rebuildStreaks,
  refreshStreak,
  remind,
  sweepStreaks,
  type StreakReminderEvent,
} from '@investinder/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { clip } from '../testing/clips';
import { createHarness, type Harness, type Person } from '../testing/harness';

type Founder = Person & { startupId: string; slug: string };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The clock starts on 23 December 2026 at 11:30 in India, so a daily window closes in 12.5 hours. */
describe('streaks', () => {
  let h: Harness;
  const reminded: StreakReminderEvent[] = [];
  beforeAll(async () => {
    h = await createHarness();
    h.media.onReminder = async (_tx, event) => void reminded.push(event);
  });
  afterEach(async () => {
    reminded.length = 0;
    await h.reset();
  });
  afterAll(() => h.close());

  /** What the worker does at the end of processing, without the processing. */
  async function post(founder: Founder, points = 1): Promise<string> {
    const { id } = await h.test.db.post.create({
      data: {
        startupId: founder.startupId,
        clientKey: randomUUID(),
        format: points === 1 ? 'video' : 'text_photo',
        status: 'published',
        basePoints: points,
        publishedAt: h.clock.now,
        readyAt: h.clock.now,
        createdAt: h.clock.now,
      },
    });
    await h.test.db.$transaction((tx) => markStreak(tx, founder.startupId));
    await refreshStreak(h.media, founder.startupId);
    return id;
  }
  const profile = async (founder: Founder, as: Person | null = null) =>
    startupProfileSchema.parse((await h.call(as, 'GET', `/startups/${founder.slug}`)).body);
  const states = async (founder: Founder) =>
    (await profile(founder)).panel.windows.map((window) => window.status);
  const stored = async (startupId: string) => {
    const { db } = h.test;
    return {
      summary: await db.streakSummary.findUnique({ where: { startupId } }),
      windows: await db.streakWindow.findMany({ where: { startupId }, orderBy: { index: 'asc' } }),
      badges: await db.badge.findMany({ where: { startupId } }),
    };
  };
  const storedStates = async (founder: Founder) =>
    (await stored(founder.startupId)).windows.map((window) => window.status);
  /** A day at a time, with the worker running. */
  async function days(founder: Founder, count: number) {
    for (let i = 0; i < count; i += 1) {
      await post(founder);
      await h.later(DAY, founder);
      expect(await h.runJobs()).toEqual([]);
    }
  }

  it('starts with the first post and shows it to everyone, always with its cadence', async () => {
    const founder = await h.founder();
    expect(await profile(founder)).toMatchObject({
      streak: { current: 0, cadenceDays: 1 },
      panel: { openWindow: null, windows: [], monthsActive: 0 },
    });
    await post(founder);
    expect(await profile(founder)).toMatchObject({
      streak: { current: 1, longest: 1, cadenceDays: 1, atRisk: false },
      panel: {
        timeZone: 'Asia/Kolkata',
        monthsActive: 1,
        openWindow: {
          firstDay: '2026-12-23',
          status: 'kept',
          closesAt: '2026-12-23T18:30:00.000Z',
        },
      },
    });
  });

  it('counts a video by when it was published, not when processing ended', async () => {
    const founder = await h.founder();
    await days(founder, 1);
    // 24 December, one minute before midnight.
    await h.later(12 * HOUR + 29 * MINUTE, founder);
    const file = clip(32);
    const { body } = await h.call(founder, 'POST', '/posts', {
      clientKey: randomUUID(),
      format: 'video',
      caption: 'Just in time',
      tags: ['product'],
      media: [{ contentType: 'video/mp4', size: file.length }],
    });
    await h.upload(founder, body.post.id, body.mediaIds[0], file);
    await h.call(founder, 'POST', `/posts/${body.post.id}/publish`);
    // The worker only gets to it five minutes later, on 25 December.
    h.clock.forward(5 * MINUTE);
    expect(await states(founder)).toEqual(['kept', 'at_risk', 'open']);
    expect(await h.runJobs()).toEqual([]);
    expect(await states(founder)).toEqual(['kept', 'kept', 'open']);
    expect(await storedStates(founder)).toEqual(['kept', 'kept', 'open']);
    expect((await profile(founder)).streak.current).toBe(2);
  });

  it('saves a missed window with a shield, once, however often it is sent', async () => {
    const founder = await h.founder();
    await days(founder, 3);
    await h.later(12 * HOUR + 30 * MINUTE, founder); // 26 December closes with nothing in it.
    await h.runJobs();
    const before = streakControlsSchema.parse((await h.call(founder, 'GET', '/me/streak')).body);
    expect(before).toMatchObject({
      shieldAvailable: false, // Held for the window at risk.
      atRiskWindow: { firstDay: '2026-12-26', closedAt: '2026-12-26T18:30:00.000Z' },
      shieldDeadline: '2026-12-27T18:30:00.000Z',
    });
    expect((await profile(founder)).streak).toMatchObject({ current: 3, atRisk: true });

    await h.later(23 * HOUR, founder);
    const use = { closedAt: before.atRiskWindow!.closedAt };
    const replies = await Promise.all(
      [1, 2].map(() => h.call(founder, 'POST', '/me/streak/shield', use)),
    );
    expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
    expect(replies[0]!.body).toMatchObject({ atRiskWindow: null, shieldDeadline: null });
    expect(await h.test.db.shieldUse.count()).toBe(1);
    const after = await profile(founder);
    expect(after.streak).toMatchObject({ current: 3, atRisk: false });
    expect(after.panel).toMatchObject({ shieldsUsed: 1, monthsActive: 1 });
    expect(await storedStates(founder)).toEqual(['kept', 'kept', 'kept', 'shielded', 'open']);

    // A second miss in December has no shield.
    await h.later(2 * HOUR, founder);
    await h.runJobs();
    expect((await profile(founder)).streak).toMatchObject({ current: 0, longest: 3 });
  });

  it('refuses a shield after 25 hours, or when nothing is at risk', async () => {
    const founder = await h.founder();
    await days(founder, 1);
    const use = { closedAt: '2026-12-24T18:30:00.000Z' };
    expect((await h.call(founder, 'POST', '/me/streak/shield', use)).body.error).toBe(
      'nothing_at_risk',
    );
    await h.later(37 * HOUR + 30 * MINUTE, founder);
    const late = await h.call(founder, 'POST', '/me/streak/shield', use);
    expect([late.status, late.body.error]).toEqual([409, 'nothing_at_risk']);
    expect((await profile(founder)).streak.current).toBe(0);
    expect(await h.test.db.shieldUse.count()).toBe(0);
  });

  it('changes cadence from the next window, at most once in 30 days, for all to see', async () => {
    const founder = await h.founder();
    await days(founder, 1);
    const change = (cadenceDays: number, timeZone = 'Asia/Kolkata') =>
      h.call(founder, 'POST', '/me/streak/cadence', { cadenceDays, timeZone });
    const changed = await change(7);
    expect(changed.body).toMatchObject({
      chosen: { cadenceDays: 7, timeZone: 'Asia/Kolkata' },
      cadenceChangeAllowedAt: new Date(h.clock.now.getTime() + 30 * DAY).toISOString(),
    });
    expect((await profile(founder)).panel).toMatchObject({
      cadenceDays: 1,
      cadenceChanges: [{ day: '2026-12-25', cadenceDays: 7, what: 'cadence' }],
    });
    expect((await change(7)).body.error).toBe('no_change');
    await post(founder);
    await h.later(DAY, founder);
    await h.runJobs();
    expect((await profile(founder)).streak).toMatchObject({ current: 2, cadenceDays: 7 });

    // Moving to another time zone shares the limit.
    await h.later(28 * DAY, founder);
    const early = await change(7, 'Asia/Dubai');
    expect(early).toMatchObject({
      status: 409,
      body: { error: 'too_soon', retryAt: changed.body.cadenceChangeAllowedAt },
    });
    await h.later(DAY, founder);
    expect((await change(7, 'Asia/Dubai')).status).toBe(200);
    expect((await change(15)).status).toBe(400);
    expect((await change(1, 'Mars/Olympus')).status).toBe(400);
  });

  it('is right after the worker was stopped across a deadline and its jobs were lost', async () => {
    const founder = await h.founder();
    await days(founder, 3);
    await h.queue.close(); // Everything that was planned is gone.
    await h.later(12 * HOUR + 31 * MINUTE, founder);
    // The profile never waits for the worker.
    expect((await profile(founder)).streak).toMatchObject({ current: 3, atRisk: true });
    expect(await storedStates(founder)).toEqual(['kept', 'kept', 'kept', 'open']);
    await sweepStreaks(h.media);
    expect(await storedStates(founder)).toEqual(['kept', 'kept', 'kept', 'at_risk', 'open']);

    await h.queue.close();
    await h.later(5 * DAY, founder);
    await sweepStreaks(h.media);
    expect((await stored(founder.startupId)).summary).toMatchObject({ current: 0, longest: 3 });
    expect((await storedStates(founder)).slice(3)).toEqual([
      ...Array.from({ length: 6 }, () => 'missed'),
      'open',
    ]);
    // Nothing is left to do, and the next moment is planned again.
    expect(await sweepStreaks(h.media)).toEqual({ refreshed: 0 });
    expect(h.queue.pending().some((job) => job.name === 'streak.refresh')).toBe(true);
  });

  it('gives the same result when a closing job runs twice', async () => {
    const founder = await h.founder();
    await days(founder, 2);
    await h.later(13 * HOUR, founder);
    await refreshStreak(h.media, founder.startupId);
    const once = await stored(founder.startupId);
    await Promise.all([1, 2].map(() => refreshStreak(h.media, founder.startupId)));
    expect(await stored(founder.startupId)).toEqual(once);
  });

  it('keeps the streak when a post from a closed window is deleted, but not from the open one', async () => {
    const founder = await h.founder();
    const old = await post(founder);
    await h.later(DAY, founder);
    const fresh = await post(founder);
    expect((await profile(founder)).streak.current).toBe(2);
    expect((await h.call(founder, 'DELETE', `/posts/${old}`)).status).toBe(204);
    expect((await profile(founder)).streak.current).toBe(2);
    expect((await h.call(founder, 'DELETE', `/posts/${fresh}`)).status).toBe(204);
    expect((await profile(founder)).streak.current).toBe(1);
    expect(await storedStates(founder)).toEqual(['kept', 'open']);
  });

  it('takes points back when moderation removes a post, and returns them after an appeal', async () => {
    const founder = await h.founder();
    await days(founder, 1);
    const id = await post(founder);
    await h.later(DAY, founder);
    await days(founder, 2);
    const original = (await profile(founder)).panel;
    const moderate = async (removedAt: Date | null) => {
      await h.test.db.$transaction(async (tx) => {
        await tx.post.update({ where: { id }, data: { removedAt } });
        await markStreak(tx, founder.startupId);
      });
      await sweepStreaks(h.media);
    };
    await moderate(h.clock.now);
    expect(await storedStates(founder)).toEqual(['kept', 'missed', 'kept', 'kept', 'open']);
    expect((await profile(founder)).streak).toMatchObject({ current: 2, longest: 2 });
    await moderate(null);
    expect((await profile(founder)).panel).toEqual(original);
  });

  it('awards Ironclad after 365 days, and stores it as a badge', async () => {
    const founder = await h.founder('Asha', { cadenceDays: 7 });
    const start = h.clock.now.getTime();
    await h.test.db.post.createMany({
      data: Array.from({ length: 53 }, (_, week) => ({
        startupId: founder.startupId,
        clientKey: randomUUID(),
        format: 'video' as const,
        status: 'published' as const,
        basePoints: 1,
        publishedAt: new Date(start + week * 7 * DAY),
      })),
    });
    h.clock.now = new Date(start + 363 * DAY);
    await refreshStreak(h.media, founder.startupId);
    expect((await profile(founder)).badges).toEqual([]);
    h.clock.now = new Date(start + 364 * DAY + HOUR);
    await h.runJobs();
    await refreshStreak(h.media, founder.startupId);
    expect((await profile(founder)).badges).toEqual(['ironclad']);
    expect((await stored(founder.startupId)).badges).toMatchObject([{ kind: 'ironclad' }]);
    expect((await profile(founder)).streak.current).toBe(53);
  });

  it('records each reminder once: 24 and 3 hours before, only 3 for a daily cadence', async () => {
    const daily = await h.founder();
    const weekly = await h.founder('Ravi', { name: 'Weekly Works', cadenceDays: 7 });
    for (const founder of [daily, weekly]) await post(founder);
    // Kept windows need no reminder.
    h.clock.forward(12 * HOUR);
    await h.runJobs();
    expect(reminded).toEqual([]);

    // Hour by hour until the daily window of 24 December closes.
    for (let hour = 0; hour < 24; hour += 1) {
      h.clock.forward(HOUR);
      expect(await h.runJobs()).toEqual([]);
      await sweepStreaks(h.media);
    }
    expect(reminded.map(({ startupId, hoursBefore }) => [startupId, hoursBefore])).toEqual([
      [daily.startupId, 3],
    ]);

    reminded.length = 0;
    h.clock.now = new Date('2027-01-04T19:00:00Z'); // Its second window closes on 5 January.
    await h.runJobs();
    for (let hour = 0; hour < 24; hour += 1) {
      h.clock.forward(HOUR);
      await h.runJobs();
      await remind(h.media, weekly.startupId);
    }
    const mine = reminded.filter((event) => event.startupId === weekly.startupId);
    expect(mine.map((event) => event.hoursBefore)).toEqual([24, 3]);
  });

  it('sends one reminder, not two, when the worker was away', async () => {
    const founder = await h.founder('Ravi', { cadenceDays: 7 });
    await post(founder);
    await h.queue.close();
    h.clock.now = new Date('2027-01-05T17:00:00Z'); // 90 minutes before closing.
    await sweepStreaks(h.media); // First the windows, and with them the reminder.
    await sweepStreaks(h.media);
    expect(reminded.map((event) => event.hoursBefore)).toEqual([3]);
  });

  it('is only for the team: guests and investors see no controls and cannot use them', async () => {
    const investor = await h.investor();
    for (const [method, url] of [
      ['GET', '/me/streak'],
      ['POST', '/me/streak/shield'],
      ['POST', '/me/streak/cadence'],
    ] as const) {
      expect((await h.call(null, method, url, {})).status).toBe(401);
      expect((await h.call(investor, method, url, {})).status).toBe(403);
    }
  });

  it('finds and corrects a stored streak that is wrong', async () => {
    const founder = await h.founder();
    const other = await h.founder('Ravi', { name: 'Fine Works' });
    await days(founder, 3);
    await post(other);
    expect(await rebuildStreaks(h.media)).toEqual([]);
    const right = await stored(founder.startupId);
    const where = { startupId: founder.startupId };
    await h.test.db.streakSummary.update({ where, data: { current: 99 } });
    await h.test.db.streakWindow.deleteMany({ where: { ...where, index: { lt: 2 } } });
    expect(await rebuildStreaks(h.media)).toEqual([founder.slug]);
    expect(await stored(founder.startupId)).toEqual(right);
  });

  it(
    'a rebuild from nothing always equals what was kept up to date live',
    { timeout: 60_000 },
    async () => {
      // A small seeded generator, so that a failure can be repeated.
      let seed = 20261223;
      const random = (below: number) => {
        seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff;
        return Math.floor((seed / 0x80000000) * below);
      };
      const { db } = h.test;
      const seen = new Set<string>();
      for (let round = 0; round < 8; round += 1) {
        const cadenceDays = [1, 1, 2, 7][random(4)]!;
        const founder = await h.founder('Asha', { name: `Random ${round} Works`, cadenceDays });
        const { startupId } = founder;
        const posts: string[] = [];
        for (let step = 0; step < 35; step += 1) {
          await h.later(random(3) === 0 ? random(60) * HOUR : random(26) * HOUR, founder);
          // The worker is away now and then, or loses everything it had planned.
          if (random(5) > 0) expect(await h.runJobs()).toEqual([]);
          else if (random(2) === 0) await h.queue.close();
          const act = random(12);
          const pick = posts[random(posts.length)];
          if (act < 6) posts.push(await post(founder, act < 4 ? 1 : 0.5));
          else if (act === 6 && pick) await h.call(founder, 'DELETE', `/posts/${pick}`);
          else if (act < 9) {
            const { body } = await h.call(founder, 'GET', '/me/streak');
            if (body.atRiskWindow) {
              const { closedAt } = body.atRiskWindow;
              const used = await h.call(founder, 'POST', '/me/streak/shield', { closedAt });
              expect(used.status).toBe(200);
            }
          } else if (act === 9)
            await h.call(founder, 'POST', '/me/streak/cadence', {
              cadenceDays: 1 + random(8),
              timeZone: ['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland'][random(3)],
            });
          else if (pick) {
            const data = act === 10 ? { removedAt: h.clock.now } : { duplicateAt: h.clock.now };
            await db.$transaction(async (tx) => {
              await tx.post.update({ where: { id: pick }, data });
              await markStreak(tx, startupId);
            });
          }
        }
        expect(await h.runJobs()).toEqual([]);
        await sweepStreaks(h.media);
        const live = await stored(startupId);
        live.windows.forEach((window) => seen.add(window.status));
        await db.streakWindow.deleteMany({ where: { startupId } });
        await db.streakSummary.deleteMany({ where: { startupId } });
        await db.badge.deleteMany({ where: { startupId } });
        await refreshStreak(h.media, startupId);
        expect(await stored(startupId)).toEqual(live);
      }
      expect([...seen].sort()).toEqual(expect.arrayContaining(['kept', 'missed', 'shielded']));
    },
  );
});
