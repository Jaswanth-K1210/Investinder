import type { Sector, StartupProfile } from '@investinder/contracts';
import type { Db, Prisma } from '@investinder/db';

/** What anyone may see. Built field by field, so a new column never becomes public by accident. */
export async function startupProfile(
  db: Db,
  startup: Prisma.StartupGetPayload<object>,
): Promise<StartupProfile> {
  const postCount = await db.post.count({ where: { startupId: startup.id, status: 'published' } });
  // Streaks arrive in Phase 4 and followers in Phase 5. Until then they are empty.
  const streak = { current: 0, longest: 0, cadenceDays: startup.cadenceDays, atRisk: false };
  return {
    id: startup.id,
    slug: startup.slug,
    name: startup.name,
    oneLiner: startup.oneLiner,
    about: startup.about,
    sector: startup.sector as Sector,
    stage: startup.stage,
    city: startup.city,
    websiteUrl: startup.websiteUrl,
    joinedAt: startup.createdAt.toISOString(),
    badges: [],
    streak,
    followers: 0,
    postCount,
    panel: {
      ...streak,
      timeZone: startup.timeZone,
      shieldsUsed: 0,
      monthsActive: 0,
      badges: [],
      openWindow: null,
      windows: [],
      cadenceChanges: [],
    },
    relationship: { following: false, interest: null, matchId: null, hiddenUntil: null },
  };
}
