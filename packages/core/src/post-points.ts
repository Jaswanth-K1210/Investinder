export type PostKind = 'video' | 'screen_recording' | 'metrics_card' | 'text_photo';

export const MIN_SECONDS = 15;
export const MAX_SECONDS = 90;
export const COUNTS_FROM_SECONDS = 30;
/** Phones record "30 seconds" as 29.97, so each limit has this much room. */
export const TOLERANCE_SECONDS = 0.25;

export type DurationProblem = 'too_short' | 'too_long';
export function durationProblem(seconds: number): DurationProblem | null {
  if (!(seconds + TOLERANCE_SECONDS >= MIN_SECONDS)) return 'too_short';
  return seconds - TOLERANCE_SECONDS > MAX_SECONDS ? 'too_long' : null;
}

/** plan.md section 4. The duration is always the one the server measured. */
export function postPoints(kind: PostKind, measuredSeconds: number | null): number {
  if (kind === 'metrics_card') return 1;
  if (kind === 'text_photo') return 0.5;
  return measuredSeconds !== null && measuredSeconds + TOLERANCE_SECONDS >= COUNTS_FROM_SECONDS
    ? 1
    : 0;
}
