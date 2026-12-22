import {
  cooldownSchema,
  interestSchema,
  matchSchema,
  messageSchema,
  pageOf,
  postSchema,
  reelSchema,
  startupAnalyticsSchema,
  startupProfileSchema,
} from '@investinder/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError, createMockWorld, type ApiClient, type MockWorld } from '../index';
import { createSeed } from './seed';

const DAY = 86_400_000;
const uuid = (n: number) => `00000007-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** In the mock, the size of a sample clip stands for its length in milliseconds. */
async function publish(founder: ApiClient, format: 'video' | 'text_photo', seconds = 0) {
  const { post } = await founder.posts.create({
    clientKey: crypto.randomUUID(),
    format,
    caption: 'Hi',
    tags: ['team'],
    media: [
      format === 'video'
        ? { contentType: 'video/mp4', size: seconds * 1000 }
        : { contentType: 'image/jpeg', size: 1 },
    ],
  });
  return founder.posts.publish(post.id);
}

describe('mock world', () => {
  let time: number;
  let world: MockWorld;
  let investor: ApiClient;
  let founder: ApiClient;
  beforeEach(() => {
    time = Date.parse('2026-12-23T09:00:00Z');
    world = createMockWorld({ now: () => new Date(time) });
    investor = world.clientFor('investor');
    founder = world.clientFor('startup');
  });

  it('has 12 startups, 60 posts and 4 investors with varied streaks', () => {
    const { startups, posts, investors } = createSeed(new Date(time));
    expect([startups.length, posts.length, investors.length]).toEqual([12, 60, 4]);
    const panels = startups.map((startup) => startup.panel);
    expect(panels.some((panel) => panel.badges.includes('ironclad') && panel.current >= 365)).toBe(
      true,
    );
    expect(panels.some((panel) => panel.current === 0 && panel.longest === 62)).toBe(true);
    expect(panels.some((panel) => panel.shieldsUsed === 2)).toBe(true);
    expect(panels.some((panel) => panel.current === 1 && panel.windows.length === 1)).toBe(true);
    expect(panels.some((panel) => panel.atRisk && panel.current > 0)).toBe(true);
  });

  it('returns data that matches the contracts', async () => {
    const feed = await investor.feed.discover();
    pageOf(reelSchema).parse(feed);
    for (const { startup } of feed.items) {
      startupProfileSchema.parse(await investor.startups.get(startup.slug));
      pageOf(postSchema).parse(await investor.startups.posts(startup.slug));
    }
    (await investor.cooldowns.list()).forEach((item) => cooldownSchema.parse(item));
    (await founder.interests.list()).forEach((item) => interestSchema.parse(item));
    const matches = await investor.matches.list();
    matches.forEach((item) => matchSchema.parse(item));
    pageOf(messageSchema).parse(await investor.matches.messages(matches[0]!.id));
    startupAnalyticsSchema.parse(await founder.analytics.startup());
  });

  it('goes from interest to acceptance to chat across both sides', async () => {
    const reel = (await investor.feed.discover()).items[0]!;
    const sent = await investor.interests.express(reel.startup.id, reel.post.id);
    expect((await investor.interests.express(reel.startup.id, reel.post.id)).id).toBe(sent.id);
    expect((await investor.feed.discover()).items.map((item) => item.startup.id)).not.toContain(
      reel.startup.id,
    );

    const received = (await founder.interests.list()).find((item) => item.id === sent.id)!;
    expect(received.triggerPost?.id).toBe(reel.post.id);
    const { matchId } = await founder.interests.accept(sent.id);
    const message = { clientId: uuid(1), body: ' Hello ' };
    await investor.matches.send(matchId!, message);
    await investor.matches.send(matchId!, message);
    const seen = await founder.matches.messages(matchId!);
    expect(seen.items.map((item) => [item.body, item.mine])).toEqual([['Hello', false]]);
    expect((await founder.matches.get(matchId!)).unread).toBe(1);
    await founder.matches.markRead(matchId!);
    expect((await investor.matches.messages(matchId!)).items[0]!.readAt).not.toBeNull();
  });

  it('puts a passed startup on a cooldown and hides it from Discover, not Following', async () => {
    const target = (await investor.feed.discover()).items.find(
      (item) => item.relationship.following,
    )!;
    await investor.startups.pass(target.startup.id);
    expect((await investor.cooldowns.list()).map((item) => item.startup.id)).toContain(
      target.startup.id,
    );
    expect((await investor.feed.discover()).items.map((i) => i.startup.id)).not.toContain(
      target.startup.id,
    );
    expect((await investor.feed.following()).items.map((i) => i.startup.id)).toContain(
      target.startup.id,
    );
    time += 15 * DAY;
    expect((await investor.feed.discover()).items.map((i) => i.startup.id)).not.toContain(
      target.startup.id,
    );
  });

  it('brings a startup back with what changed, once it has posted again', async () => {
    const own = (await investor.feed.discover()).items[0]!;
    await investor.startups.pass(own.startup.id);
    time += 14 * DAY;
    await publish(founder, 'video', 40);
    const back = (await investor.feed.discover()).items.find(
      (item) => item.startup.id === own.startup.id,
    );
    expect(back?.sinceLastSeen?.newPosts).toBe(1);
  });

  it('closes the chat for both after an unmatch, and blocks a new try', async () => {
    const [match] = await investor.matches.list();
    await investor.matches.unmatch(match!.id);
    await expect(
      investor.matches.send(match!.id, { clientId: uuid(2), body: 'x' }),
    ).rejects.toMatchObject({ reason: 'match_closed' });
  });

  it('keeps each side to its own actions and data', async () => {
    const [request] = await founder.interests.list();
    await expect(investor.interests.accept(request!.id)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(founder.feed.discover()).rejects.toBeInstanceOf(ApiError);
    const [chat] = await investor.matches.list();
    await expect(founder.matches.messages(chat!.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('lets only the other side pick a meeting time', async () => {
    const [match] = await investor.matches.list();
    const slot = new Date(time + DAY).toISOString();
    const meeting = await investor.matches.proposeMeeting(match!.id, { slots: [slot] });
    await expect(investor.meetings.choose(meeting.id, slot)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      investor.matches.proposeMeeting(match!.id, { slots: [new Date(time - 1).toISOString()] }),
    ).rejects.toMatchObject({ code: 'invalid' });
  });

  it('gives points by format and length', async () => {
    expect((await publish(founder, 'video', 30)).points).toBe(1);
    expect((await publish(founder, 'video', 20)).points).toBe(0);
    expect((await publish(founder, 'text_photo')).points).toBe(0.5);
  });

  it('can simulate being offline', async () => {
    world.setOffline(true);
    await expect(investor.account.get()).rejects.toMatchObject({ code: 'offline' });
  });
});
