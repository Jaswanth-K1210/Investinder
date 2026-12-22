import { viewEventsSchema, type Page, type Reel, type SinceLastSeen } from '@investinder/contracts';
import { isCompleted, nextReels, rankFeed, type Candidate } from '@investinder/core';
import { daysCovered, localDay } from '@investinder/core/streak';
import { Prisma } from '@investinder/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AccountRecord } from '../accounts';
import { readCursor, writeCursor } from '../cursor';
import { HttpError } from '../errors';
import { postView, withMedia, type PostRow } from '../post-view';
import {
  blockedFromDiscover,
  hiddenByPass,
  loadRelations,
  relationshipTo,
  startupSummaries,
  type Relations,
} from '../relations';
import type { Services } from '../services';
import { parse } from '../validate';

const PAGE_SIZE = 10;
/** Enough for a long session. After that the app asks for a new list. */
const SESSION_SIZE = 200;
/** The gap rule rarely lets more than this many of one startup into a session. */
const POSTS_PER_STARTUP = 3;

const discoverCursor = z.object({
  id: z.uuid(),
  index: z.number().int().min(0).max(SESSION_SIZE),
  recent: z.array(z.uuid()).max(100),
});

interface CandidateRow {
  startup_id: string;
  sector: string;
  stage: string;
  time_zone: string;
  first_day: string | null;
  last_day: string | null;
  post_id: string;
  published_at: Date;
  views: number;
  completions: number;
  first_post_at: Date;
  seen: boolean;
}

