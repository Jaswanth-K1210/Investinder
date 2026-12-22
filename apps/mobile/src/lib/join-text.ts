import { ApiError } from '@investinder/api-client';

const REASONS: Record<string, string> = {
  wrong_code: 'That code did not work. Check it, or ask for a new one.',
  too_many_codes: 'That is a lot of codes. Please try again in an hour.',
  too_many_requests: 'Too many tries. Please wait a few minutes.',
  registration_closed: 'New accounts are not open yet. Please check back soon.',
  adults_only: 'Investinder is for people aged 18 or older.',
  country_not_open: 'Investinder is only open in India for now.',
  verified_email_needed:
    'That account has no confirmed email address. Please use another way to sign in.',
  provider_not_set_up: 'That way to sign in is not ready yet. Please use email.',
  startup_exists: 'You already have a startup on this account.',
  linkedin_needed: 'Add your LinkedIn address before you send your profile for review.',
  past_investments_needed: 'Add at least two past investments we can check.',
  consent_outdated: 'The terms have changed. Please open this page again.',
};

/** Turns an error into one plain sentence. */
export function joinProblem(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (error.code === 'offline') return 'You are offline. Check your connection, then try again.';
  if (error.reason.startsWith('invalid:'))
    return `Please check this field: ${error.reason
      .slice(8)
      .replace(/([A-Z])/g, ' $1')
      .toLowerCase()}.`;
  return REASONS[error.reason] ?? 'Something went wrong. Please try again.';
}

/** "1", "5", "1990" becomes "1990-05-01". Null when it is not a real date. */
export function toBirthDate(day: string, month: string, year: string): string | null {
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day)) return null;
  const text = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}
