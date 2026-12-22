import { randomUUID } from 'node:crypto';
import {
  cooldownSchema,
  interestSchema,
  matchSchema,
  pageOf,
  reelSchema,
  startupProfileSchema,
  type Interest,
  type Reel,
} from '@investinder/contracts';
import { markStreak, refreshStreak, sweepConnections } from '@investinder/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness, type Person } from '../testing/harness';

type Founder = Person & { startupId: string; slug: string };
type Investor = Person & { investorId: string };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Discover, follow, pass and interest', () => {
  let h: Harness;
  beforeAll(async () => void (h = await createHarness()));
  afterEach(() => h.reset());
  afterAll(() => h.close());

  /** What the worker leaves behind for a finished video, without the processing. */
  async function post(founder: Founder, ago = 0, seconds = 40): Promise<string> {
    const at = new Date(h.clock.now.getTime() - ago);
    const { id } = await h.test.db.post.create({
      data: {
        startupId: founder.startupId,
        clientKey: randomUUID(),
        format: 'video',
        caption: 'An update',
        tags: ['product'],
        status: 'published',
        basePoints: 1,
        publishedAt: at,
        readyAt: at,
        media: {
          create: {
            position: 0,
            contentType: 'video/mp4',
            sizeBytes: 1,
            status: 'ready',
            durationMs: seconds * 1000,
            playbackKey: 'media/x/0/index.m3u8',
            thumbnailKey: 'media/x/0/thumb.jpg',
          },
        },
      },
    });
    await h.test.db.$transaction((tx) => markStreak(tx, founder.startupId));
    await refreshStreak(h.media, founder.startupId);
    return id;
  }
  async function verified(name?: string): Promise<Investor> {
    const investor = await h.investor(name);
    await h.test.db.investorProfile.update({
      where: { id: investor.investorId },
      data: { verification: 'verified' },
    });
    return investor;
  }
  async function discover(
    as: Person,
    cursor = '',
  ): Promise<{ items: Reel[]; next: string | null }> {
    const { status, body } = await h.call(as, 'GET', `/feed/discover?cursor=${cursor}`);
    expect([status, body.error]).toEqual([200, undefined]);
    const page = pageOf(reelSchema).parse(body);
    return { items: page.items, next: page.nextCursor };
  }
  const shown = async (as: Person) => (await discover(as)).items.map((reel) => reel.startup.name);
  const pass = (as: Person, founder: Founder) =>
    h.call(as, 'POST', `/startups/${founder.startupId}/pass`);
  const express = (as: Person, founder: Founder, postId: string) =>
    h.call(as, 'POST', `/startups/${founder.startupId}/interest`, { postId });
  const answer = (as: Person, interest: Interest, action: string) =>
    h.call(as, 'POST', `/interests/${interest.id}/${action}`);

  it('hides a startup for 14, 21, 30 and 60 days, and brings it back with what changed', async () => {
    const investor = await h.investor();
    const founder = await h.founder();
    await post(founder);
    for (const [index, days] of [14, 21, 30, 60, 60].entries()) {
      expect(await shown(investor)).toEqual(['Tiffinloop']);
      const { body } = await pass(investor, founder);
      const until = new Date(h.clock.now.getTime() + days * DAY).toISOString();
      expect(cooldownSchema.parse(body)).toMatchObject({
        passCount: index + 1,
        hiddenUntil: until,
      });
      // Passing again during the cooldown, or sending it twice, changes nothing.
      expect((await pass(investor, founder)).body).toMatchObject({ hiddenUntil: until });
      // A sign-in lasts 60 days without use, so they open the app once halfway.
      await h.later((days * DAY) / 2, investor);
      await h.later((days * DAY) / 2 - 1, investor);
      await post(founder);
      await post(founder);
      expect(await shown(investor)).toEqual([]);
      h.clock.forward(1);
      const [reel] = (await discover(investor)).items;
      expect(reel!.sinceLastSeen).toMatchObject({ newPosts: 2, streakThen: 1, streakNow: 1 });
    }
  }, 30_000);

  it('returns with the newest reel first', async () => {
    const investor = await h.investor();
    const founder = await h.founder();
    await post(founder);
    await pass(investor, founder);
    await h.later(15 * DAY, investor);
    await post(founder, 2 * DAY);
    const newest = await post(founder, HOUR);
    expect((await discover(investor)).items.map((reel) => reel.post.id)).toEqual([newest]);
  });

  it('keeps a startup hidden after its cooldown until it posts something new', async () => {
    const investor = await h.investor();
    const founder = await h.founder();
    await post(founder);
    await pass(investor, founder);
    await h.later(40 * DAY, investor);
    expect(await shown(investor)).toEqual([]);
    await post(founder);
    expect(await shown(investor)).toEqual(['Tiffinloop']);
  });

  it('still shows a passed startup in Following, newest first', async () => {
    const investor = await h.investor();
    const founder = await h.founder();
    const other = await h.founder('Ravi', { name: 'Not Followed' });
    await post(other);
    const old = await post(founder, 3 * HOUR);
    const fresh = await post(founder);
    const url = `/startups/${founder.startupId}/follow`;
    expect((await h.call(investor, 'PUT', url)).status).toBe(204);
    expect((await h.call(investor, 'PUT', url)).status).toBe(204);
    await pass(investor, founder);
    expect(await shown(investor)).toEqual(['Not Followed']);
    const { body } = await h.call(investor, 'GET', '/feed/following');
    const { items } = pageOf(reelSchema).parse(body);
    expect(items.map((reel) => reel.post.id)).toEqual([fresh, old]);
    expect(items[0]!.relationship).toMatchObject({ following: true });

    const profile = async (as: Person | null) =>
      startupProfileSchema.parse((await h.call(as, 'GET', `/startups/${founder.slug}`)).body);
    expect(await profile(investor)).toMatchObject({
      followers: 1,
      relationship: { following: true, hiddenUntil: expect.any(String) },
    });
    expect((await profile(null)).relationship).toMatchObject({ following: false });
    await h.call(investor, 'DELETE', url);
    expect(await profile(investor)).toMatchObject({ followers: 0 });
  });

  it('makes one interest from two swipes at the same moment', async () => {
    const investor = await verified();
    const founder = await h.founder();
    const reel = await post(founder);
    const replies = await Promise.all([1, 2, 3].map(() => express(investor, founder, reel)));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(replies.map((reply) => reply.body.id)).size).toBe(1);
    expect(await h.test.db.interest.count()).toBe(1);
  });

  it('refuses an investor who is not verified, on the server', async () => {
    const investor = await h.investor();
    const founder = await h.founder();
    const reel = await post(founder);
    for (const verification of ['unverified', 'pending', 'rejected'] as const) {
      await h.test.db.investorProfile.update({
        where: { id: investor.investorId },
        data: { verification },
      });
      const refused = await express(investor, founder, reel);
      expect([refused.status, refused.body.error]).toEqual([403, 'not_verified']);
    }
    expect(await h.test.db.interest.count()).toBe(0);
  });

  it('shows the startup who is interested and why, and accepting makes a match', async () => {
    const investor = await verified('Meera');
    const founder = await h.founder();
    const reel = await post(founder);
    await pass(investor, founder);
    await express(investor, founder, reel);
    expect(await shown(investor)).toEqual([]);

    const received = interestSchema
      .array()
      .parse((await h.call(founder, 'GET', '/interests')).body);
    expect(received).toMatchObject([
      { status: 'pending', investor: { name: 'Meera' }, triggerPost: { id: reel } },
    ]);
    const twice = await Promise.all([1, 2].map(() => answer(founder, received[0]!, 'accept')));
    expect(twice.map((reply) => reply.status)).toEqual([200, 200]);
    expect(twice[0]!.body.matchId).toBe(twice[1]!.body.matchId);
    for (const person of [investor, founder]) {
      const { body } = await h.call(person, 'GET', '/matches');
      expect(matchSchema.array().parse(body)).toMatchObject([
        { id: twice[0]!.body.matchId, status: 'active', startup: { name: 'Tiffinloop' } },
      ]);
    }
    expect((await answer(founder, received[0]!, 'decline')).status).toBe(409);
    expect((await express(investor, founder, reel)).body.error).toBe('already_matched');
    expect(await shown(investor)).toEqual([]);
  });

  it('after a decline or an unmatch: hidden and closed for 60 days, then open again', async () => {
    for (const end of ['decline', 'unmatch'] as const) {
      const investor = await verified();
      const founder = await h.founder();
      const reel = await post(founder);
      const { body: interest } = await express(investor, founder, reel);
      if (end === 'decline') await answer(founder, interest, 'decline');
      else {
        const { body } = await answer(founder, interest, 'accept');
        await h.test.db.match.update({
          where: { id: body.matchId },
          data: { closedAt: h.clock.now },
        });
      }
      const until = new Date(h.clock.now.getTime() + 60 * DAY).toISOString();
      const [mine] = (await h.call(investor, 'GET', '/interests')).body;
      expect(mine).toMatchObject({ retryAt: until, matchId: null });
      expect(await express(investor, founder, reel)).toMatchObject({
        status: 409,
        body: { error: 'too_soon', retryAt: until },
      });
      await h.later(60 * DAY - 1, investor);
      expect(await shown(investor)).toEqual([]);
      h.clock.forward(1);
      expect(await shown(investor)).toEqual(['Tiffinloop']);
      expect((await express(investor, founder, reel)).status).toBe(201);
      await h.reset();
    }
  }, 30_000);

  it('lets the investor try again at once after withdrawing, and after 30 days without an answer', async () => {
    const investor = await verified();
    const founder = await h.founder();
    const reel = await post(founder);
    const { body: first } = await express(investor, founder, reel);
    expect((await answer(investor, first, 'withdraw')).body.status).toBe('withdrawn');
    expect((await answer(founder, first, 'accept')).body.error).toBe('withdrawn');
    const { body: second } = await express(investor, founder, reel);
    expect(second.id).not.toBe(first.id);

    await h.later(30 * DAY, investor, founder);
    expect((await answer(founder, second, 'accept')).body.error).toBe('expired');
    expect((await h.call(investor, 'GET', '/interests')).body[0].status).toBe('expired');
    // The stored status is still behind: the rule must not depend on the clean-up.
    expect((await express(investor, founder, reel)).status).toBe(201);
    await h.later(31 * DAY, investor);
    await sweepConnections(h.media);
    expect(await h.test.db.interest.groupBy({ by: ['status'], _count: true })).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: 'expired', _count: 2 })]),
    );
  });

  it('starts counting passes again after interest', async () => {
    const investor = await verified();
    const founder = await h.founder();
    const reel = await post(founder);
    await pass(investor, founder);
    await h.later(15 * DAY, investor);
    expect((await pass(investor, founder)).body.passCount).toBe(2);
    const { body } = await express(investor, founder, reel);
    await answer(investor, body, 'withdraw');
    expect((await pass(investor, founder)).body.passCount).toBe(1);
    expect((await h.call(investor, 'GET', '/cooldowns')).body).toHaveLength(1);
  });

  it('never tells a startup who passed, or that anyone did', async () => {
    const investor = await verified('Quiet Person');
    const founder = await h.founder();
    await post(founder);
    await pass(investor, founder);
    const seen = [
      '/me',
      `/startups/${founder.slug}`,
      `/startups/${founder.slug}/posts`,
      '/interests',
      '/matches',
      '/me/streak',
    ];
    for (const url of seen) {
      const { status, body } = await h.call(founder, 'GET', url);
      expect(status).toBe(200);
      const text = JSON.stringify(body);
      for (const secret of [investor.id, investor.investorId, 'Quiet Person', 'pass'])
        expect(text).not.toContain(secret);
    }
    for (const url of ['/cooldowns', '/feed/discover', '/feed/following'])
      expect((await h.call(founder, 'GET', url)).status).toBe(403);
    expect((await h.call(founder, 'POST', `/startups/${founder.startupId}/pass`)).status).toBe(403);
  });

  it('answers only your own interest', async () => {
    const investor = await verified();
    const stranger = await verified('Someone Else');
    const founder = await h.founder();
    const other = await h.founder('Ravi', { name: 'Other Works' });
    const { body } = await express(investor, founder, await post(founder));
    for (const [as, action, status] of [
      [other, 'accept', 404],
      [other, 'decline', 404],
      [stranger, 'withdraw', 404],
      [investor, 'accept', 403],
      [founder, 'withdraw', 403],
    ] as const)
      expect((await answer(as, body, action)).status).toBe(status);
    expect((await h.call(stranger, 'GET', '/interests')).body).toEqual([]);
    expect((await h.call(other, 'GET', '/interests')).body).toEqual([]);
    // A reel of another startup cannot be the reason.
    const { status } = await express(stranger, founder, await post(other));
    expect(status).toBe(404);
  });

  it('leaves out hidden and suspended startups, and posts that are gone', async () => {
    const investor = await h.investor();
    const founder = await h.founder();
    const id = await post(founder);
    for (const status of ['hidden', 'suspended'] as const) {
      await h.test.db.startup.update({ where: { id: founder.startupId }, data: { status } });
      expect(await shown(investor)).toEqual([]);
      expect((await pass(investor, founder)).status).toBe(404);
    }
    await h.test.db.startup.update({
      where: { id: founder.startupId },
      data: { status: 'active' },
    });
    expect(await shown(investor)).toEqual(['Tiffinloop']);
    await h.call(founder, 'DELETE', `/posts/${id}`);
    expect(await shown(investor)).toEqual([]);
  });

  it('pages without repeats, keeps the gap, and takes swipes into account', async () => {
    const investor = await h.investor();
    const founders: Founder[] = [];
    for (let i = 0; i < 14; i += 1) {
      const founder = await h.founder('Asha', { name: `Startup ${i}` });
      founders.push(founder);
      for (let n = 0; n < 3; n += 1) await post(founder, (i + n * 14) * HOUR);
    }
    const reels: Reel[] = [];
    let cursor: string | null = '';
    for (let page = 0; cursor !== null; page += 1) {
      const result: { items: Reel[]; next: string | null } = await discover(investor, cursor);
      if (cursor) {
        // The same page asked for again, as after a lost connection, is the same page.
        const again = await discover(investor, cursor);
        const idsOf = (list: Reel[]) => list.map((reel) => reel.post.id);
        expect(idsOf(again.items)).toEqual(idsOf(result.items));
        expect(again.next).toBe(result.next);
      }
      reels.push(...result.items);
      cursor = result.next;
      if (page === 0) {
        const gone = founders.find((founder) => founder.startupId === result.items[0]!.startup.id)!;
        await pass(investor, gone);
      }
    }
    const ids = reels.map((reel) => reel.post.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(reels.length).toBeGreaterThan(14);
    reels.forEach((reel, index) =>
      expect(reels.slice(index + 1, index + 11).map((next) => next.startup.id)).not.toContain(
        reel.startup.id,
      ),
    );
    const first = reels[0]!.startup.id;
    expect(reels.slice(10).some((reel) => reel.startup.id === first)).toBe(false);
    expect((await h.call(investor, 'GET', '/feed/discover?cursor=nonsense')).status).toBe(400);
  }, 30_000);

  it('counts each person once, decides itself what is completed, and shows new reels first', async () => {
    const investor = await h.investor();
    const other = await h.investor('Ravi');
    const founder = await h.founder();
    const id = await post(founder, 0, 40);
    const watch = (as: Person, watchedMs: number, eventId: string = randomUUID()) =>
      h.call(as, 'POST', '/events/views', {
        events: [{ id: eventId, postId: id, source: 'discover', watchedMs }],
      });
    const counts = async () => {
      const row = await h.test.db.post.findUniqueOrThrow({ where: { id } });
      return [row.views, row.completions];
    };
    const event = randomUUID();
    await Promise.all([watch(investor, 5_000, event), watch(investor, 5_000, event)]);
    expect(await counts()).toEqual([1, 0]);
    expect(await h.test.db.viewEvent.count()).toBe(1);
    await watch(investor, 36_000);
    await watch(investor, 40_000);
    expect(await counts()).toEqual([1, 1]);
    await watch(other, 39_000);
    expect(await counts()).toEqual([2, 2]);

    const late = await h.founder('Ravi', { name: 'Long Ago' });
    await post(late, 20 * DAY);
    expect(await shown(investor)).toEqual(['Long Ago', 'Tiffinloop']);
    const visit = { events: [{ id: randomUUID(), startupId: founder.startupId }] };
    expect((await h.call(investor, 'POST', '/events/views', visit)).status).toBe(204);
    expect((await h.call(founder, 'POST', '/events/views', visit)).status).toBe(403);
    const wrong = {
      events: [{ id: randomUUID(), postId: randomUUID(), source: 'x', watchedMs: 1 }],
    };
    expect((await h.call(investor, 'POST', '/events/views', wrong)).status).toBe(400);
  });

  it('is closed in production until someone opens it', async () => {
    h.config.investorFeedOpen = false;
    try {
      const investor = await h.investor();
      for (const url of ['/feed/discover', '/feed/following'])
        expect((await h.call(investor, 'GET', url)).body.error).toBe('feed_closed');
    } finally {
      h.config.investorFeedOpen = true;
    }
  });
});
