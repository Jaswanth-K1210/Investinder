import { DAY_MS } from './duration';

export const INTEREST_EXPIRY_DAYS = 30;
/** After a decline or an unmatch: no new interest, and hidden from Discover. */
export const RETRY_DAYS = 60;

export type InterestState = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
export type InterestAction = 'accept' | 'decline' | 'withdraw';

export interface InterestRecord {
  status: InterestState;
  createdAt: Date;
  respondedAt: Date | null;
  /** Set when the match that came from this interest was closed. */
  unmatchedAt: Date | null;
}

export function interestExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + INTEREST_EXPIRY_DAYS * DAY_MS);
}

/** Stored status can be behind the clock, so rules use this one. */
export function effectiveStatus(interest: InterestRecord, now: Date): InterestState {
  if (interest.status === 'pending' && now >= interestExpiresAt(interest.createdAt))
    return 'expired';
  return interest.status;
}

/** The moment a declined or unmatched investor may try again, or null if nothing blocks them. */
export function retryAt(interest: InterestRecord): Date | null {
  const from =
    interest.status === 'declined'
      ? interest.respondedAt
      : interest.status === 'accepted'
        ? interest.unmatchedAt
        : null;
  return from && new Date(from.getTime() + RETRY_DAYS * DAY_MS);
}

export type InterestRefusal = 'not_verified' | 'already_pending' | 'already_matched' | 'too_soon';
export type InterestDecision =
  { ok: true } | { ok: false; reason: InterestRefusal; retryAt: Date | null };

export function canExpressInterest(input: {
  verified: boolean;
  latest: InterestRecord | null;
  now: Date;
}): InterestDecision {
  const { verified, latest, now } = input;
  const refuse = (reason: InterestRefusal, at: Date | null = null): InterestDecision => ({
    ok: false,
    reason,
    retryAt: at,
  });
  if (!verified) return refuse('not_verified');
  if (!latest) return { ok: true };
  const status = effectiveStatus(latest, now);
  if (status === 'pending') return refuse('already_pending');
  if (status === 'accepted' && !latest.unmatchedAt) return refuse('already_matched');
  const at = retryAt(latest);
  return at && now < at ? refuse('too_soon', at) : { ok: true };
}

const RESULT: Record<InterestAction, InterestState> = {
  accept: 'accepted',
  decline: 'declined',
  withdraw: 'withdrawn',
};

/**
 * The new status, or null when the action is refused. Repeating the action that already
 * happened is allowed, so retries are safe.
 */
export function applyInterestAction(
  interest: InterestRecord,
  action: InterestAction,
  now: Date,
): InterestState | null {
  const status = effectiveStatus(interest, now);
  if (status === 'pending' || status === RESULT[action]) return RESULT[action];
  return null;
}
