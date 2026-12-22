import { describe, expect, it } from 'vitest';
import {
  applyInterestAction,
  canExpressInterest,
  DAY_MS,
  effectiveStatus,
  type InterestRecord,
} from './index';

const start = new Date('2026-01-01T10:00:00Z');
const plus = (days: number, ms = 0) => new Date(start.getTime() + days * DAY_MS + ms);
const make = (change: Partial<InterestRecord> = {}): InterestRecord => ({
  status: 'pending',
  createdAt: start,
  respondedAt: null,
  unmatchedAt: null,
  ...change,
});

describe('interest', () => {
  it('needs a verified investor', () => {
    expect(canExpressInterest({ verified: false, latest: null, now: start })).toMatchObject({
      ok: false,
      reason: 'not_verified',
    });
    expect(canExpressInterest({ verified: true, latest: null, now: start })).toEqual({ ok: true });
  });
  it('allows one pending interest, which expires after 30 days', () => {
    const latest = make();
    expect(canExpressInterest({ verified: true, latest, now: plus(30, -1) })).toMatchObject({
      reason: 'already_pending',
    });
    expect(effectiveStatus(latest, plus(30))).toBe('expired');
    expect(canExpressInterest({ verified: true, latest, now: plus(30) })).toEqual({ ok: true });
  });
  it('waits 60 days after a decline', () => {
    const latest = make({ status: 'declined', respondedAt: plus(1) });
    expect(canExpressInterest({ verified: true, latest, now: plus(61, -1) })).toEqual({
      ok: false,
      reason: 'too_soon',
      retryAt: plus(61),
    });
    expect(canExpressInterest({ verified: true, latest, now: plus(61) })).toEqual({ ok: true });
  });
  it('waits 60 days after an unmatch, and refuses while matched', () => {
    const matched = make({ status: 'accepted', respondedAt: plus(1) });
    expect(canExpressInterest({ verified: true, latest: matched, now: plus(400) })).toMatchObject({
      reason: 'already_matched',
    });
    const closed = { ...matched, unmatchedAt: plus(10) };
    expect(canExpressInterest({ verified: true, latest: closed, now: plus(69) })).toMatchObject({
      reason: 'too_soon',
    });
    expect(canExpressInterest({ verified: true, latest: closed, now: plus(70) })).toEqual({
      ok: true,
    });
  });
  it('allows another try at once after a withdrawal', () => {
    const latest = make({ status: 'withdrawn', respondedAt: plus(1) });
    expect(canExpressInterest({ verified: true, latest, now: plus(1) })).toEqual({ ok: true });
  });
  it('accepts, declines and withdraws only while pending, and tolerates retries', () => {
    expect(applyInterestAction(make(), 'accept', plus(1))).toBe('accepted');
    expect(applyInterestAction(make(), 'withdraw', plus(1))).toBe('withdrawn');
    expect(applyInterestAction(make({ status: 'accepted' }), 'accept', plus(1))).toBe('accepted');
    expect(applyInterestAction(make({ status: 'accepted' }), 'decline', plus(1))).toBeNull();
    expect(applyInterestAction(make({ status: 'withdrawn' }), 'accept', plus(1))).toBeNull();
    expect(applyInterestAction(make(), 'accept', plus(30))).toBeNull();
  });
});
