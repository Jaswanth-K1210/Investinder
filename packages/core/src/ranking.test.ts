import { describe, expect, it } from 'vitest';
import {
  completion,
  consistency,
  DAY_MS,
  DEFAULT_RANKING,
  exploration,
  isCompleted,
  nextReels,
  rankFeed,
  score,
  thesisMatch,
  type Candidate,
} from './index';

const now = new Date('2026-12-23T12:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
const make = (startup: number, change: Partial<Candidate> = {}): Candidate => ({
  postId: `p${startup}`,
  startupId: `s${startup}`,
  publishedAt: ago(1),
  streakDays: 10,
  sector: 'saas',
  stage: 'launched',
  views: 0,
  completions: 0,
  firstPostAt: ago(100),
  ...change,
});
const context = { thesis: { sectors: [], stages: [] }, now, seed: 'x', limit: 50 };

describe('score', () => {
  it('uses the weights in plan.md, which add up to 1', () => {
    expect(DEFAULT_RANKING.weights).toEqual({
      freshness: 0.35,
      consistency: 0.25,
      thesis: 0.2,
      completion: 0.1,
      exploration: 0.1,
    });
    expect(Object.values(DEFAULT_RANKING.weights).reduce((a, b) => a + b)).toBeCloseTo(1);
  });
  it('gives equal consistency to equal calendar days, and caps at 365', () => {
    expect(consistency(0)).toBe(0);
    expect(consistency(365)).toBe(1);
    expect(consistency(2000)).toBe(1);
    expect(consistency(30)).toBeGreaterThan(0.5);
  });
  it('prefers fresher, steadier, better matching posts', () => {
    const base = score(make(1), context);
    expect(score(make(1, { publishedAt: ago(5) }), context)).toBeLessThan(base);
    expect(score(make(1, { streakDays: 200 }), context)).toBeGreaterThan(base);
    expect(
      thesisMatch({ sector: 'saas', stage: 'idea' }, { sectors: ['saas'], stages: ['launched'] }),
    ).toBeCloseTo(0.7);
  });
  it('does not bury a post after one skipped view', () => {
    expect(completion(0, 0)).toBe(0.5);
    expect(completion(1, 0)).toBeGreaterThan(0.45);
  });
  it('explores steadily within a session and differently between them', () => {
    expect(exploration('a', 'p')).toBe(exploration('a', 'p'));
    expect(exploration('a', 'p')).not.toBe(exploration('b', 'p'));
    const values = Array.from({ length: 1000 }, (_, i) => exploration('seed', `post-${i}`));
    const mean = values.reduce((a, b) => a + b) / values.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});

describe('feed order', () => {
  it('keeps every fifth slot for a new startup', () => {
    const old = Array.from({ length: 30 }, (_, i) => make(i, { streakDays: 300 }));
    const fresh = Array.from({ length: 6 }, (_, i) =>
      make(100 + i, { streakDays: 1, publishedAt: ago(6), firstPostAt: ago(29) }),
    );
    const feed = rankFeed([...old, ...fresh], { ...context, limit: 25 });
    const slots = feed.flatMap((item, index) =>
      Number(item.startupId.slice(1)) >= 100 ? [index] : [],
    );
    expect(slots.slice(0, 5)).toEqual([4, 9, 14, 19, 24]);
  });
  it('fills the slot with someone else when there is no new startup', () => {
    expect(
      rankFeed(
        Array.from({ length: 10 }, (_, i) => make(i)),
        context,
      ),
    ).toHaveLength(10);
  });
  it('never shows a startup twice within 10 reels, even with few startups', () => {
    const many = Array.from({ length: 14 }, (_, s) =>
      Array.from({ length: 5 }, (_, p) => make(s, { postId: `p${s}-${p}`, publishedAt: ago(p) })),
    ).flat();
    const feed = rankFeed(many, context);
    expect(feed.length).toBeGreaterThan(20);
    feed.forEach((item, index) => {
      expect(feed.slice(index + 1, index + 11).map((next) => next.startupId)).not.toContain(
        item.startupId,
      );
    });
    const few = [0, 1, 2].flatMap((s) => [make(s), make(s, { postId: `again-${s}` })]);
    expect(rankFeed(few, context)).toHaveLength(3);
  });
  it('is the same every time for the same input', () => {
    const items = Array.from({ length: 40 }, (_, i) => make(i));
    expect(rankFeed(items, context)).toEqual(rankFeed([...items].reverse(), context));
  });
  it('shows new reels before ones this person has watched, however good those are', () => {
    const watched = make(1, { seen: true, streakDays: 365, publishedAt: now });
    const feed = rankFeed([watched, make(2, { streakDays: 0, publishedAt: ago(20) })], context);
    expect(feed.map((item) => item.startupId)).toEqual(['s2', 's1']);
  });
});

describe('later pages', () => {
  const ranked = Array.from({ length: 30 }, (_, i) => make(i % 12, { postId: `p${i}` }));
  const start = { index: 0, recent: [] };
  it('keeps the gap when startups in between were swiped away', () => {
    const gone = new Set(['s3', 's4', 's5']);
    const shown: string[] = [];
    let from: { index: number; recent: string[] } = { index: 0, recent: [] };
    for (let page = 0; page < 6; page += 1) {
      const next = nextReels(ranked, from, {
        take: 5,
        gap: 10,
        allowed: (item) => !gone.has(item.startupId),
      });
      shown.push(...next.items.map((item) => item.startupId));
      from = next;
    }
    expect(shown.length).toBeGreaterThan(8);
    shown.forEach((id, i) => expect(shown.slice(i + 1, i + 11)).not.toContain(id));
    expect(shown.some((id) => gone.has(id))).toBe(false);
  });
  it('gives the same page again when the same page is asked for again', () => {
    const options = { take: 5, gap: 10, allowed: () => true };
    expect(nextReels(ranked, start, options)).toEqual(nextReels(ranked, start, options));
  });
});

it('completed means 3 seconds for a photo or card, and nearly all of a video', () => {
  expect([2_999, 3_000].map((ms) => isCompleted(ms, null))).toEqual([false, true]);
  expect([26_900, 27_000].map((ms) => isCompleted(ms, 30))).toEqual([false, true]);
});
