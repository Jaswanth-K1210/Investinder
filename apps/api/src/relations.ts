import type { Relationship, StartupSummary, Sector } from '@investinder/contracts';
import {
  effectiveStatus,
  isHiddenByPass,
  canExpressInterest,
  type InterestRecord,
  type PassState,
} from '@investinder/core';
import type { Db, Prisma } from '@investinder/db';
import { readStreak } from '@investinder/server';
import type { AccountRecord } from './accounts';

type Reader = Db | Prisma.TransactionClient;

const withMatch = { match: true } satisfies Prisma.InterestInclude;
export type InterestRow = Prisma.InterestGetPayload<{ include: typeof withMatch }>;

export const interestRecord = (row: InterestRow): InterestRecord => ({
  status: row.status,
  createdAt: row.createdAt,
  respondedAt: row.respondedAt,
  unmatchedAt: row.match?.closedAt ?? null,
});

export interface PassRow extends PassState {
  startupId: string;
  streakThen: number;
}
const passState = (row: {
  startupId: string;
  count: number;
  passedAt: Date;
  hiddenUntil: Date;
  streakThen: number;
}): PassRow => ({
  startupId: row.startupId,
  count: row.count,
  lastPassedAt: row.passedAt,
  hiddenUntil: row.hiddenUntil,
  streakThen: row.streakThen,
});

/** Everything between one investor and startups. A few rows for each startup they acted on. */
export interface Relations {
  follows: Set<string>;
  /** The running or last pass that no interest has cleared. */
  passes: Map<string, PassRow>;
  /** The latest interest. */
  interests: Map<string, InterestRow>;
}

export async function loadRelations(
  db: Reader,
  account: AccountRecord,
  startupIds?: string[],
): Promise<Relations> {
  const some = startupIds ? { startupId: { in: startupIds } } : {};
  const mine = { userId: account.id, ...some };
  const follows = await db.follow.findMany({ where: mine, select: { startupId: true } });
  const passes = await db.pass.findMany({
    where: { ...mine, clearedAt: null },
    orderBy: [{ passedAt: 'desc' }, { id: 'desc' }],
    distinct: ['startupId'],
  });
  const interests = account.investor
    ? await db.interest.findMany({
        where: { investorId: account.investor.id, ...some },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        distinct: ['startupId'],
        include: withMatch,
      })
    : [];
  return {
    follows: new Set(follows.map((row) => row.startupId)),
    passes: new Map(passes.map((row) => [row.startupId, passState(row)])),
    interests: new Map(interests.map((row) => [row.startupId, row])),
  };
}

export const NO_RELATIONSHIP: Relationship = {
  following: false,
  interest: null,
  matchId: null,
  hiddenUntil: null,
};

export function relationshipTo(relations: Relations, startupId: string, now: Date): Relationship {
  const pass = relations.passes.get(startupId);
  const interest = relations.interests.get(startupId);
  return {
    following: relations.follows.has(startupId),
    interest: interest ? effectiveStatus(interestRecord(interest), now) : null,
    matchId: interest?.match && !interest.match.closedAt ? interest.match.id : null,
    hiddenUntil: pass && now < pass.hiddenUntil ? pass.hiddenUntil.toISOString() : null,
  };
}

/** Startups that may not be in this investor's Discover, whatever they posted. */
export function blockedFromDiscover(relations: Relations, now: Date): Set<string> {
  const blocked = new Set<string>();
  for (const [id, pass] of relations.passes) if (now < pass.hiddenUntil) blocked.add(id);
  for (const [id, interest] of relations.interests) {
    // The same rule that decides if they could show interest: pending, matched, or too soon.
    const latest = interestRecord(interest);
    if (!canExpressInterest({ verified: true, latest, now }).ok) blocked.add(id);
  }
  return blocked;
}

/** After a cooldown a startup only comes back with something new. */
export const hiddenByPass = (
  relations: Relations,
  startupId: string,
  newestPostAt: Date,
  now: Date,
): boolean => isHiddenByPass(relations.passes.get(startupId) ?? null, newestPostAt, now);

/** Name, badges and streak for lists. Keyed by id. */
export async function startupSummaries(
  db: Reader,
  ids: string[],
  now: Date,
): Promise<Map<string, StartupSummary>> {
  const rows = await db.startup.findMany({
    where: { id: { in: [...new Set(ids)] } },
    include: { streak: true, badges: { orderBy: { kind: 'asc' } } },
  });
  const result = new Map<string, StartupSummary>();
  for (const row of rows) {
    let { current, longest, cadenceDays, atRisk } = row.streak ?? {
      current: 0,
      longest: 0,
      cadenceDays: row.cadenceDays,
      atRisk: false,
    };
    if (!row.streak || (row.streak.staleAt && row.streak.staleAt <= now)) {
      // The stored one is behind the clock. Working it out again is always right.
      const { streak, cadence } = await readStreak(db, row, now);
      ({ current, longest } = streak);
      cadenceDays = cadence.days;
      atRisk = streak.atRisk !== null;
    }
    result.set(row.id, {
      id: row.id,
      slug: row.slug,
      name: row.name,
      oneLiner: row.oneLiner,
      sector: row.sector as Sector,
      stage: row.stage,
      city: row.city,
      badges: row.badges.map((badge) => badge.kind),
      streak: { current, longest, cadenceDays, atRisk },
    });
  }
  return result;
}
