import { expect, it } from 'vitest';
import { countsText, durationProblem } from './post-rules';

it('warns before publishing that a short video will not count', () => {
  expect(countsText('video', 29)).toContain('will not count');
  expect(countsText('video', 29.74)).toContain('will not count');
  expect(countsText('screen_recording', 29.97)).toBe('Counts toward this window.');
  expect(countsText('text_photo', null)).toContain('half');
});
it('limits length to 15 to 90 seconds, with a little tolerance', () => {
  expect(durationProblem(14)).toContain('15');
  expect(durationProblem(14.9)).toBeNull();
  expect(durationProblem(90.2)).toBeNull();
  expect(durationProblem(91)).toContain('90');
});
