import { expect, it } from 'vitest';
import { durationProblem, postPoints } from './index';

it('gives points by format and measured length', () => {
  const video = (seconds: number | null) => postPoints('video', seconds);
  expect([15, 29, 29.74, 29.75, 29.97, 30, 90].map(video)).toEqual([0, 0, 0, 1, 1, 1, 1]);
  expect(video(null)).toBe(0);
  expect(postPoints('screen_recording', 30)).toBe(1);
  expect(postPoints('metrics_card', null)).toBe(1);
  expect(postPoints('text_photo', null)).toBe(0.5);
});
it('accepts 15 to 90 seconds with a little tolerance', () => {
  expect([10, 14.7, 14.75, 90.25, 90.3, 120, Number.NaN].map(durationProblem)).toEqual([
    'too_short',
    'too_short',
    null,
    null,
    'too_long',
    'too_long',
    'too_short',
  ]);
});
