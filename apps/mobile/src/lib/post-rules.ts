import {
  DURATION_TOLERANCE_SECONDS,
  VIDEO_COUNTS_FROM_SECONDS,
  VIDEO_MAX_SECONDS,
  VIDEO_MIN_SECONDS,
  type PostFormat,
} from '@investinder/contracts';

/** What the founder is told before publishing. The server measures again and decides. */
export function countsText(format: PostFormat, durationSeconds: number | null): string {
  if (format === 'text_photo') return 'Counts as half. Two in one window keep the streak.';
  if (format === 'metrics_card') return 'Counts toward this window.';
  if (durationSeconds === null) return 'Counts toward this window from 30 seconds.';
  return durationSeconds + DURATION_TOLERANCE_SECONDS >= VIDEO_COUNTS_FROM_SECONDS
    ? 'Counts toward this window.'
    : 'Under 30 seconds. You can publish it, but it will not count toward your streak.';
}

export function durationProblem(durationSeconds: number): string | null {
  if (durationSeconds + DURATION_TOLERANCE_SECONDS < VIDEO_MIN_SECONDS)
    return 'Videos need at least 15 seconds.';
  if (durationSeconds - DURATION_TOLERANCE_SECONDS > VIDEO_MAX_SECONDS)
    return 'Videos can be up to 90 seconds.';
  return null;
}
