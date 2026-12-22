import type { Sector, StartupProfile } from '@investinder/contracts';
import type { Prisma } from '@investinder/db';

/** What anyone may see. Built field by field, so a new column never becomes public by accident. */
export function startupProfile(startup: Prisma.StartupGetPayload<object>): StartupProfile {
  // Posts arrive in Phase 3, streaks in Phase 4 and followers in Phase 5. Until then they are empty.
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
    postCount: 0,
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
