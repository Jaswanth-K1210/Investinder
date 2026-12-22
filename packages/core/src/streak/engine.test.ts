import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import {
  canChangeCadence,
  computeStreak,
  dueReminder,
  shieldAvailable,
  upcomingReminders,
  type StreakPost,
  type StreakSource,
} from './index';

const IST = 'Asia/Kolkata';
/** "2026-03-01 10:00" in the given zone. */
const at = (text: string, zone = IST): Date => {
  const time = DateTime.fromSQL(text, { zone });
  if (!time.isValid) throw new Error(text);
  return time.toJSDate();
};
const video = (when: string | Date, extra: Partial<StreakPost> = {}): StreakPost => ({
  publishedAt: typeof when === 'string' ? at(when) : when,
  points: 1,
  ...extra,
});
const text = (when: string): StreakPost => video(when, { points: 0.5 });
const make = (posts: StreakPost[], extra: Partial<StreakSource> = {}): StreakSource => ({
  initial: { days: 1, timeZone: IST },
  changes: [],
  posts,
  shieldedCloses: [],
  ...extra,
});
/** One full post at 10:00 every `step` days. */
const series = (from: string, count: number, step = 1, zone = IST): StreakPost[] => {
  const start = DateTime.fromSQL(`${from} 10:00`, { zone });
  return Array.from({ length: count }, (_, i) => video(start.plus({ days: i * step }).toJSDate()));
};
const states = (source: StreakSource, now: string, zone = IST) =>
  computeStreak(source, at(now, zone)).windows.map((window) => window.state);
const current = (source: StreakSource, now: string) => computeStreak(source, at(now)).current;

describe('keeping a window', () => {
  it('one 30 second video in a daily window: kept', () => {
    expect(states(make([video('2026-03-01 10:00')]), '2026-03-01 12:00')).toEqual(['kept']);
  });
  it('one 29 second video: not kept, and it does not start the first window', () => {
    expect(states(make([video('2026-03-01 10:00', { points: 0 })]), '2026-03-02 12:00')).toEqual(
      [],
    );
    const later = make([video('2026-03-01 10:00'), video('2026-03-02 10:00', { points: 0 })]);
    expect(states(later, '2026-03-02 12:00')).toEqual(['kept', 'open']);
  });
  it('one text + photo post: not kept', () => {
    expect(states(make([text('2026-03-01 10:00')]), '2026-03-01 12:00')).toEqual(['open']);
    expect(states(make([text('2026-03-01 10:00')]), '2026-03-02 00:00')).toEqual([
      'missed',
      'open',
    ]);
  });
  it('two text + photo posts in one window: kept', () => {
    const source = make([text('2026-03-01 10:00'), text('2026-03-01 22:00')]);
    expect(states(source, '2026-03-01 23:00')).toEqual(['kept']);
  });
  it('two text + photo posts across two windows: neither is kept', () => {
    const source = make([text('2026-03-01 10:00'), text('2026-03-02 10:00')]);
    expect(states(source, '2026-03-03 01:00')).toEqual(['missed', 'missed', 'open']);
  });
  it('two full posts in one window: the streak rises by 1, and points do not carry over', () => {
    const source = make([video('2026-03-01 10:00'), video('2026-03-01 11:00')]);
    expect(current(source, '2026-03-01 12:00')).toBe(1);
    expect(states(source, '2026-03-02 12:00')).toEqual(['kept', 'open']);
  });
  it('published at 23:59:59 local time: counts for that day', () => {
    const source = make([video('2026-03-01 10:00'), video('2026-03-02 23:59:59')]);
    expect(states(source, '2026-03-03 00:00')).toEqual(['kept', 'kept', 'open']);
  });
  it('published at 00:00:00 local time: counts for the next window', () => {
    const source = make([video('2026-03-01 10:00'), video('2026-03-03 00:00:00')]);
    const result = computeStreak(source, at('2026-03-03 00:00:00'));
    expect(result.windows.map((window) => window.points)).toEqual([1, 0, 1]);
  });
  it('processing that finishes after the deadline still counts, because only publish time is used', () => {
    // The source has no processing time at all: the post counts from the moment of publishing.
    const source = make([video('2026-03-01 10:00'), video('2026-03-02 23:59')]);
    expect(current(source, '2026-03-03 09:00')).toBe(2);
  });
  it('counts every 3 days, weekly and custom windows', () => {
    for (const days of [3, 7, 14]) {
      const source = make(series('2026-03-01', 5, days), { initial: { days, timeZone: IST } });
      const now = DateTime.fromSQL('2026-03-01 12:00', { zone: IST })
        .plus({ days: days * 4 })
        .toJSDate();
      expect(computeStreak(source, now)).toMatchObject({
        current: 5,
        longest: 5,
        daysCovered: days * 4 + 1,
      });
    }
  });
});

