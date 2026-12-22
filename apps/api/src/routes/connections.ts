import {
  expressInterestSchema,
  idSchema,
  type Cooldown,
  type Interest,
  type Match,
  type StartupSummary,
} from '@investinder/contracts';
import {
  applyInterestAction,
  canExpressInterest,
  effectiveStatus,
  interestExpiresAt,
  recordPass,
  retryAt,
  type InterestAction,
} from '@investinder/core';
import type { Prisma } from '@investinder/db';
import { readStreak } from '@investinder/server';
import type { FastifyInstance } from 'fastify';
import { toInvestorProfile, type AccountRecord } from '../accounts';
import { HttpError } from '../errors';
import { postView, withMedia } from '../post-view';
import { interestRecord, loadRelations, startupSummaries, type PassRow } from '../relations';
import type { Services } from '../services';
import { parse } from '../validate';

type Tx = Prisma.TransactionClient;
const investorInclude = {
  include: { user: { select: { name: true } }, pastInvestments: { orderBy: { year: 'desc' } } },
} satisfies Prisma.InvestorProfileDefaultArgs;
const full = { investor: investorInclude, match: true } satisfies Prisma.InterestInclude;
type FullInterest = Prisma.InterestGetPayload<{ include: typeof full }>;

/** Everything one investor does to one startup happens one after the other. */
const lockPair = (tx: Tx, userId: string, startupId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${userId}:${startupId}`}, 1))`;

export function connectionRoutes(app: FastifyInstance, services: Services): void {
  const { db, now, storage } = services;

  async function activeStartup(id: string) {
    const startup = idSchema.safeParse(id).success
      ? await db.startup.findUnique({ where: { id } })
      : null;
    if (startup?.status !== 'active') throw new HttpError(404, 'not_found');
    return startup;
  }

  app.put<{ Params: { id: string } }>(
    '/startups/:id/follow',
    { config: { access: 'investor' } },
    async (request, reply) => {
      const { id: startupId } = await activeStartup(request.params.id);
      await db.follow.createMany({
        data: [{ userId: request.account.id, startupId, createdAt: now() }],
        skipDuplicates: true,
      });
      return reply.code(204).send();
    },
  );
  app.delete<{ Params: { id: string } }>(
    '/startups/:id/follow',
    { config: { access: 'investor' } },
    async (request, reply) => {
      const { id } = request.params;
      if (idSchema.safeParse(id).success)
        await db.follow.deleteMany({ where: { userId: request.account.id, startupId: id } });
      return reply.code(204).send();
    },
  );

  const cooldownView = (pass: PassRow, startup: StartupSummary): Cooldown => ({
    startup,
    passCount: pass.count,
    passedAt: pass.lastPassedAt.toISOString(),
    hiddenUntil: pass.hiddenUntil.toISOString(),
  });

  app.post<{ Params: { id: string } }>(
    '/startups/:id/pass',
    { config: { access: 'investor' } },
    async (request): Promise<Cooldown> => {
      const { account } = request;
      const startup = await activeStartup(request.params.id);
      const at = now();
      const pass = await db.$transaction(async (tx) => {
        await lockPair(tx, account.id, startup.id);
        const before = (await loadRelations(tx, account, [startup.id])).passes.get(startup.id);
        const next = recordPass(before ?? null, at);
        // Sent twice, or passed again during the cooldown: nothing changes.
        if (before && next.lastPassedAt.getTime() === before.lastPassedAt.getTime()) return before;
        const { streak } = await readStreak(tx, startup, at);
        const row = {
          startupId: startup.id,
          count: next.count,
          hiddenUntil: next.hiddenUntil,
          streakThen: streak.current,
        };
        await tx.pass.create({ data: { ...row, userId: account.id, passedAt: at } });
        return { ...row, lastPassedAt: at };
      });
      return cooldownView(pass, (await startupSummaries(db, [startup.id], at)).get(startup.id)!);
    },
  );

  app.get(
    '/cooldowns',
    { config: { access: 'investor' } },
    async (request): Promise<Cooldown[]> => {
      const at = now();
      const { passes } = await loadRelations(db, request.account);
      const running = [...passes.values()]
        .filter((pass) => at < pass.hiddenUntil)
        .sort((a, b) => a.hiddenUntil.getTime() - b.hiddenUntil.getTime());
      const summaries = await startupSummaries(
        db,
        running.map((pass) => pass.startupId),
        at,
      );
      return running.map((pass) => cooldownView(pass, summaries.get(pass.startupId)!));
    },
  );

  async function interestViews(rows: FullInterest[]): Promise<Interest[]> {
    const at = now();
    const startups = await startupSummaries(
      db,
      rows.map((row) => row.startupId),
      at,
    );
    const posts = await db.post.findMany({
      where: { id: { in: rows.map((row) => row.postId) }, status: 'published' },
      include: withMedia,
    });
    const byId = new Map(posts.map((post) => [post.id, post]));
    return rows.map((row) => {
      const record = interestRecord(row);
      const post = byId.get(row.postId);
      return {
        id: row.id,
        status: effectiveStatus(record, at),
        createdAt: row.createdAt.toISOString(),
        expiresAt: interestExpiresAt(row.createdAt).toISOString(),
        respondedAt: row.respondedAt?.toISOString() ?? null,
        retryAt: retryAt(record)?.toISOString() ?? null,
        startup: startups.get(row.startupId)!,
        investor: toInvestorProfile(row.investor, row.investor.user.name),
        triggerPost: post ? postView(post, storage, false) : null,
        matchId: row.match && !row.match.closedAt ? row.match.id : null,
      };
    });
  }
  const oneInterest = async (id: string): Promise<Interest> => {
    const row = await db.interest.findUniqueOrThrow({ where: { id }, include: full });
    return (await interestViews([row]))[0]!;
  };

  app.post<{ Params: { id: string } }>(
    '/startups/:id/interest',
    { config: { access: 'investor' } },
    async (request, reply): Promise<Interest> => {
      const { account } = request;
      const { postId } = parse(expressInterestSchema, request.body);
      const startup = await activeStartup(request.params.id);
      const at = now();
      const { id, created } = await db.$transaction(async (tx) => {
        await lockPair(tx, account.id, startup.id);
        const investor = await tx.investorProfile.findUniqueOrThrow({
          where: { userId: account.id },
        });
        const latest = (await loadRelations(tx, account, [startup.id])).interests.get(startup.id);
        const decision = canExpressInterest({
          verified: investor.verification === 'verified',
          latest: latest ? interestRecord(latest) : null,
          now: at,
        });
        if (!decision.ok) {
          // The same swipe sent twice finds the first one.
          if (decision.reason === 'already_pending') return { id: latest!.id, created: false };
          if (decision.reason === 'not_verified') throw new HttpError(403, 'not_verified');
          throw new HttpError(409, decision.reason, decision.retryAt);
        }
        const post = await tx.post.findUnique({ where: { id: postId } });
        if (post?.startupId !== startup.id || post.status !== 'published')
          throw new HttpError(404, 'not_found');
        if (latest?.status === 'pending')
          await tx.interest.update({ where: { id: latest.id }, data: { status: 'expired' } });
        const row = await tx.interest.create({
          data: { investorId: investor.id, startupId: startup.id, postId, createdAt: at },
        });
        // Interest resets the pass count. The rows stay for the startup's totals.
        await tx.pass.updateMany({
          where: { userId: account.id, startupId: startup.id, clearedAt: null },
          data: { clearedAt: at },
        });
        return { id: row.id, created: true };
      });
      if (created) reply.code(201);
      return oneInterest(id);
    },
  );

  app.get('/interests', { config: { access: 'member' } }, async (request): Promise<Interest[]> => {
    const { account } = request;
    const where = account.investor
      ? { investorId: account.investor.id }
      : account.startup
        ? { startupId: account.startup.id }
        : null;
    if (!where) throw new HttpError(403, 'startup_or_investor_only');
    const rows = await db.interest.findMany({
      where,
      include: full,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return interestViews(rows);
  });

  /** Answers one interest. Safe to send twice, and only the side it belongs to can. */
  async function answer(account: AccountRecord, id: string, action: InterestAction) {
    const at = now();
    const missing = () => new HttpError(404, 'not_found');
    if (!idSchema.safeParse(id).success) throw missing();
    await db.$transaction(async (tx) => {
      // The row lock makes an accept and a withdrawal at the same moment wait for each other.
      await tx.$queryRaw`SELECT id FROM interests WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.interest.findUnique({ where: { id }, include: { match: true } });
      const mine =
        action === 'withdraw'
          ? row?.investorId === account.investor?.id
          : row?.startupId === account.startup?.id;
      if (!row || !mine) throw missing();
      const status = applyInterestAction(interestRecord(row), action, at);
      if (!status) throw new HttpError(409, effectiveStatus(interestRecord(row), at));
      if (status === row.status) return;
      await tx.interest.update({ where: { id }, data: { status, respondedAt: at } });
      if (status !== 'accepted') return;
      const { investorId, startupId } = row;
      await tx.match.create({ data: { interestId: id, investorId, startupId, createdAt: at } });
    });
    return oneInterest(id);
  }
  for (const action of ['accept', 'decline', 'withdraw'] as const) {
    app.post<{ Params: { id: string } }>(
      `/interests/:id/${action}`,
      { config: { access: action === 'withdraw' ? 'investor' : 'startup' } },
      (request) => answer(request.account, request.params.id, action),
    );
  }

  app.get('/matches', { config: { access: 'member' } }, async (request): Promise<Match[]> => {
    const { account } = request;
    const where = account.investor
      ? { investorId: account.investor.id }
      : account.startup
        ? { startupId: account.startup.id }
        : null;
    if (!where) throw new HttpError(403, 'startup_or_investor_only');
    const rows = await db.match.findMany({
      where: { ...where, closedAt: null },
      include: { investor: investorInclude },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const startups = await startupSummaries(
      db,
      rows.map((row) => row.startupId),
      now(),
    );
    return rows.map((row) => ({
      id: row.id,
      status: 'active',
      createdAt: row.createdAt.toISOString(),
      startup: startups.get(row.startupId)!,
      investor: toInvestorProfile(row.investor, row.investor.user.name),
      // Chat arrives in Phase 6.
      lastMessage: null,
      unread: 0,
    }));
  });
}
