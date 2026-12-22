import { ApiError } from '@investinder/api-client';
import { expect, it } from 'vitest';
import { joinProblem, toBirthDate } from './join-text';

it('builds real dates only', () => {
  expect(toBirthDate('1', '5', '1990')).toBe('1990-05-01');
  expect(toBirthDate('29', '2', '2000')).toBe('2000-02-29');
  expect(toBirthDate('31', '2', '1990')).toBeNull();
  expect(toBirthDate('', '2', '1990')).toBeNull();
  expect(toBirthDate('1', '13', '1990')).toBeNull();
});
it('explains problems without codes', () => {
  expect(joinProblem(new ApiError('forbidden', 'country_not_open'))).toContain('India');
  expect(joinProblem(new ApiError('invalid', 'invalid:oneLiner'))).toBe(
    'Please check this field: one liner.',
  );
  expect(joinProblem(new Error('stack'))).toBe('Something went wrong. Please try again.');
});
