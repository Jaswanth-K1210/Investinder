import { expect, it } from 'vitest';
import { DAY_MS, HOUR_MS } from './index';

it('defines durations in milliseconds', () => {
  expect(HOUR_MS).toBe(3_600_000);
  expect(DAY_MS).toBe(86_400_000);
});
