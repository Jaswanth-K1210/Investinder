import { HOUR_MS } from '../duration';
import {
  addDays,
  daysCovered,
  localDay,
  monthOf,
  monthsSince,
  startOfLocalDay,
  type LocalDay,
} from './calendar';

export const SHIELD_PERIOD_MS = 24 * HOUR_MS;
export const IRONCLAD_DAYS = 365;
export const IRONCLAD_MAX_CADENCE = 7;

/** What the engine needs to know about a post. Posts are never erased, only marked. */
export interface StreakPost {
  publishedAt: Date;
  /** From format and measured length: 1, 0.5 or 0. */
  points: number;
  /** The founder deleted it. Only matters while its window is open. */
  deletedAt?: Date | null;
  /** Moderation removed it, and no appeal has succeeded. */
  removedAt?: Date | null;
  /** Flagged as a duplicate, and no review has cleared it. */
  duplicateAt?: Date | null;
}

export interface Cadence {
  days: number;
  timeZone: string;
}
export interface CadenceChange extends Cadence {
  requestedAt: Date;
}

export interface StreakSource {
  /** Chosen when the startup was created. */
  initial: Cadence;
  changes: CadenceChange[];
  posts: StreakPost[];
  /**
   * When each window closed that a shield was used on. A moment and not a number or a day: numbers
   * move if a slow first video finishes late, and a day can fall in two windows after a time zone
   * change. Whether the shield was allowed is checked before saving.
   */
  shieldedCloses: Date[];
}

export type WindowState = 'open' | 'kept' | 'at_risk' | 'shielded' | 'missed';

export interface StreakWindow extends Cadence {
  index: number;
  firstDay: LocalDay;
  lastDay: LocalDay;
  opensAt: Date;
  /** Local midnight. A post at this exact moment belongs to the next window. */
  closesAt: Date;
  state: WindowState;
  points: number;
  /** While at risk: the moment a shield stops working. */
  shieldDeadline: Date | null;
}

/** A change that touched a running streak. Shown on the profile, so nobody can switch quietly. */
export interface VisibleChange extends Cadence {
  /** The first day it applies to. Can be in the future. */
  day: LocalDay;
  what: 'cadence' | 'time_zone' | 'both';
}

export interface Streak {
  current: number;
  longest: number;
  /** All windows from the first qualifying post until now. The last one is still running. */
  windows: StreakWindow[];
  /** The oldest window a shield can still save. */
  atRisk: StreakWindow | null;
  shieldsUsed: number;
  monthsActive: number;
  /** The first moment Ironclad was earned, or null. It survives later breaks. */
  ironcladAt: Date | null;
  /** First and last local day of the current streak. The last one can still be ahead. */
  firstDay: LocalDay | null;
  lastDay: LocalDay | null;
  /** Calendar days covered by the current streak. Used for ranking. */
  daysCovered: number;
  changes: VisibleChange[];
  /** Until this moment, only a new record can change the result. Null before the first window. */
  nextChangeAt: Date | null;
}

type Span = Omit<StreakWindow, 'state' | 'points' | 'shieldDeadline'>;

function nextSpan(index: number, opensAt: Date, { days, timeZone }: Cadence): Span {
  const firstDay = localDay(opensAt, timeZone);
  // After a time zone change a window can open in the middle of a local day. Then it runs to the
  // end of one more day, so the founder gets up to 24 hours extra and never less time.
  const wholeDay = startOfLocalDay(firstDay, timeZone).getTime() === opensAt.getTime();
  const nextDay = addDays(firstDay, wholeDay ? days : days + 1);
  return {
    index,
    days,
    timeZone,
    firstDay,
    lastDay: addDays(nextDay, -1),
    opensAt,
    closesAt: startOfLocalDay(nextDay, timeZone),
  };
}

/** The last change that passes `applies`, or what was chosen at the start. */
function cadenceAt(
  { initial, changes }: StreakSource,
  applies: (requestedAt: Date) => boolean,
): Cadence {
  let result: Cadence = initial;
  for (const change of changes) if (applies(change.requestedAt)) result = change;
  return result;
}

