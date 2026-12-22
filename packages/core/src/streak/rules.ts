import { DAY_MS, HOUR_MS } from '../duration';
import { monthOf } from './calendar';
import type { Cadence, CadenceChange, Streak } from './engine';

export const CADENCE_CHANGE_DAYS = 30;

/** Cadence and time zone share one limit, counted from the last request. */
export function cadenceChangeAllowedAt(changes: Pick<CadenceChange, 'requestedAt'>[]): Date | null {
  const last = Math.max(...changes.map((change) => change.requestedAt.getTime()));
  return Number.isFinite(last) ? new Date(last + CADENCE_CHANGE_DAYS * DAY_MS) : null;
}

export type CadenceRefusal = 'too_soon' | 'no_change';
export function canChangeCadence(input: {
  current: Cadence;
  next: Cadence;
  changes: Pick<CadenceChange, 'requestedAt'>[];
  now: Date;
}): CadenceRefusal | null {
  const { current, next, changes, now } = input;
  if (current.days === next.days && current.timeZone === next.timeZone) return 'no_change';
  const allowedAt = cadenceChangeAllowedAt(changes);
  return allowedAt && now < allowedAt ? 'too_soon' : null;
}

/** Whether a miss in the running window could still be saved. */
export function shieldAvailable(streak: Streak): boolean {
  const open = streak.windows.at(-1);
  if (!open) return true;
  const month = monthOf(open.lastDay);
  return !streak.windows.some(
    (window) =>
      (window.state === 'shielded' || window.state === 'at_risk') &&
      monthOf(window.lastDay) === month,
  );
}

export interface Reminder {
  hoursBefore: 24 | 3;
  at: Date;
}
/** Every reminder of the running window, whether its time has passed or not. None once it is kept. */
function allReminders(streak: Streak): Reminder[] {
  const open = streak.windows.at(-1);
  if (!open || open.state !== 'open') return [];
  // For a daily cadence, 24 hours before is the moment the window opens.
  const hours: Reminder['hoursBefore'][] = open.days === 1 ? [3] : [24, 3];
  return hours.map((hoursBefore) => ({
    hoursBefore,
    at: new Date(open.closesAt.getTime() - hoursBefore * HOUR_MS),
  }));
}
export const upcomingReminders = (streak: Streak, now: Date): Reminder[] =>
  allReminders(streak).filter(({ at }) => at > now);
/** The most urgent reminder whose time has come. A late worker sends one, never two at once. */
export const dueReminder = (streak: Streak, now: Date): Reminder | null =>
  allReminders(streak)
    .filter(({ at }) => at <= now)
    .at(-1) ?? null;
