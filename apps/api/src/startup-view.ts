import type { Sector, StartupProfile, StreakPanel } from '@investinder/contracts';
import type { StreakWindow } from '@investinder/core/streak';
import type { Db, Prisma } from '@investinder/db';
import { readStreak } from '@investinder/server';
import type { AccountRecord } from './accounts';
import { loadRelations, NO_RELATIONSHIP, relationshipTo } from './relations';

const WINDOWS_SHOWN = 120;

const windowView = (window: StreakWindow): StreakPanel['windows'][number] => ({
  index: window.index,
  firstDay: window.firstDay,
  lastDay: window.lastDay,
  opensAt: window.opensAt.toISOString(),
  closesAt: window.closesAt.toISOString(),
  status: window.state,
  points: window.points,
});

/** The public panel. Worked out from the source records, so it is right even if a job is late. */
export async function streakPanel(
  db: Db,
  startup: Prisma.StartupGetPayload<object>,
  now: Date,
): Promise<StreakPanel> {
  const { streak, cadence } = await readStreak(db, startup, now);
  const founding = await db.badge.findUnique({
    where: { startupId_kind: { startupId: startup.id, kind: 'founding_startup' } },
  });
  const last = streak.windows.at(-1);
  return {
    current: streak.current,
    longest: streak.longest,
    cadenceDays: cadence.days,
    atRisk: streak.atRisk !== null,
    timeZone: cadence.timeZone,
    shieldsUsed: streak.shieldsUsed,
    monthsActive: streak.monthsActive,
    badges: [
      ...(streak.ironcladAt ? (['ironclad'] as const) : []),
      ...(founding ? (['founding_startup'] as const) : []),
    ],
    openWindow: last ? windowView(last) : null,
    windows: streak.windows.slice(-WINDOWS_SHOWN).map(windowView),
    cadenceChanges: streak.changes.map(({ day, days, timeZone, what }) => ({
      day,
      cadenceDays: days,
      timeZone,
      what,
    })),
  };
}

/** What anyone may see. Built field by field, so a new column never becomes public by accident. */
export async function startupProfile(
  db: Db,
  startup: Prisma.StartupGetPayload<object>,
  now: Date,
  viewer: AccountRecord | null = null,
): Promise<StartupProfile> {
  const postCount = await db.post.count({ where: { startupId: startup.id, status: 'published' } });
  const panel = await streakPanel(db, startup, now);
  const { current, longest, cadenceDays, atRisk } = panel;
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
    badges: panel.badges,
    streak: { current, longest, cadenceDays, atRisk },
    followers: await db.follow.count({ where: { startupId: startup.id } }),
    postCount,
    panel,
    relationship: viewer?.investor
      ? relationshipTo(await loadRelations(db, viewer, [startup.id]), startup.id, now)
      : NO_RELATIONSHIP,
  };
}