function firstPostAt(source: StreakSource, now: Date): Date | null {
  return source.posts
    .filter((post) => post.points > 0 && post.publishedAt <= now)
    .reduce<Date | null>(
      (min, post) => (!min || post.publishedAt < min ? post.publishedAt : min),
      null,
    );
}

function spans(source: StreakSource, first: Date, now: Date): Span[] {
  // Before the first window there is nothing to protect, so a change applies straight away.
  const start = cadenceAt(source, (requestedAt) => requestedAt <= first);
  const result = [
    nextSpan(0, startOfLocalDay(localDay(first, start.timeZone), start.timeZone), start),
  ];
  for (;;) {
    const last = result.at(-1)!;
    if (now < last.closesAt) return result;
    // A request at the exact moment a window opens was made inside it, so it waits for the next one.
    const cadence = cadenceAt(source, (requestedAt) => requestedAt < last.closesAt);
    result.push(nextSpan(last.index + 1, last.closesAt, cadence));
  }
}

function visibleChanges(
  { initial, changes }: StreakSource,
  first: Date,
  all: Span[],
): VisibleChange[] {
  let before = initial;
  const result: VisibleChange[] = [];
  for (const change of changes) {
    const { days, timeZone, requestedAt } = change;
    const cadence = before.days !== days;
    const zone = before.timeZone !== timeZone;
    before = change;
    // Before the first post there was no streak to make easier.
    if (requestedAt <= first || (!cadence && !zone)) continue;
    const span = all.find((item) => item.opensAt > requestedAt);
    result.push({
      days,
      timeZone,
      day: span?.firstDay ?? localDay(all.at(-1)!.closesAt, timeZone),
      what: cadence && zone ? 'both' : cadence ? 'cadence' : 'time_zone',
    });
  }
  return result;
}

interface Tally {
  points: number;
  /** When the window reached 1 point. */
  keptAt: Date | null;
  /** The window was kept when it closed, and moderation undid that later. */
  undoneByModeration: boolean;
  /** Set if a duplicate flag after closing is the reason it is not kept. */
  lateFlagAt: Date | null;
}

function tally(posts: StreakPost[], closesAt: Date): Tally {
  const late = (at: Date | null | undefined): boolean => Boolean(at && at >= closesAt);
  const deletedInTime = (post: StreakPost): boolean =>
    Boolean(post.deletedAt && post.deletedAt < closesAt);
  let points = 0;
  let keptAt: Date | null = null;
  let withLateFlags = 0;
  let withLateChanges = 0;
  let lateFlagAt: Date | null = null;
  for (const post of posts) {
    if (deletedInTime(post)) continue;
    const { removedAt, duplicateAt } = post;
    if (!removedAt && !duplicateAt) {
      points += post.points;
      if (points >= 1) keptAt ??= post.publishedAt;
    }
    if (!removedAt && (!duplicateAt || late(duplicateAt))) {
      withLateFlags += post.points;
      if (duplicateAt && (!lateFlagAt || duplicateAt > lateFlagAt)) lateFlagAt = duplicateAt;
    }
    if ((!removedAt || late(removedAt)) && (!duplicateAt || late(duplicateAt)))
      withLateChanges += post.points;
  }
  const flagged = points < 1 && withLateFlags >= 1;
  return {
    points,
    keptAt,
    lateFlagAt: flagged ? lateFlagAt : null,
    undoneByModeration: points < 1 && !flagged && withLateChanges >= 1,
  };
}

/**
 * The whole streak, worked out from source records. Asking twice, or later, or after a restart
 * gives the same answer, because nothing here depends on what was calculated before.
 */
