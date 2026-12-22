import { expect, it } from 'vitest';
import {
  cadenceChangeText,
  cadenceLabel,
  metricText,
  progress,
  shieldText,
  sinceLastSeenText,
  streakText,
  timeAgo,
  timeLeft,
} from './index';

const now = new Date('2026-12-23T12:00:00Z');
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

it('always writes cadence beside the streak', () => {
  expect(streakText({ current: 62, cadenceDays: 1 })).toBe('🔥 62 · daily');
  expect(streakText({ current: 12, cadenceDays: 7 })).toBe('🔥 12 · weekly');
  expect(cadenceLabel(3)).toBe('every 3 days');
});
it('says what changed, and when it starts', () => {
  const change = {
    day: '2026-12-25',
    cadenceDays: 7,
    timeZone: 'America/New_York',
    what: 'cadence',
  };
  expect(cadenceChangeText(change, '2026-12-24')).toBe('Changes to weekly on 25 Dec 2026');
  expect(cadenceChangeText({ ...change, what: 'time_zone' }, '2026-12-25')).toBe(
    'Changed to America/New York time on 25 Dec 2026',
  );
  expect(cadenceChangeText({ ...change, what: 'both' }, '2027-01-01')).toBe(
    'Changed to weekly, America/New York time on 25 Dec 2026',
  );
});
it('writes shields and changes as in plan.md', () => {
  expect(shieldText(2, 8)).toBe('Used 2 shields in 8 months');
  expect(shieldText(1, 1)).toBe('Used 1 shield in 1 month');
  expect(sinceLastSeenText({ newPosts: 4, streakThen: 12, streakNow: 26 })).toBe(
    '4 new updates, streak 12 to 26',
  );
});
it('writes times', () => {
  expect([at(0), at(-0.5), at(-5), at(-72), at(-24 * 70)].map((d) => timeAgo(d, now))).toEqual([
    'now',
    '30m',
    '5h',
    '3d',
    '2mo',
  ]);
  expect([at(0.5), at(1), at(47), at(72)].map((d) => timeLeft(d, now))).toEqual([
    'Less than an hour left',
    '1 hour left',
    '47 hours left',
    '3 days left',
  ]);
});
it('writes money in its own currency', () => {
  expect(metricText({ value: 148200, currency: 'INR' })).toBe('₹1,48,200');
  expect(metricText({ value: 1200, currency: 'USD' })).toBe('$1,200');
  expect(metricText({ value: 64, currency: null })).toBe('64');
});
it('keeps progress between 0 and 1', () => {
  expect(progress(at(-1), at(1), now)).toBe(0.5);
  expect(progress(at(1), at(2), now)).toBe(0);
  expect(progress(at(-3), at(-1), now)).toBe(1);
});
