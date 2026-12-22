import type { ViewEvent } from '@investinder/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWatchLog, WATCH_BATCH, WATCH_KEEP, WATCH_WAIT_MS } from './watch-log';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const watched = { postId: 'p', source: 'discover', watchedMs: 4_000 } as const;

function setup() {
  const batches: ViewEvent[][] = [];
  const state = { online: true };
  let ids = 0;
  const log = createWatchLog({
    id: () => `id-${(ids += 1)}`,
    send: async (events) => {
      batches.push(events);
      if (!state.online) throw new Error('offline');
    },
  });
  const add = (count: number) => Array.from({ length: count }, () => log.add(watched));
  return { log, add, batches, state };
}

it('waits a while, then sends everything in one request', async () => {
  const { add, batches } = setup();
  add(3);
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS - 1);
  expect(batches).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(batches.map((batch) => batch.length)).toEqual([3]);
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS * 3);
  expect(batches).toHaveLength(1);
});
it('sends at once when the batch is full or the app closes', async () => {
  const { log, add, batches } = setup();
  add(WATCH_BATCH);
  await vi.advanceTimersByTimeAsync(0);
  expect(batches).toHaveLength(1);
  add(1);
  log.flush();
  await vi.advanceTimersByTimeAsync(0);
  expect(batches[1]).toHaveLength(1);
});
it('sends the same ids again after a lost connection', async () => {
  const { add, batches, state } = setup();
  state.online = false;
  add(2);
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS);
  state.online = true;
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS);
  expect(batches).toHaveLength(2);
  expect(batches[1]).toEqual(batches[0]);
});
it('keeps a limited number while offline, and nothing after signing out', async () => {
  const { log, add, batches, state } = setup();
  state.online = false;
  add(WATCH_KEEP + 30);
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS);
  state.online = true;
  batches.length = 0;
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS);
  expect(batches.flat()).toHaveLength(WATCH_KEEP);
  add(1);
  log.clear();
  await vi.advanceTimersByTimeAsync(WATCH_WAIT_MS * 2);
  expect(batches.flat()).toHaveLength(WATCH_KEEP);
});