export function computeStreak(source: StreakSource, now: Date): Streak {
  const sorted: StreakSource = {
    ...source,
    changes: [...source.changes].sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime()),
  };
  const posts = source.posts
    .filter((post) => post.points > 0 && post.publishedAt <= now)
    .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
  const first = firstPostAt(source, now);
  const allSpans = first ? spans(sorted, first, now) : [];
  const usedMonths = new Set<string>();

  const windows: StreakWindow[] = [];
  let run = 0;
  let runFirstDay: LocalDay | null = null;
  let runLastDay: LocalDay | null = null;
  let runIsIronclad = true;
  let longest = 0;
  /** The number shown while a shield could still save the streak. */
  let frozen: number | null = null;
  let ironcladAt: Date | null = null;
  let ironcladDue: Date | null = null;
  let next = 0;

  for (const span of allSpans) {
    const inside: StreakPost[] = [];
    while (next < posts.length && posts[next]!.publishedAt < span.closesAt)
      inside.push(posts[next++]!);
    const { points, keptAt, undoneByModeration, lateFlagAt } = tally(inside, span.closesAt);
    const month = monthOf(span.lastDay);
    let state: WindowState;
    let shieldDeadline: Date | null = null;

    if (points >= 1) state = 'kept';
    else if (now < span.closesAt) state = 'open';
    else if (source.shieldedCloses.some((at) => at > span.opensAt && at <= span.closesAt))
      state = 'shielded';
    else {
      const deadline = new Date((lateFlagAt ?? span.closesAt).getTime() + SHIELD_PERIOD_MS);
      const canSave = run >= 1 && !undoneByModeration && !usedMonths.has(month) && now < deadline;
      state = canSave ? 'at_risk' : 'missed';
      if (canSave) shieldDeadline = deadline;
    }

    if (state === 'kept') {
      run += 1;
      runFirstDay ??= span.firstDay;
      runLastDay = span.lastDay;
      if (span.days > IRONCLAD_MAX_CADENCE) runIsIronclad = false;
      if (frozen === null) {
        longest = Math.max(longest, run);
        const goal = addDays(runFirstDay, IRONCLAD_DAYS - 1);
        if (!ironcladAt && runIsIronclad && span.lastDay >= goal) {
          const reached = startOfLocalDay(goal, span.timeZone);
          const at = keptAt! > reached ? keptAt! : reached;
          if (at <= now) ironcladAt = at;
          else ironcladDue = at;
        }
      }
    } else if (state === 'shielded') {
      usedMonths.add(month);
      runIsIronclad = false;
    } else if (state === 'at_risk') {
      // Later windows are judged as if this one will be saved, but the number waits for it.
      frozen ??= run;
      usedMonths.add(month);
      runIsIronclad = false;
    } else if (state === 'missed') {
      // The streak is gone, so a shield on an earlier window could no longer save anything.
      for (const window of windows) {
        if (window.state !== 'at_risk') continue;
        window.state = 'missed';
        window.shieldDeadline = null;
        usedMonths.delete(monthOf(window.lastDay));
      }
      run = 0;
      runFirstDay = null;
      runLastDay = null;
      runIsIronclad = true;
      frozen = null;
    }
    windows.push({ ...span, state, points, shieldDeadline });
  }

  const last = windows.at(-1);
  const moments = [
    last?.closesAt,
    ironcladDue,
    ...windows.map((window) => window.shieldDeadline),
  ].filter((moment): moment is Date => Boolean(moment && moment > now));
  const today = last ? localDay(now, last.timeZone) : null;
  return {
    current: frozen ?? run,
    longest,
    windows,
    atRisk: frozen === null ? null : (windows.find((window) => window.state === 'at_risk') ?? null),
    shieldsUsed: windows.filter((window) => window.state === 'shielded').length,
    monthsActive: last && today ? monthsSince(windows[0]!.firstDay, today) : 0,
    ironcladAt,
    firstDay: runFirstDay,
    lastDay: runLastDay,
    changes: first ? visibleChanges(sorted, first, allSpans) : [],
    nextChangeAt:
      moments.length > 0 ? new Date(Math.min(...moments.map((moment) => moment.getTime()))) : null,
    daysCovered:
      runFirstDay && runLastDay && today
        ? daysCovered(runFirstDay, runLastDay < today ? runLastDay : today)
        : 0,
  };
}