describe('missing a window', () => {
  const five = series('2026-03-01', 5); // 1 to 5 March, window 5 (6 March) is missed
  it('shield used at 23 hours: the streak is kept and the number does not change', () => {
    const before = computeStreak(make(five), at('2026-03-07 23:00'));
    expect(before).toMatchObject({ current: 5, atRisk: { index: 5, firstDay: '2026-03-06' } });
    expect(before.atRisk!.shieldDeadline).toEqual(at('2026-03-08 00:00'));
    const after = computeStreak(
      make(five, { shieldedCloses: [at('2026-03-07 00:00')] }),
      at('2026-03-07 23:00'),
    );
    expect(after).toMatchObject({ current: 5, atRisk: null, shieldsUsed: 1 });
    expect(after.windows.at(5)!.state).toBe('shielded');
  });
  it('shield attempted at 25 hours: refused, and the streak is 0', () => {
    expect(computeStreak(make(five), at('2026-03-08 01:00'))).toMatchObject({
      current: 0,
      atRisk: null,
      longest: 5,
    });
  });
  it('the shield period ends exactly 24 hours after closing', () => {
    expect(computeStreak(make(five), at('2026-03-07 23:59:59')).atRisk).not.toBeNull();
    expect(computeStreak(make(five), at('2026-03-08 00:00:00')).atRisk).toBeNull();
  });
  it('a late post while at risk counts for the new window only', () => {
    const source = make([...five, video('2026-03-07 09:00')]);
    const waiting = computeStreak(source, at('2026-03-07 10:00'));
    expect(waiting.windows.slice(-2).map((window) => window.state)).toEqual(['at_risk', 'kept']);
    expect(waiting).toMatchObject({ current: 5, longest: 5 });
    expect(
      current({ ...source, shieldedCloses: [at('2026-03-07 00:00')] }, '2026-03-07 10:00'),
    ).toBe(6);
    expect(current(source, '2026-03-08 00:00')).toBe(1);
  });
  it('a second miss in the same month has no shield: the streak is 0', () => {
    const posts = [...five, ...series('2026-03-07', 3)];
    const source = make(posts, { shieldedCloses: [at('2026-03-07 00:00')] });
    expect(current(source, '2026-03-09 12:00')).toBe(8);
    expect(computeStreak(source, at('2026-03-11 00:00'))).toMatchObject({
      current: 0,
      atRisk: null,
      shieldsUsed: 1,
    });
  });
  it('misses on 31 January and 1 February can each use their own month', () => {
    const posts = [...series('2026-01-28', 3), video('2026-02-02 10:00')];
    const january = computeStreak(make(posts), at('2026-02-01 12:00'));
    expect(january.atRisk).toMatchObject({ index: 3, lastDay: '2026-01-31' });
    const february = computeStreak(
      make(posts, { shieldedCloses: [at('2026-02-01 00:00')] }),
      at('2026-02-02 12:00'),
    );
    expect(february.atRisk).toMatchObject({ index: 4, lastDay: '2026-02-01' });
    expect(
      current(
        make(posts, { shieldedCloses: [at('2026-02-01 00:00'), at('2026-02-02 00:00')] }),
        '2026-02-02 12:00',
      ),
    ).toBe(4);
  });
  it('with no streak to save, a miss is final at once', () => {
    const source = make([text('2026-03-01 10:00')]);
    expect(computeStreak(source, at('2026-03-02 01:00')).atRisk).toBeNull();
  });
  it('windows keep their schedule after a miss', () => {
    const source = make([video('2026-03-01 10:00'), video('2026-03-20 10:00')], {
      initial: { days: 7, timeZone: IST },
    });
    const { windows, current: now } = computeStreak(source, at('2026-03-20 12:00'));
    expect(windows.map((window) => window.firstDay)).toEqual([
      '2026-03-01',
      '2026-03-08',
      '2026-03-15',
    ]);
    expect(now).toBe(1);
  });
});

