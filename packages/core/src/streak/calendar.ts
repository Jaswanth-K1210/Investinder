import { DateTime } from 'luxon';

/** A local calendar day such as "2026-12-23". Plain text, so it sorts and compares correctly. */
export type LocalDay = string;

export function localDay(at: Date, timeZone: string): LocalDay {
  const day = DateTime.fromJSDate(at, { zone: timeZone }).toISODate();
  if (!day) throw new RangeError(`Unknown time zone: ${timeZone}`);
  return day;
}

/** The first instant of a local day. Some zones skip midnight or have it twice when clocks change. */
export function startOfLocalDay(day: LocalDay, timeZone: string): Date {
  const midnight = DateTime.fromISO(day, { zone: timeZone }).startOf('day');
  if (!midnight.isValid) throw new RangeError(`Unknown day or time zone: ${day} ${timeZone}`);
  let first = midnight.toJSDate();
  // Where midnight happens twice, the day began at the earlier one.
  for (const minutes of [30, 60, 120]) {
    const earlier = new Date(midnight.toMillis() - minutes * 60_000);
    if (localDay(earlier, timeZone) === day) first = earlier;
  }
  return first;
}

export function addDays(day: LocalDay, days: number): LocalDay {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Days from one to the other, counting both ends. */
export function daysCovered(from: LocalDay, to: LocalDay): number {
  return (
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
  );
}

export const monthOf = (day: LocalDay): string => day.slice(0, 7);

/** Calendar months since a day, counting the one in progress. The first day is month 1. */
export function monthsSince(from: LocalDay, to: LocalDay): number {
  const [y1, m1, d1] = from.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = to.split('-').map(Number) as [number, number, number];
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1) + (d2 >= d1 ? 1 : 0));
}
