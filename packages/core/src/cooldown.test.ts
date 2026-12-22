import { describe, expect, it } from 'vitest';
import { cooldownDays, DAY_MS, isHiddenByPass, recordPass, type PassState } from './index';

const start = new Date('2026-01-01T10:00:00Z');
const plus = (date: Date, days: number, ms = 0) => new Date(date.getTime() + days * DAY_MS + ms);

describe('cooldown', () => {
  it('hides for 14, 21, 30, then 60 days every time', () => {
    let state: PassState | null = null;
    let now = start;
    const lengths: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      state = recordPass(state, now);
      lengths.push((state.hiddenUntil.getTime() - now.getTime()) / DAY_MS);
      now = state.hiddenUntil;
    }
    expect(lengths).toEqual([14, 21, 30, 60, 60, 60]);
  });
  it('ignores a second pass during the cooldown', () => {
    const first = recordPass(null, start);
    expect(recordPass(first, plus(start, 13))).toBe(first);
  });
  it('ends exactly on time, and only if there is a new post', () => {
    const pass = recordPass(null, start);
    const fresh = plus(start, 2);
    expect(isHiddenByPass(pass, fresh, plus(start, 14, -1))).toBe(true);
    expect(isHiddenByPass(pass, fresh, plus(start, 14))).toBe(false);
    expect(isHiddenByPass(pass, plus(start, -1), plus(start, 40))).toBe(true);
    expect(isHiddenByPass(pass, null, plus(start, 40))).toBe(true);
    expect(isHiddenByPass(null, null, start)).toBe(false);
  });
  it('rejects pass numbers below 1', () => {
    expect(() => cooldownDays(0)).toThrow(RangeError);
  });
});
