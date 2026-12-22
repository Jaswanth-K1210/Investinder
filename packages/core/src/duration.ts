/** Elapsed-time lengths. Never use DAY_MS to step between local days: daylight saving breaks it. */
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