describe('changing cadence or time zone', () => {
  it('weekly changed to daily in the middle of a window applies from the next window', () => {
    const source = make(
      [video('2026-03-01 10:00'), video('2026-03-08 10:00'), video('2026-03-09 10:00')],
      {
        initial: { days: 7, timeZone: IST },
        changes: [{ days: 1, timeZone: IST, requestedAt: at('2026-03-04 10:00') }],
      },
    );
    const result = computeStreak(source, at('2026-03-09 12:00'));
    expect(result.windows.map(({ firstDay, lastDay, days }) => [firstDay, lastDay, days])).toEqual([
      ['2026-03-01', '2026-03-07', 7],
      ['2026-03-08', '2026-03-08', 1],
      ['2026-03-09', '2026-03-09', 1],
    ]);
    expect(result.current).toBe(3);
  });
  it('a change at the exact moment a window opens waits for the next one', () => {
    const source = make(series('2026-03-01', 3), {
      changes: [{ days: 7, timeZone: IST, requestedAt: at('2026-03-02 00:00') }],
    });
    const days = computeStreak(source, at('2026-03-03 12:00')).windows.map((window) => window.days);
    expect(days).toEqual([1, 1, 7]);
  });
  it('a second change within 30 days is refused', () => {
    const base = {
      current: { days: 7, timeZone: IST },
      changes: [{ requestedAt: at('2026-03-01 10:00') }],
    };
    const daily = { days: 1, timeZone: IST };
    expect(canChangeCadence({ ...base, next: daily, now: at('2026-03-31 09:59') })).toBe(
      'too_soon',
    );
    expect(
      canChangeCadence({
        ...base,
        next: { days: 7, timeZone: 'Asia/Dubai' },
        now: at('2026-03-20 10:00'),
      }),
    ).toBe('too_soon');
    expect(canChangeCadence({ ...base, next: daily, now: at('2026-03-31 10:00') })).toBeNull();
    expect(canChangeCadence({ ...base, next: base.current, now: at('2026-05-01 10:00') })).toBe(
      'no_change',
    );
    expect(
      canChangeCadence({ ...base, changes: [], next: daily, now: at('2026-03-01 10:00') }),
    ).toBeNull();
  });
  it('the window after a time zone change is up to 24 hours longer, never shorter', () => {
    for (const zone of [
      'America/New_York',
      'Pacific/Auckland',
      'Europe/London',
      'Asia/Tokyo',
      'Pacific/Kiritimati',
      'Pacific/Pago_Pago',
    ]) {
      const source = make([video('2026-06-01 10:00')], {
        changes: [{ days: 1, timeZone: zone, requestedAt: at('2026-06-01 11:00') }],
      });
      const [, second, third] = computeStreak(source, at('2026-06-05 12:00')).windows;
      const hours = (second!.closesAt.getTime() - second!.opensAt.getTime()) / 3_600_000;
      expect(hours).toBeGreaterThanOrEqual(24);
      expect(hours).toBeLessThan(48);
      expect(third!.opensAt).toEqual(second!.closesAt);
      expect(DateTime.fromJSDate(second!.closesAt, { zone }).toFormat('HH:mm')).toBe('00:00');
    }
  });
  it('a shield saves one window only, also when a day falls in two after a time zone change', () => {
    const zone = 'Pacific/Auckland';
    const source = make([video(at('2026-03-01 10:00', zone))], {
      initial: { days: 1, timeZone: zone },
      changes: [{ days: 1, timeZone: IST, requestedAt: at('2026-03-02 09:00', zone) }],
      shieldedCloses: [at('2026-03-03 00:00', zone)],
    });
    const { windows } = computeStreak(source, at('2026-03-04 12:00'));
    expect(windows.map((window) => window.state)).toEqual(['kept', 'shielded', 'missed', 'open']);
    expect(windows.slice(1, 3).map((window) => [window.firstDay, window.lastDay])).toEqual([
      ['2026-03-02', '2026-03-02'],
      ['2026-03-02', '2026-03-03'],
    ]);
  });
  it('windows close at local midnight when clocks change', () => {
    const zone = 'America/New_York';
    const source = make(series('2026-03-06', 5, 1, zone), { initial: { days: 1, timeZone: zone } });
    const { windows, current: streak } = computeStreak(source, at('2026-03-10 12:00', zone));
    expect(
      windows.map((window) => (window.closesAt.getTime() - window.opensAt.getTime()) / 3_600_000),
    ).toEqual([24, 24, 23, 24, 24]);
    expect(
      windows.every(
        (window) => DateTime.fromJSDate(window.closesAt, { zone }).toFormat('HH:mm') === '00:00',
      ),
    ).toBe(true);
    expect(streak).toBe(5);
  });
  it('copes with a day that has no midnight, or two', () => {
    const cairo = 'Africa/Cairo'; // 24 April 2026 starts at 01:00
    const skipped = computeStreak(
      make(series('2026-04-22', 4, 1, cairo), { initial: { days: 1, timeZone: cairo } }),
      at('2026-04-25 12:00', cairo),
    );
    expect(skipped.windows.map((window) => window.firstDay)).toEqual([
      '2026-04-22',
      '2026-04-23',
      '2026-04-24',
      '2026-04-25',
    ]);
    expect(skipped.current).toBe(4);
    const havana = 'America/Havana'; // 1 November 2026 has 00:30 twice
    const doubled = computeStreak(
      make(series('2026-10-31', 3, 1, havana), { initial: { days: 1, timeZone: havana } }),
      at('2026-11-02 12:00', havana),
    );
    expect(
      doubled.windows.map(
        (window) => (window.closesAt.getTime() - window.opensAt.getTime()) / 3_600_000,
      ),
    ).toEqual([24, 25, 24]);
    expect(doubled.current).toBe(3);
  });
});

