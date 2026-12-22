import { DAY_MS, INTEREST_EXPIRY_DAYS } from '@investinder/core';
import type { Db } from '@investinder/db';

/**
 * Brings stored interest up to date and drops old feed lists. Rules never depend on this having
 * run: they compare times themselves.
 */
export async function sweepConnections({ db, now }: { db: Db; now: () => Date }): Promise<void> {
  const at = now().getTime();
  await db.interest.updateMany({
    where: {
      status: 'pending',
      createdAt: { lte: new Date(at - INTEREST_EXPIRY_DAYS * DAY_MS) },
    },
    data: { status: 'expired' },
  });
  await db.feedSession.deleteMany({ where: { createdAt: { lt: new Date(at - DAY_MS) } } });
}
