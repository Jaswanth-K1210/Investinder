import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPendingActions } from './pending-action';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const make = (label: string) => ({ label, commit: vi.fn(), undo: vi.fn() });

it('commits after 5 seconds, once', () => {
  const actions = createPendingActions(vi.fn());
  const a = make('a');
  actions.start(a);
  vi.advanceTimersByTime(4_999);
  expect(a.commit).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  actions.flush();
  expect(a.commit).toHaveBeenCalledTimes(1);
});
it('never commits after an undo', () => {
  const shown: (string | null)[] = [];
  const actions = createPendingActions((action) => shown.push(action?.label ?? null));
  const a = make('a');
  actions.start(a);
  actions.undo();
  vi.advanceTimersByTime(10_000);
  expect(a.commit).not.toHaveBeenCalled();
  expect(a.undo).toHaveBeenCalledTimes(1);
  expect(shown).toEqual(['a', null]);
});
it('sends the first at once when a second starts or the app closes', () => {
  const actions = createPendingActions(vi.fn());
  const [a, b] = [make('a'), make('b')];
  actions.start(a);
  actions.start(b);
  expect(a.commit).toHaveBeenCalledTimes(1);
  expect(b.commit).not.toHaveBeenCalled();
  actions.flush();
  expect(b.commit).toHaveBeenCalledTimes(1);
});