describe('deleting and moderation', () => {
  it('a founder deleting a post from a closed window changes nothing', () => {
    const posts = series('2026-03-01', 3);
    posts[1]!.deletedAt = at('2026-03-03 00:00');
    expect(current(make(posts), '2026-03-03 12:00')).toBe(3);
  });
  it('a founder deleting a post in the open window takes its points back', () => {
    const posts = series('2026-03-01', 3);
    posts[2]!.deletedAt = at('2026-03-03 11:00');
    const result = computeStreak(make(posts), at('2026-03-03 12:00'));
    expect(result).toMatchObject({ current: 2 });
    expect(result.windows.at(-1)!.state).toBe('open');
  });
  it('moderation removing the only post in a window: missed with no shield, and recalculated', () => {
    const posts = series('2026-03-01', 6);
    posts[2]!.removedAt = at('2026-03-06 11:00');
    const result = computeStreak(make(posts), at('2026-03-06 12:00'));
    expect(result.windows.map((window) => window.state)).toEqual([
      'kept',
      'kept',
      'missed',
      'kept',
      'kept',
      'kept',
    ]);
    expect(result).toMatchObject({ current: 3, longest: 3, atRisk: null });
  });
  it('an appeal that succeeds returns the original streak', () => {
    const posts = series('2026-03-01', 6);
    const original = computeStreak(make(posts), at('2026-03-06 12:00'));
    const appealed = posts.map((post) => ({ ...post, removedAt: null }));
    expect(computeStreak(make(appealed), at('2026-03-06 12:00'))).toEqual(original);
  });
  it('removing the very first post does not move the windows', () => {
    const posts = series('2026-03-01', 3, 7);
    posts[0]!.removedAt = at('2026-03-15 11:00');
    const { windows } = computeStreak(
      make(posts, { initial: { days: 7, timeZone: IST } }),
      at('2026-03-15 12:00'),
    );
    expect(windows.map((window) => window.firstDay)).toEqual([
      '2026-03-01',
      '2026-03-08',
      '2026-03-15',
    ]);
  });
  it('a duplicate flagged after closing gives 24 hours from the flag to use a shield', () => {
    const posts = series('2026-03-01', 4);
    posts[3]!.duplicateAt = at('2026-03-05 15:00');
    const flagged = computeStreak(make(posts), at('2026-03-05 16:00'));
    expect(flagged).toMatchObject({
      current: 3,
      atRisk: { index: 3, shieldDeadline: at('2026-03-06 15:00') },
    });
    expect(computeStreak(make(posts), at('2026-03-06 15:00')).atRisk).toBeNull();
    const reviewed = posts.map((post) => ({ ...post, duplicateAt: null }));
    expect(current(make(reviewed), '2026-03-05 16:00')).toBe(4);
  });
  it('a shield is given back when the window turns out to be kept after all', () => {
    const posts = series('2026-03-01', 4);
    const result = computeStreak(
      make(posts, { shieldedCloses: [at('2026-03-05 00:00')] }),
      at('2026-03-04 16:00'),
    );
    expect(result).toMatchObject({ current: 4, shieldsUsed: 0 });
  });
});

