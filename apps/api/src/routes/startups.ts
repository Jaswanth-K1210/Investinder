import {
  createStartupSchema,
  updateStartupSchema,
  type StartupProfile,
} from '@investinder/contracts';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';
import { assertOwnStartup } from '../permissions';
import type { Services } from '../services';
import { freeSlug } from '../slug';
import { startupProfile } from '../startup-view';
import { parse } from '../validate';

export function startupRoutes(app: FastifyInstance, services: Services): void {
  const { db, now } = services;

  app.post(
    '/startups',
    { config: { access: 'signed_in' } },
    async (request, reply): Promise<StartupProfile> => {
      const { account } = request;
      const input = parse(createStartupSchema, request.body);
      if (account.missing.some((step) => step === 'age' || step === 'consent'))
        throw new HttpError(403, 'finish_sign_up');
      if (account.role !== 'startup') throw new HttpError(403, 'startup_only');
      if (account.startup) throw new HttpError(409, 'startup_exists');
      const startup = await db
        .$transaction(async (tx) => {
          const created = await tx.startup.create({
            data: {
              ...input,
              slug: await freeSlug(tx, input.name),
              createdAt: now(),
              streak: { create: { cadenceDays: input.cadenceDays } },
              members: { create: { userId: account.id, role: 'owner' } },
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: account.id,
              action: 'startup.created',
              targetType: 'startup',
              targetId: created.id,
            },
          });
          return created;
        })
        .catch((error: { code?: string }) => {
          // A double tap: the second request finds the membership already there.
          if (error.code === 'P2002') throw new HttpError(409, 'startup_exists');
          throw error;
        });
      reply.code(201);
      return startupProfile(db, startup, now());
    },
  );

  app.patch<{ Params: { id: string } }>(
    '/startups/:id',
    { config: { access: 'startup_owner' } },
    async (request) => {
      assertOwnStartup(request.account, request.params.id);
      const { hidden, ...fields } = parse(updateStartupSchema, request.body);
      const current = await db.startup.findUniqueOrThrow({ where: { id: request.params.id } });
      if (current.status === 'suspended') throw new HttpError(403, 'suspended');
      const startup = await db.startup.update({
        where: { id: current.id },
        data: {
          ...fields,
          ...(hidden === undefined ? {} : { status: hidden ? 'hidden' : 'active' }),
        },
      });
      return startupProfile(db, startup, now());
    },
  );

  app.get<{ Params: { slug: string } }>(
    '/startups/:slug',
    { config: { access: 'public' } },
    async (request) => {
      const startup = await db.startup.findUnique({ where: { slug: request.params.slug } });
      const own = startup !== null && request.actor?.startup?.id === startup.id;
      if (!startup || (startup.status !== 'active' && !own)) throw new HttpError(404, 'not_found');
      return startupProfile(db, startup, now(), request.actor);
    },
  );
}
