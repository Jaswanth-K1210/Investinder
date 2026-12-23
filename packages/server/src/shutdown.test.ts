import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createShutdown } from './shutdown';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(steps: Record<string, () => unknown>) {
  const exit = vi.fn();
  const log = vi.fn();
  return { exit, log, stop: createShutdown({ steps, limitMs: 1000, exit, log }) };
}

it('runs the steps in order, once, however many signals arrive', async () => {
  const done: string[] = [];
  const { stop, exit } = setup({
    http: async () => void done.push('http'),
    database: () => done.push('database'),
  });
  await Promise.all([stop(), stop()]);
  expect(done).toEqual(['http', 'database']);
  expect(exit.mock.calls).toEqual([[0]]);
});

it('still closes the rest when one step fails, and logs only the kind of error', async () => {
  const database = vi.fn();
  const { stop, exit, log } = setup({
    http: () => Promise.reject(new TypeError('asha@example.com')),
    database,
  });
  await stop();
  expect(database).toHaveBeenCalledOnce();
  expect(exit.mock.calls).toEqual([[1]]);
  expect(log.mock.calls).toEqual([
    ['could not close cleanly', { step: 'http', error: 'TypeError' }],
  ]);
});

it('gives up on a step that hangs', async () => {
  const { stop, exit, log } = setup({ http: () => new Promise(() => undefined) });
  void stop();
  await vi.advanceTimersByTimeAsync(999);
  expect(exit).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(exit.mock.calls).toEqual([[1]]);
  expect(log.mock.calls).toEqual([['closing took too long', { step: 'http' }]]);
});