describe('Ironclad', () => {
  const weekly = { initial: { days: 7, timeZone: IST } };
  it('a weekly streak covering 365 days with no shields: Ironclad', () => {
    const posts = series('2025-01-01', 53, 7);
    expect(
      computeStreak(make(posts.slice(0, 52), weekly), at('2025-12-31 09:00')).ironcladAt,
    ).toBeNull();
    expect(computeStreak(make(posts, weekly), at('2025-12-31 12:00')).ironcladAt).toEqual(
      at('2025-12-31 10:00'),
    );
  });
  it('a daily streak earns it on day 365, not before', () => {
    const posts = series('2025-01-01', 365);
    expect(computeStreak(make(posts.slice(0, 364)), at('2025-12-30 12:00')).ironcladAt).toBeNull();
    expect(computeStreak(make(posts), at('2025-12-31 12:00'))).toMatchObject({
      current: 365,
      ironcladAt: at('2025-12-31 10:00'),
    });
  });
  it('waits for the 365th day when the last window is kept early', () => {
    const every2 = make(series('2025-01-01', 183, 2), { initial: { days: 2, timeZone: IST } });
    // Window 183 covers days 365 and 366, so the first of them is already day 365.
    expect(computeStreak(every2, at('2025-12-31 12:00')).ironcladAt).toEqual(
      at('2025-12-31 10:00'),
    );
    const every5 = make(series('2025-01-01', 73, 5), { initial: { days: 5, timeZone: IST } });
    // Window 73 runs from day 361 to day 365 and is kept on day 361.
    expect(computeStreak(every5, at('2025-12-27 12:00')).ironcladAt).toBeNull();
    expect(computeStreak(every5, at('2025-12-31 00:00')).ironcladAt).toEqual(
      at('2025-12-31 00:00'),
    );
  });
  it('the same with one shield: no Ironclad', () => {
    const posts = series('2025-01-01', 60, 7).filter((_, index) => index !== 20);
    const source = make(posts, { ...weekly, shieldedCloses: [at('2025-05-28 00:00')] });
    expect(computeStreak(source, at('2026-02-18 12:00'))).toMatchObject({
      current: 59,
      ironcladAt: null,
    });
  });
  it('every 10 days for 365 days: no Ironclad', () => {
    const source = make(series('2025-01-01', 40, 10), { initial: { days: 10, timeZone: IST } });
    expect(computeStreak(source, at('2026-01-26 12:00'))).toMatchObject({
      current: 40,
      ironcladAt: null,
    });
  });
  it('a stretch at a slower cadence inside the streak: no Ironclad', () => {
    const slow = { days: 10, timeZone: IST, requestedAt: at('2025-01-01 11:00') };
    const posts = [...series('2025-01-01', 1), ...series('2025-01-02', 60, 7)];
    const source = make(posts, {
      changes: [slow, { days: 7, timeZone: IST, requestedAt: at('2025-02-05 10:00') }],
    });
    expect(computeStreak(source, at('2026-02-19 12:00')).ironcladAt).toBeNull();
  });
  it('survives a later break, but not moderation inside the streak that earned it', () => {
    const posts = series('2025-01-01', 365);
    expect(computeStreak(make(posts), at('2026-03-01 12:00'))).toMatchObject({
      current: 0,
      longest: 365,
      ironcladAt: at('2025-12-31 10:00'),
    });
    posts[100]!.removedAt = at('2026-02-01 12:00');
    expect(computeStreak(make(posts), at('2026-03-01 12:00')).ironcladAt).toBeNull();
  });
});

