import * as fc from 'fast-check';
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import {
  computeStreak,
  type CadenceChange,
  type StreakPost,
  type StreakSource,
  type WindowState,
} from './index';

const HOUR = 3_600_000;
const ZONES = ['Asia/Kolkata', 'America/New_York', 'Europe/London', 'Pacific/Auckland', 'UTC'];

interface LiveWindow {
  opensAt: number;
  closesAt: number;
  month: string;
  posts: { points: number }[];
  state: WindowState;
  deadline: number;
}

/**
 * A second streak counter, written the other way round. The engine works everything out from all
 * records. This one only reacts to what happens, moment by moment, and never looks back.
 */
class LiveCounter {
  windows: LiveWindow[] = [];
  private committed = 0;
  private next: { days: number; timeZone: string };
  constructor(initial: { days: number; timeZone: string }) {
    this.next = initial;
  }
  private open(at: number): void {
    const { days, timeZone } = this.next;
    const start = DateTime.fromMillis(at, { zone: timeZone });
    const midnight = start.startOf('day');
    const extra = midnight.toMillis() === at ? 0 : 1;
    const end = midnight.plus({ days: days + extra });
    const month = end.minus({ days: 1 }).toFormat('yyyy-MM');
    this.windows.push({
      opensAt: at,
      closesAt: end.toMillis(),
      month,
      posts: [],
      state: 'open',
      deadline: 0,
    });
  }
  get last(): LiveWindow {
    return this.windows.at(-1)!;
  }
  private get waiting(): LiveWindow[] {
    return this.windows.filter((window) => window.state === 'at_risk');
  }
  /** Kept windows, counted backwards until a miss. */
  private countBefore(end: number): number {
    let count = 0;
    for (let i = end - 1; i >= 0; i -= 1) {
      const { state } = this.windows[i]!;
      if (state === 'missed') break;
      if (state === 'kept') count += 1;
    }
    return count;
  }
  get current(): number {
    const risk = this.windows.findIndex((window) => window.state === 'at_risk');
    return this.countBefore(risk === -1 ? this.windows.length : risk);
  }
  get longest(): number {
    return Math.max(this.committed, this.current);
  }
  private lose(): void {
    for (const window of this.waiting) window.state = 'missed';
  }
  /** Lets time pass, handling every deadline and closing on the way. */
  advance(to: number): void {
    while (this.windows.length > 0) {
      const deadline = Math.min(...this.waiting.map((window) => window.deadline));
      const { closesAt } = this.last;
      if (Math.min(deadline, closesAt) > to) return;
      if (deadline <= closesAt) {
        this.lose();
        continue;
      }
      this.close();
      this.open(closesAt);
    }
  }
  private close(): void {
    const window = this.last;
    if (window.state === 'open') {
      const used = this.windows.some(
        ({ state, month }) =>
          (state === 'shielded' || state === 'at_risk') && month === window.month,
      );
      window.state = 'missed';
      if (used || this.countBefore(this.windows.length - 1) === 0) this.lose();
      else {
        window.state = 'at_risk';
        window.deadline = window.closesAt + 24 * HOUR;
      }
    }
    this.committed = Math.max(this.committed, this.current);
  }
  private count(): void {
    const total = this.last.posts.reduce((sum, post) => sum + post.points, 0);
    this.last.state = total >= 1 ? 'kept' : 'open';
  }
  post(at: number, post: { points: number }): void {
    if (this.windows.length === 0) {
      this.open(DateTime.fromMillis(at, { zone: this.next.timeZone }).startOf('day').toMillis());
    }
    this.last.posts.push(post);
    this.count();
  }
  remove(post: { points: number }): void {
    if (!this.last.posts.includes(post)) return;
    this.last.posts = this.last.posts.filter((other) => other !== post);
    this.count();
  }
  shield(): LiveWindow | null {
    const [window] = this.waiting;
    if (window) window.state = 'shielded';
    return window ?? null;
  }
  change(next: { days: number; timeZone: string }): void {
    this.next = next;
  }
}

const gap = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: 1, max: 30 * 60 }).map((minutes) => ({ minutes })) },
  {
    weight: 1,
    arbitrary: fc.integer({ min: 1, max: 20 }).map((days) => ({ minutes: days * 1440 })),
  },
  // Straight to an edge, one millisecond before it, or one after.
  { weight: 3, arbitrary: fc.constantFrom(-1, 0, 1).map((edge) => ({ edge })) },
);
const cadence = fc.record({
  days: fc.oneof(fc.constant(1), fc.integer({ min: 1, max: 14 })),
  timeZone: fc.constantFrom(...ZONES),
});
const action = fc.oneof(
  { weight: 8, arbitrary: fc.constant({ do: 'post', points: 1 } as const) },
  { weight: 4, arbitrary: fc.constant({ do: 'post', points: 0.5 } as const) },
  { weight: 2, arbitrary: fc.nat(5).map((back) => ({ do: 'delete', back }) as const) },
  { weight: 4, arbitrary: fc.constant({ do: 'shield' } as const) },
  { weight: 1, arbitrary: cadence.map((next) => ({ do: 'change', next }) as const) },
  { weight: 2, arbitrary: fc.constant({ do: 'nothing' } as const) },
);
/** Posts some hours into the next window, so that long streaks happen too. */
const steady = fc.integer({ min: 1, max: 20 * 60 }).map((after) => ({
  gap: { after },
  action: { do: 'post', points: 1 } as const,
}));
/** Reaches for the shield within the day after a window closed. */
const rescue = fc.integer({ min: 0, max: 26 * 60 }).map((after) => ({
  gap: { after },
  action: { do: 'shield' } as const,
}));
const steps = (anything: number, post: number, shield: number) =>
  fc.array(
    fc.oneof(
      { weight: anything, arbitrary: fc.record({ gap, action }) },
      { weight: post, arbitrary: steady },
      { weight: shield, arbitrary: rescue },
    ),
    { minLength: 5, maxLength: 70 },
  );
