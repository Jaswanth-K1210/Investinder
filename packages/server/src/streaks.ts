import {
  cadenceChangeAllowedAt,
  canChangeCadence,
  computeStreak,
  dueReminder,
  upcomingReminders,
  type Cadence,
  type CadenceRefusal,
  type Streak,
  type StreakSource,
  type StreakWindow,
} from '@investinder/core/streak';
import type { Db, Prisma } from '@investinder/db';
import type { Jobs } from './jobs';
import type { JobQueue } from './queue/types';

type Tx = Prisma.TransactionClient;

export interface StreakReminderEvent {
  startupId: string;
  closesAt: Date;
  hoursBefore: 24 | 3;
}
export interface StreakDeps {
  db: Db;
  queue: JobQueue<Jobs>;
  now: () => Date;
  /** Runs in the transaction that records the reminder, so it is delivered once or not at all. */
  onReminder?: (tx: Tx, event: StreakReminderEvent) => Promise<void>;
}

/** One change to a startup's posts or streak at a time. */
export const lockStartup = (tx: Tx, startupId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${startupId}, 0))`;

/**
 * Call this in the transaction that changes a post, then refreshStreak after it. If the process
 * dies in between, the sweep finds the mark.
 */
export const markStreak = (tx: Tx, startupId: string) =>
  tx.streakSummary.updateMany({ where: { startupId }, data: { staleAt: new Date(0) } });

export interface StreakRecord {
  source: StreakSource;
  streak: Streak;
  /** Of the running window, or the latest choice before the first post. */
  cadence: Cadence;
  /** What was asked for last. It may still have to start. */
  chosen: Cadence;
}

/** Always worked out from posts, changes and shields, so it is right even if every job is late. */
export async function readStreak(
  db: Db | Tx,
  startup: { id: string; cadenceDays: number; timeZone: string },
  now: Date,
): Promise<StreakRecord> {
  const where = { startupId: startup.id };
  // One after the other: a transaction has a single connection.
  const posts = await db.post.findMany({
    where: { ...where, publishedAt: { not: null }, basePoints: { gt: 0 } },
    select: {
      publishedAt: true,
      basePoints: true,
      deletedAt: true,
      removedAt: true,
      duplicateAt: true,
    },
  });
  const changes = await db.cadenceChange.findMany({ where, orderBy: { requestedAt: 'asc' } });
  const shields = await db.shieldUse.findMany({ where });
  const source: StreakSource = {
    initial: { days: startup.cadenceDays, timeZone: startup.timeZone },
    changes: changes.map(({ cadenceDays, timeZone, requestedAt }) => ({
      days: cadenceDays,
      timeZone,
      requestedAt,
    })),
    posts: posts.map(({ publishedAt, basePoints, ...marks }) => ({
      ...marks,
      publishedAt: publishedAt!,
      points: basePoints,
    })),
    shieldedCloses: shields.map((shield) => shield.windowClosedAt),
  };
  const streak = computeStreak(source, now);
  const chosen = source.changes.at(-1) ?? source.initial;
  return { source, streak, chosen, cadence: streak.windows.at(-1) ?? chosen };
}

const windowRow = (startupId: string, window: StreakWindow) => ({
  startupId,
  index: window.index,
  firstDay: window.firstDay,
  lastDay: window.lastDay,
  opensAt: window.opensAt,
  closesAt: window.closesAt,
  cadenceDays: window.days,
  timeZone: window.timeZone,
  status: window.state,
  points: window.points,
});

/** Writes only what changed: most of the time that is the last window or two. */
async function store(tx: Tx, startupId: string, { streak, cadence }: StreakRecord): Promise<void> {
  const old = await tx.streakWindow.findMany({ where: { startupId } });
  const before = new Map(old.map((row) => [row.index, JSON.stringify(row)]));
  for (const window of streak.windows) {
    const row = windowRow(startupId, window);
    const was = before.get(row.index);
    // Same keys in the same order, because both come from the columns of the table.
    if (was === undefined) await tx.streakWindow.create({ data: row });
    else if (was !== JSON.stringify(row))
      await tx.streakWindow.update({
        where: { startupId_index: { startupId, index: row.index } },
        data: row,
      });
  }
  if (old.length > streak.windows.length)
    await tx.streakWindow.deleteMany({
      where: { startupId, index: { gte: streak.windows.length } },
    });

  const summary = {
    current: streak.current,
    longest: streak.longest,
    cadenceDays: cadence.days,
    atRisk: streak.atRisk !== null,
    shieldsUsed: streak.shieldsUsed,
    firstDay: streak.firstDay,
    lastDay: streak.lastDay,
    staleAt: streak.nextChangeAt,
  };
  await tx.streakSummary.upsert({
    where: { startupId },
    create: { startupId, ...summary },
    update: summary,
  });

  const badge = { startupId, kind: 'ironclad' as const };
  if (streak.ironcladAt)
    await tx.badge.upsert({
      where: { startupId_kind: badge },
      create: { ...badge, earnedAt: streak.ironcladAt },
      update: { earnedAt: streak.ironcladAt },
    });
  else await tx.badge.deleteMany({ where: badge });
}

/** Rebuilds what is stored from the source records, and plans the next moments to look again. */
export async function refreshStreak(deps: StreakDeps, startupId: string): Promise<Streak | null> {
  const { db, queue } = deps;
  const now = deps.now();
  const streak = await db.$transaction(async (tx) => {
    await lockStartup(tx, startupId);
    const startup = await tx.startup.findUnique({ where: { id: startupId } });
    if (!startup) return null;
    const record = await readStreak(tx, startup, now);
    await store(tx, startupId, record);
    return record.streak;
  });
  if (!streak) return null;
  const plan = (job: 'streak.refresh' | 'streak.remind', at: Date) =>
    queue.enqueue(
      job,
      { startupId },
      { runAt: at, jobId: `${job.replace('.', '-')}-${startupId}-${at.getTime()}` },
    );
  if (streak.nextChangeAt) await plan('streak.refresh', streak.nextChangeAt);
  for (const { at } of upcomingReminders(streak, now)) await plan('streak.remind', at);
  return streak;
}

/** Records the reminder that is due, if there is one and it was not sent before. */
export async function remind(deps: StreakDeps, startupId: string): Promise<void> {
  const { db, onReminder } = deps;
  const now = deps.now();
  await db.$transaction(async (tx) => {
    await lockStartup(tx, startupId);
    const startup = await tx.startup.findUnique({ where: { id: startupId } });
    if (!startup || startup.status === 'suspended') return;
    const { streak } = await readStreak(tx, startup, now);
    const due = dueReminder(streak, now);
    if (!due) return;
    const { closesAt } = streak.windows.at(-1)!;
    const { hoursBefore } = due;
    const { count } = await tx.streakReminder.createMany({
      data: [{ startupId, closesAt, hoursBefore, createdAt: now }],
      skipDuplicates: true,
    });
    if (count === 1) await onReminder?.(tx, { startupId, closesAt, hoursBefore });
  });
}

/**
 * Catches everything a lost job or a stopped worker missed. Cheap when nothing was: it only looks
 * at streaks whose moment has passed, and at reminders that are due but not recorded.
 */
export async function sweepStreaks(deps: StreakDeps): Promise<{ refreshed: number }> {
  const { db } = deps;
  const now = deps.now();
  const stale = await db.streakSummary.findMany({
    where: { staleAt: { lte: now } },
    select: { startupId: true },
    orderBy: { staleAt: 'asc' },
  });
  const failed: unknown[] = [];
  const each = async (startupId: string, work: (id: string) => Promise<unknown>) => {
    // One broken streak must not stop the others.
    await work(startupId).catch((error: unknown) => failed.push(error));
  };
  for (const { startupId } of stale) await each(startupId, (id) => refreshStreak(deps, id));

  const soon = await db.$queryRaw<{ startup_id: string }[]>`
    SELECT w.startup_id FROM streak_windows w
    WHERE w.status = 'open' AND w.closes_at > ${now} AND (
      (w.closes_at <= ${new Date(now.getTime() + 3 * 3_600_000)} AND NOT EXISTS (
        SELECT 1 FROM streak_reminders r
        WHERE r.startup_id = w.startup_id AND r.closes_at = w.closes_at AND r.hours_before = 3))
      OR (w.closes_at <= ${new Date(now.getTime() + 24 * 3_600_000)} AND w.cadence_days > 1
        AND NOT EXISTS (
        SELECT 1 FROM streak_reminders r
        WHERE r.startup_id = w.startup_id AND r.closes_at = w.closes_at)))`;
  for (const { startup_id } of soon) await each(startup_id, (id) => remind(deps, id));
  if (failed.length > 0) throw new AggregateError(failed, 'Some streaks could not be updated');
  return { refreshed: stale.length };
}

/** For the rebuild command. Returns the slugs of startups whose stored streak was wrong. */
export async function rebuildStreaks(deps: StreakDeps, slug?: string): Promise<string[]> {
  const { db } = deps;
  const startups = await db.startup.findMany({
    where: slug ? { slug } : {},
    select: { id: true, slug: true },
    orderBy: { id: 'asc' },
  });
  const stored = async (startupId: string) =>
    JSON.stringify([
      await db.streakSummary.findUnique({ where: { startupId } }),
      await db.streakWindow.findMany({ where: { startupId }, orderBy: { index: 'asc' } }),
      await db.badge.findMany({ where: { startupId }, orderBy: { kind: 'asc' } }),
    ]);
  const wrong: string[] = [];
  for (const startup of startups) {
    const before = await stored(startup.id);
    await refreshStreak(deps, startup.id);
    if (before !== (await stored(startup.id))) wrong.push(startup.slug);
  }
  return wrong;
}

/** Uses this month's shield on the window that closed at this moment. Safe to send twice. */
export async function useShield(
  deps: StreakDeps,
  startupId: string,
  windowClosedAt: Date,
): Promise<'used' | 'nothing_at_risk'> {
  const now = deps.now();
  const result = await deps.db.$transaction(async (tx) => {
    await lockStartup(tx, startupId);
    const key = { startupId, windowClosedAt };
    const used = await tx.shieldUse.findUnique({ where: { startupId_windowClosedAt: key } });
    if (used) return 'used' as const;
    const startup = await tx.startup.findUniqueOrThrow({ where: { id: startupId } });
    const { atRisk } = (await readStreak(tx, startup, now)).streak;
    if (atRisk?.closesAt.getTime() !== windowClosedAt.getTime()) return 'nothing_at_risk' as const;
    await tx.shieldUse.create({ data: { ...key, usedAt: now } });
    await markStreak(tx, startupId);
    return 'used' as const;
  });
  if (result === 'used') await refreshStreak(deps, startupId);
  return result;
}

export async function changeCadence(
  deps: StreakDeps,
  startupId: string,
  next: Cadence,
): Promise<{ refused: CadenceRefusal | null; allowedAt: Date | null }> {
  const now = deps.now();
  const result = await deps.db.$transaction(async (tx) => {
    await lockStartup(tx, startupId);
    const startup = await tx.startup.findUniqueOrThrow({ where: { id: startupId } });
    const { source, chosen } = await readStreak(tx, startup, now);
    const { changes } = source;
    const refused = canChangeCadence({ current: chosen, next, changes, now });
    if (refused) return { refused, allowedAt: cadenceChangeAllowedAt(changes) };
    await tx.cadenceChange.create({
      data: { startupId, cadenceDays: next.days, timeZone: next.timeZone, requestedAt: now },
    });
    await markStreak(tx, startupId);
    return { refused: null, allowedAt: null };
  });
  if (!result.refused) await refreshStreak(deps, startupId);
  return result;
}

export const createStreakHandlers = (deps: StreakDeps) => ({
  'streak.refresh': async ({ startupId }: Jobs['streak.refresh']) =>
    void (await refreshStreak(deps, startupId)),
  'streak.remind': ({ startupId }: Jobs['streak.remind']) => remind(deps, startupId),
  'streak.sweep': async () => void (await sweepStreaks(deps)),
});