describe('reminders', () => {
  const list = (source: StreakSource, now: string) =>
    upcomingReminders(computeStreak(source, at(now)), at(now)).map(({ hoursBefore, at: when }) => [
      hoursBefore,
      when,
    ]);
  it('a weekly window gets two, a daily window one', () => {
    const weekly = make([video('2026-03-01 10:00')], { initial: { days: 7, timeZone: IST } });
    expect(list(weekly, '2026-03-08 09:00')).toEqual([
      [24, at('2026-03-14 00:00')],
      [3, at('2026-03-14 21:00')],
    ]);
    expect(list(make([video('2026-03-01 10:00')]), '2026-03-02 09:00')).toEqual([
      [3, at('2026-03-02 21:00')],
    ]);
  });
  it('a kept window gets none', () => {
    expect(list(make([video('2026-03-01 10:00')]), '2026-03-01 11:00')).toEqual([]);
  });
  it('a late worker sends only the most urgent one, and never after the window closed', () => {
    const weekly = make([video('2026-03-01 10:00')], { initial: { days: 7, timeZone: IST } });
    const due = (now: string) =>
      dueReminder(computeStreak(weekly, at(now)), at(now))?.hoursBefore ?? null;
    expect(
      ['2026-03-13 23:59', '2026-03-14 00:00', '2026-03-14 20:59', '2026-03-14 21:00'].map(due),
    ).toEqual([null, 24, 24, 3]);
    expect(due('2026-03-15 00:00')).toBeNull();
  });
});

describe('what the profile shows', () => {
  it('shows a change with the day it starts, also before that day', () => {
    const changes = [{ days: 7, timeZone: IST, requestedAt: at('2026-03-02 12:00') }];
    const waiting = computeStreak(
      make(series('2026-03-01', 2), { changes }),
      at('2026-03-02 13:00'),
    );
    expect(waiting.changes).toEqual([
      { days: 7, timeZone: IST, day: '2026-03-03', what: 'cadence' },
    ]);
    expect(waiting.windows.at(-1)!.days).toBe(1);
    const started = computeStreak(
      make(series('2026-03-01', 2), { changes }),
      at('2026-03-05 13:00'),
    );
    expect(started.changes).toEqual(waiting.changes);
    expect(started.windows.at(-1)!.days).toBe(7);
  });
  it('does not show a change made before the first post, which applies at once', () => {
    const changes = [{ days: 7, timeZone: IST, requestedAt: at('2026-02-20 12:00') }];
    const result = computeStreak(
      make([video('2026-03-01 10:00')], { changes }),
      at('2026-03-01 12:00'),
    );
    expect(result.changes).toEqual([]);
    expect(result.windows[0]!.days).toBe(7);
  });
  it('knows if this month still has a shield', () => {
    const posts = series('2026-03-01', 5);
    const available = (extra: Partial<StreakSource>, now: string) =>
      shieldAvailable(computeStreak(make(posts, extra), at(now)));
    expect(available({}, '2026-03-05 12:00')).toBe(true);
    const used = { shieldedCloses: [at('2026-03-07 00:00')] };
    expect(available(used, '2026-03-07 12:00')).toBe(false);
    expect(available(used, '2026-04-01 12:00')).toBe(true);
  });
  it('a slow first video that finishes later does not move a shield to another day', () => {
    // The post of 1 March was still processing when the shield for 6 March was used.
    const posts = series('2026-03-01', 5);
    const shield = { shieldedCloses: [at('2026-03-07 00:00')] };
    const shieldedDay = (source: StreakSource) =>
      computeStreak(source, at('2026-03-07 12:00')).windows.find(
        (window) => window.state === 'shielded',
      )?.firstDay;
    expect(shieldedDay(make(posts.slice(1), shield))).toBe('2026-03-06');
    expect(shieldedDay(make(posts, shield))).toBe('2026-03-06');
  });
});
