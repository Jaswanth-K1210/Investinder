import { DAY_MS } from './duration';

/** plan.md section 6: days hidden from Discover after the 1st, 2nd, 3rd, and 4th or later pass. */
export const COOLDOWN_DAYS = [14, 21, 30, 60] as const;

export interface PassState {
  /** Passes since the investor last expressed interest. */
  count: number;
  lastPassedAt: Date;
  hiddenUntil: Date;
}

export function cooldownDays(passNumber: number): number {
  if (!Number.isInteger(passNumber) || passNumber < 1)
    throw new RangeError('passNumber starts at 1');
  return COOLDOWN_DAYS[Math.min(passNumber, COOLDOWN_DAYS.length) - 1]!;
}

/** A pass during a cooldown changes nothing, so a retried request cannot lengthen it. */
export function recordPass(previous: PassState | null, now: Date): PassState {
  if (previous && now < previous.hiddenUntil) return previous;
  const count = (previous?.count ?? 0) + 1;
  return {
    count,
    lastPassedAt: now,
    hiddenUntil: new Date(now.getTime() + cooldownDays(count) * DAY_MS),
  };
}

/** After the cooldown a startup stays hidden until it has posted something new since the pass. */
export function isHiddenByPass(
  pass: PassState | null,
  newestPostAt: Date | null,
  now: Date,
): boolean {
  if (!pass) return false;
  if (now < pass.hiddenUntil) return true;
  return newestPostAt === null || newestPostAt <= pass.lastPassedAt;
}
