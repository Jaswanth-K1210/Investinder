import { expect, it } from 'vitest';
import { healthSchema } from './health';

it('accepts a UTC time and rejects a bad one', () => {
  const ok = { status: 'ok', service: 'api', time: '2026-12-23T00:00:00.000Z' };
  expect(healthSchema.parse(ok)).toEqual(ok);
  expect(healthSchema.safeParse({ ...ok, time: 'yesterday' }).success).toBe(false);
});
