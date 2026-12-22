import { DAY_MS, HOUR_MS } from './duration';

/** plan.md section 6. Kept in configuration, so it can be tuned without an app release. */
export interface RankingConfig {
  weights: {
    freshness: number;
    consistency: number;
    thesis: number;
    completion: number;
    exploration: number;
  };
  /** Freshness halves after this many hours. */
  freshnessHalfLifeHours: number;
  /** One slot in this many is kept for new startups. */
  newStartupEvery: number;
  newStartupDays: number;
  /** The same startup is not shown again within this many reels. */
  gap: number;
}
export const DEFAULT_RANKING: RankingConfig = {
  weights: { freshness: 0.35, consistency: 0.25, thesis: 0.2, completion: 0.1, exploration: 0.1 },
  freshnessHalfLifeHours: 48,
  newStartupEvery: 5,
  newStartupDays: 30,
  gap: 10,
};

/** Only these facts can affect ranking. Money raised, valuation and payment have no way in. */
export interface Candidate {
  postId: string;
  startupId: string;
  publishedAt: Date;
  /** Calendar days covered by the current streak, not the number of windows. */
  streakDays: number;
  sector: string;
  stage: string;
  views: number;
  completions: number;
  /** When the startup published its first post. */
  firstPostAt: Date;
  /** This person has watched it before. New reels always come first. */
  seen?: boolean;
}
export interface Thesis {
  sectors: string[];
  stages: string[];
}

export function freshness(publishedAt: Date, now: Date, halfLifeHours: number): number {
  const hours = Math.max(0, now.getTime() - publishedAt.getTime()) / HOUR_MS;
  return 0.5 ** (hours / halfLifeHours);
}
/** Log scale capped at 365 days, so the first weeks matter most and nobody runs away. */
export function consistency(days: number): number {
  return Math.log1p(Math.min(Math.max(days, 0), 365)) / Math.log1p(365);
}
/** An empty thesis is neutral, so a new investor is not shown a worse feed. */
export function thesisMatch(
  candidate: Pick<Candidate, 'sector' | 'stage'>,
  thesis: Thesis,
): number {
  const part = (wanted: string[], value: string): number =>
    wanted.length === 0 ? 0.5 : wanted.includes(value) ? 1 : 0;
  return 0.7 * part(thesis.sectors, candidate.sector) + 0.3 * part(thesis.stages, candidate.stage);
}
/** Starts at one half and moves only as views arrive, so one early skip does not bury a post. */
export function completion(views: number, completions: number): number {
  return (completions + 5) / (views + 10);
}

/** A steady value from 0 to 1 for one person, one post and one feed session. */
export function exploration(seed: string, postId: string): number {
  let hash = 0x811c9dc5;
  for (const char of `${seed}:${postId}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x45d9f3b);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0xffffffff;
}

export function score(
  candidate: Candidate,
  context: { thesis: Thesis; now: Date; seed: string; config?: RankingConfig },
): number {
  const { thesis, now, seed, config = DEFAULT_RANKING } = context;
  const { weights } = config;
  return (
    weights.freshness * freshness(candidate.publishedAt, now, config.freshnessHalfLifeHours) +
    weights.consistency * consistency(candidate.streakDays) +
    weights.thesis * thesisMatch(candidate, thesis) +
    weights.completion * completion(candidate.views, candidate.completions) +
    weights.exploration * exploration(seed, candidate.postId)
  );
}

export const isNewStartup = (
  firstPostAt: Date,
  now: Date,
  days = DEFAULT_RANKING.newStartupDays,
): boolean => now.getTime() - firstPostAt.getTime() < days * DAY_MS;

/**
 * Best first, with every fifth slot kept for a new startup and no startup twice within 10 reels.
 * The gap is never broken: with too few startups the feed simply ends sooner. Reels this person has
 * already watched come after all new ones.
 */
export function rankFeed(
  candidates: Candidate[],
  context: { thesis: Thesis; now: Date; seed: string; config?: RankingConfig; limit: number },
): Candidate[] {
  const { now, limit, config = DEFAULT_RANKING } = context;
  const queue = candidates
    .map((candidate) => ({
      candidate,
      score: score(candidate, context),
      fresh: isNewStartup(candidate.firstPostAt, now, config.newStartupDays),
    }))
    .sort(
      (a, b) =>
        Number(a.candidate.seen ?? false) - Number(b.candidate.seen ?? false) ||
        b.score - a.score ||
        (a.candidate.postId < b.candidate.postId ? -1 : 1),
    );
  const taken = new Array<boolean>(queue.length).fill(false);
  const lastSlot = new Map<string, number>();
  const result: Candidate[] = [];

  const find = (slot: number, onlyNew: boolean): number =>
    queue.findIndex(({ candidate, fresh }, index) => {
      if (taken[index] || (onlyNew && !fresh)) return false;
      const last = lastSlot.get(candidate.startupId);
      return last === undefined || slot - last > config.gap;
    });

  while (result.length < limit) {
    const slot = result.length;
    const reserved = slot % config.newStartupEvery === config.newStartupEvery - 1;
    let index = reserved ? find(slot, true) : -1;
    if (index < 0) index = find(slot, false);
    if (index < 0) break;
    taken[index] = true;
    const { candidate } = queue[index]!;
    lastSlot.set(candidate.startupId, slot);
    result.push(candidate);
  }
  return result;
}

/** Photos, text and metrics cards count as completed after this long on screen. */
export const STILL_COMPLETED_MS = 3_000;
/** Most of a video. Few people stay for the very last frame. */
export const VIDEO_COMPLETED_SHARE = 0.9;
/** `durationSeconds` is null for posts that do not play. */
export const isCompleted = (watchedMs: number, durationSeconds: number | null): boolean =>
  watchedMs >=
  (durationSeconds === null ? STILL_COMPLETED_MS : durationSeconds * 1000 * VIDEO_COMPLETED_SHARE);

/** Later pages leave out what was swiped away since the first one, so the gap is checked again. */
export function nextReels<Item extends { postId: string; startupId: string }>(
  ranked: readonly Item[],
  from: { index: number; recent: readonly string[] },
  options: { take: number; gap: number; allowed: (item: Item) => boolean },
): { items: Item[]; index: number; recent: string[] } {
  const items: Item[] = [];
  let recent = [...from.recent];
  let index = from.index;
  for (; index < ranked.length && items.length < options.take; index += 1) {
    const item = ranked[index]!;
    if (!options.allowed(item) || recent.includes(item.startupId)) continue;
    items.push(item);
    recent = [...recent, item.startupId].slice(-options.gap);
  }
  return { items, index, recent };
}
