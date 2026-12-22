import {
  DURATION_TOLERANCE_SECONDS,
  VIDEO_COUNTS_FROM_SECONDS,
  VIDEO_MAX_SECONDS,
  VIDEO_MIN_SECONDS,
  type Post,
  type PostFailure,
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

const FAILURES: Record<PostFailure, string> = {
  not_a_video: 'This file is not a video we can read. Please choose another one.',
  not_a_photo: 'This file is not a photo we can read. Please choose another one.',
  too_short: 'This video is shorter than 15 seconds. Please choose a longer one.',
  too_long: 'This video is longer than 90 seconds. Please choose a shorter one.',
  processing: 'We could not prepare this video. Your time is saved, so your streak is safe.',
};

/** What the team needs to know about an update that is not simply live. */
export function statusText(post: Post): string | null {
  if (post.failure) return FAILURES[post.failure];
  if (post.status === 'processing') return 'Getting ready. Your time already counts.';
  if (post.status === 'uploading') return 'Waiting for the rest of the upload.';
  return post.duplicate
    ? 'This looks like an update you posted before, so it does not count toward your streak.'
    : null;
}

const REFUSED: Record<string, string> = {
  suspended: 'This account cannot post at the moment.',
  not_ready: 'Metrics cards are not available yet.',
  'invalid:media': 'This file is too large, or not a type we can use.',
};
export const refusedText = (reason: string | null): string =>
  REFUSED[reason ?? ''] ?? 'This update could not be sent.';