const story = fc.record({
  initial: cadence,
  start: fc.integer({ min: Date.parse('2024-01-01'), max: Date.parse('2027-12-31') }),
  // Chaotic founders, and calm ones who almost always post.
  steps: fc.oneof(steps(4, 6, 4), steps(1, 40, 4)),
});

describe('random histories', () => {
  it('the result from all records always equals counting live, at every step', async () => {
    let shields = 0;
    let longest = 0;
    await fc.assert(
      fc.property(story, ({ initial, start, steps }) => {
        const live = new LiveCounter(initial);
        const posts: StreakPost[] = [];
        const changes: CadenceChange[] = [];
        const shieldedCloses: Date[] = [];
        const source: StreakSource = { initial, posts, changes, shieldedCloses };
        let now = start;
        for (const step of steps) {
          if ('minutes' in step.gap) now += step.gap.minutes * 60_000;
          else {
            const edge = computeStreak(source, new Date(now)).nextChangeAt;
            const extra = 'edge' in step.gap ? step.gap.edge : step.gap.after * 60_000;
            now = Math.max(now + 1, (edge?.getTime() ?? now + HOUR) + extra);
          }
          live.advance(now);
          const at = new Date(now);
          const act = step.action;
          if (act.do === 'post') {
            const post = { publishedAt: at, points: act.points, deletedAt: null };
            posts.push(post);
            live.post(now, post);
          } else if (act.do === 'delete') {
            const post = posts.at(-1 - act.back);
            if (post && !post.deletedAt) {
              post.deletedAt = at;
              live.remove(post as never);
            }
          } else if (act.do === 'shield') {
            const { atRisk } = computeStreak(source, at);
            const saved = live.shield();
            expect(atRisk?.closesAt.getTime() ?? null).toBe(saved?.closesAt ?? null);
            if (atRisk) {
              shieldedCloses.push(atRisk.closesAt);
              shields += 1;
            }
          } else if (act.do === 'change') {
            changes.push({ ...act.next, requestedAt: at });
            live.change(act.next);
          }
          const result = computeStreak(source, at);
          expect({
            current: result.current,
            longest: result.longest,
            windows: result.windows.map(({ opensAt, closesAt, state, shieldDeadline }) => [
              opensAt.getTime(),
              closesAt.getTime(),
              state,
              shieldDeadline?.getTime() ?? 0,
            ]),
          }).toEqual({
            current: live.current,
            longest: live.longest,
            windows: live.windows.map(({ opensAt, closesAt, state, deadline }) => [
              opensAt,
              closesAt,
              state,
              state === 'at_risk' ? deadline : 0,
            ]),
          });
          longest = Math.max(longest, result.longest);
        }
      }),
      { numRuns: 300, seed: 20261223 },
    );
    // The stories really do reach the interesting parts.
    expect(shields).toBeGreaterThan(100);
    expect(longest).toBeGreaterThan(15);
  });

  it('says exactly when its answer can change next', async () => {
    await fc.assert(
      fc.property(
        story,
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        ({ initial, start, steps }, part) => {
          let now = start;
          const posts: StreakPost[] = [];
          const removed: StreakPost[] = [];
          for (const { gap: pause, action: act } of steps) {
            now += 'minutes' in pause ? pause.minutes * 60_000 : 6 * HOUR;
            if (act.do === 'post') posts.push({ publishedAt: new Date(now), points: act.points });
            if (act.do === 'delete') {
              // Moderation and duplicate flags can come long after a window has closed.
              const post = posts.at(-1 - act.back);
              if (post)
                removed.push(
                  Object.assign(
                    post,
                    act.back % 2 ? { removedAt: new Date(now) } : { duplicateAt: new Date(now) },
                  ),
                );
            }
          }
          const source: StreakSource = { initial, posts, changes: [], shieldedCloses: [] };
          const essence = (at: number) => {
            const { current, longest, windows, ironcladAt, shieldsUsed, nextChangeAt } =
              computeStreak(source, new Date(at));
            return { current, longest, windows, ironcladAt, shieldsUsed, nextChangeAt };
          };
          const before = essence(now);
          if (!before.nextChangeAt) return;
          const until = before.nextChangeAt.getTime();
          expect(until).toBeGreaterThan(now);
          expect(essence(now + Math.floor((until - now) * part))).toEqual(before);
          expect(essence(until - 1)).toEqual(before);
          expect(essence(until)).not.toEqual(before);
        },
      ),
      { numRuns: 300, seed: 20261223 },
    );
  });

  it('gives the same answer whatever order the records arrive in', async () => {
    await fc.assert(
      fc.property(story, fc.integer(), ({ initial, start, steps }, seed) => {
        let now = start;
        const posts = steps.flatMap(({ gap: pause, action: act }) => {
          now += 'minutes' in pause ? pause.minutes * 60_000 : HOUR;
          return act.do === 'post' ? [{ publishedAt: new Date(now), points: act.points }] : [];
        });
        const shuffled = posts
          .map((post, i) => ({ post, key: Math.sin(seed + i) }))
          .sort((a, b) => a.key - b.key)
          .map(({ post }) => post);
        const base = { initial, changes: [], shieldedCloses: [] };
        const at = new Date(now + HOUR);
        expect(computeStreak({ ...base, posts: shuffled }, at)).toEqual(
          computeStreak({ ...base, posts }, at),
        );
      }),
      { numRuns: 100, seed: 20261223 },
    );
  });
});