export function feedRoutes(app: FastifyInstance, services: Services): void {
  const { db, now, storage, config } = services;
  const { ranking } = config;

  function assertOpen(): void {
    // plan.md section 9: off in production until the lawyer has answered.
    if (!config.investorFeedOpen) throw new HttpError(403, 'feed_closed');
  }

  async function reelsFor(posts: PostRow[], relations: Relations): Promise<Reel[]> {
    const at = now();
    const summaries = await startupSummaries(
      db,
      posts.map((post) => post.startupId),
      at,
    );
    const reels: Reel[] = [];
    for (const post of posts) {
      const startup = summaries.get(post.startupId)!;
      const pass = relations.passes.get(post.startupId);
      let sinceLastSeen: SinceLastSeen | null = null;
      if (pass) {
        const newPosts = await db.post.count({
          where: {
            startupId: post.startupId,
            status: 'published',
            publishedAt: { gt: pass.lastPassedAt },
          },
        });
        const { streakThen } = pass;
        if (newPosts > 0)
          sinceLastSeen = { newPosts, streakThen, streakNow: startup.streak.current };
      }
      reels.push({
        post: postView(post, storage, false),
        startup,
        relationship: relationshipTo(relations, post.startupId, at),
        sinceLastSeen,
      });
    }
    return reels;
  }

  /** The newest live posts of every startup this investor may be shown. */
  async function candidates(account: AccountRecord, relations: Relations): Promise<Candidate[]> {
    const at = now();
    const blocked = [...blockedFromDiscover(relations, at)];
    const rows = await db.$queryRaw<CandidateRow[]>`
      SELECT s.id AS startup_id, s.sector, s.stage::text AS stage, s.time_zone,
        k.first_day, k.last_day, p.id AS post_id, p.published_at, p.views, p.completions,
        f.first_post_at, seen.post_id IS NOT NULL AS seen
      FROM startups s
      JOIN streaks k ON k.startup_id = s.id
      CROSS JOIN LATERAL (
        SELECT id, published_at, views, completions FROM posts
        WHERE startup_id = s.id AND status = 'published' AND published_at <= ${at}
        ORDER BY published_at DESC, id DESC LIMIT ${POSTS_PER_STARTUP}
      ) p
      CROSS JOIN LATERAL (
        SELECT published_at AS first_post_at FROM posts
        WHERE startup_id = s.id AND published_at IS NOT NULL
        ORDER BY published_at LIMIT 1
      ) f
      LEFT JOIN seen_posts seen ON seen.post_id = p.id AND seen.user_id = ${account.id}::uuid
      WHERE s.status = 'active'
        ${blocked.length > 0 ? Prisma.sql`AND s.id <> ALL(${blocked}::uuid[])` : Prisma.empty}
      ORDER BY s.id, p.published_at DESC, p.id DESC`;
    const result: Candidate[] = [];
    let previous = '';
    for (const row of rows) {
      const newest = row.startup_id !== previous;
      previous = row.startup_id;
      if (relations.passes.has(row.startup_id)) {
        // Back after a cooldown: only if there is something new, and with the newest reel.
        if (!newest || hiddenByPass(relations, row.startup_id, row.published_at, at)) continue;
      }
      const today = localDay(at, row.time_zone);
      const { first_day: first, last_day: last } = row;
      result.push({
        postId: row.post_id,
        startupId: row.startup_id,
        publishedAt: row.published_at,
        streakDays: first && last ? daysCovered(first, last < today ? last : today) : 0,
        sector: row.sector,
        stage: row.stage,
        views: row.views,
        completions: row.completions,
        firstPostAt: row.first_post_at,
        seen: row.seen,
      });
    }
    return result;
  }

  /** The list this cursor belongs to, or a new one if there is none or it is gone. */
  async function openSession(account: AccountRecord, relations: Relations, cursor?: string) {
    const start = { index: 0, recent: [] as string[] };
    if (cursor) {
      const from = readJson(cursor);
      const session = await db.feedSession.findUnique({ where: { id: from.id } });
      if (session?.userId === account.id) return { session, from };
    }
    const ranked = rankFeed(await candidates(account, relations), {
      thesis: account.investor!,
      now: now(),
      seed: `${account.id}:${now().getTime()}`,
      config: ranking,
      limit: SESSION_SIZE,
    });
    const session = await db.feedSession.create({
      data: {
        userId: account.id,
        postIds: ranked.map((item) => item.postId),
        startupIds: ranked.map((item) => item.startupId),
        createdAt: now(),
      },
    });
    return { session, from: start };
  }
  function readJson(cursor: string) {
    try {
      return discoverCursor.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    } catch {
      throw new HttpError(400, 'invalid:cursor');
    }
  }

  app.get<{ Querystring: { cursor?: string } }>(
    '/feed/discover',
    { config: { access: 'investor' } },
    async (request): Promise<Page<Reel>> => {
      assertOpen();
      const { account } = request;
      const relations = await loadRelations(db, account);
      const { session, from } = await openSession(account, relations, request.query.cursor);
      const blocked = blockedFromDiscover(relations, now());
      const ranked = session.postIds.map((postId, i) => ({
        postId,
        startupId: session.startupIds[i]!,
      }));

      const posts: PostRow[] = [];
      let place = from;
      // Posts that were deleted meanwhile leave holes, so look on until the page is full.
      while (posts.length < PAGE_SIZE && place.index < ranked.length) {
        const next = nextReels(ranked, place, {
          take: PAGE_SIZE - posts.length,
          gap: ranking.gap,
          allowed: ({ startupId }) => !blocked.has(startupId),
        });
        const rows = await db.post.findMany({
          where: {
            id: { in: next.items.map((item) => item.postId) },
            status: 'published',
            startup: { status: 'active' },
          },
          include: withMedia,
        });
        const byId = new Map(rows.map((row) => [row.id, row]));
        posts.push(...next.items.flatMap((item) => byId.get(item.postId) ?? []));
        place = { index: next.index, recent: next.recent };
      }
      const more = place.index < ranked.length;
      return {
        items: await reelsFor(posts, relations),
        nextCursor: more
          ? Buffer.from(
              JSON.stringify({ id: session.id, index: place.index, recent: place.recent }),
            ).toString('base64url')
          : null,
      };
    },
  );

  app.get<{ Querystring: { cursor?: string } }>(
    '/feed/following',
    { config: { access: 'investor' } },
    async (request): Promise<Page<Reel>> => {
      assertOpen();
      const { account } = request;
      const after = readCursor(request.query.cursor);
      // A cooldown never hides anything here.
      const rows = await db.post.findMany({
        where: {
          status: 'published',
          startup: { status: 'active', follows: { some: { userId: account.id } } },
          ...(after
            ? {
                OR: [
                  { publishedAt: { lt: after.at } },
                  { publishedAt: after.at, id: { lt: after.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
        include: withMedia,
      });
      const page = rows.slice(0, PAGE_SIZE);
      const last = rows.length > PAGE_SIZE ? page.at(-1)! : null;
      const relations = await loadRelations(
        db,
        account,
        page.map((post) => post.startupId),
      );
      return {
        items: await reelsFor(page, relations),
        nextCursor: last ? writeCursor(last.publishedAt!, last.id) : null,
      };
    },
  );

  app.post('/events/views', { config: { access: 'investor' } }, async (request, reply) => {
    const { events } = parse(viewEventsSchema, request.body);
    const userId = request.account.id;
    const at = now();
    const postIds = events.flatMap((event) => ('postId' in event ? [event.postId] : []));
    const posts = new Map(
      (
        await db.post.findMany({
          where: { id: { in: postIds }, status: 'published' },
          include: {
            media: { select: { durationMs: true }, orderBy: { position: 'asc' }, take: 1 },
          },
        })
      ).map((post) => [post.id, post]),
    );
    const visited = events.flatMap((event) => ('startupId' in event ? [event.startupId] : []));
    const startups = new Set(
      (await db.startup.findMany({ where: { id: { in: visited } }, select: { id: true } })).map(
        (startup) => startup.id,
      ),
    );
    type Seen = Omit<Prisma.ViewEventCreateManyInput, 'userId' | 'createdAt'>;
    const data = events.flatMap((event): Seen[] => {
      if ('startupId' in event) {
        if (!startups.has(event.startupId)) return [];
        const { id, startupId } = event;
        return [{ id, startupId, source: 'profile', watchedMs: 0, completed: false }];
      }
      const post = posts.get(event.postId);
      if (!post) return []; // Deleted while it was being watched.
      const { id, postId, source, watchedMs } = event;
      const { format } = post;
      const plays = format === 'video' || format === 'screen_recording';
      const seconds = plays ? (post.media[0]?.durationMs ?? 0) / 1000 : null;
      // The app reports how long. Whether that is all of it is decided here.
      const completed = isCompleted(watchedMs, seconds);
      return [{ id, postId, startupId: post.startupId, source, watchedMs, completed }];
    });
    await db.$transaction(async (tx) => {
      const added = await tx.viewEvent.createManyAndReturn({
        data: data.map((event) => ({ ...event, userId, createdAt: at })),
        skipDuplicates: true,
        select: { postId: true, completed: true },
      });
      const seen = new Map<string, boolean>();
      for (const { postId, completed } of added)
        if (postId) seen.set(postId, completed || (seen.get(postId) ?? false));
      // Always in the same order, so that two batches cannot wait for each other.
      for (const [postId, completed] of [...seen].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const [change] = await tx.$queryRaw<{ first: boolean }[]>`
          INSERT INTO seen_posts (user_id, post_id, completed, seen_at)
          VALUES (${userId}::uuid, ${postId}::uuid, ${completed}, ${at})
          ON CONFLICT (user_id, post_id) DO UPDATE SET completed = true
          WHERE NOT seen_posts.completed AND EXCLUDED.completed
          RETURNING xmax = 0 AS first`;
        if (!change) continue;
        // Counted once for each person, however often they watch it.
        await tx.$executeRaw`
          UPDATE posts SET views = views + ${change.first ? 1 : 0},
            completions = completions + ${completed ? 1 : 0}
          WHERE id = ${postId}::uuid`;
      }
    });
    return reply.code(204).send();
  });
}
