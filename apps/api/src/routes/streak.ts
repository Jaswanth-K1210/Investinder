import { changeCadenceSchema, useShieldSchema, type StreakControls } from '@investinder/contracts';
import { cadenceChangeAllowedAt, shieldAvailable } from '@investinder/core/streak';
import { changeCadence, readStreak, useShield } from '@investinder/server';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';
import type { Services } from '../services';
import { parse } from '../validate';

export function streakRoutes(app: FastifyInstance, services: Services): void {
  const { db, now } = services;

  /** What only the team sees: the buttons they have, and until when. */
  async function controls(startupId: string): Promise<StreakControls> {
    const startup = await db.startup.findUniqueOrThrow({ where: { id: startupId } });
    const { streak, source, chosen } = await readStreak(db, startup, now());
    const allowedAt = cadenceChangeAllowedAt(source.changes);
    return {
      shieldAvailable: shieldAvailable(streak),
      atRiskWindow: streak.atRisk && {
        firstDay: streak.atRisk.firstDay,
        lastDay: streak.atRisk.lastDay,
        closedAt: streak.atRisk.closesAt.toISOString(),
      },
      shieldDeadline: streak.atRisk?.shieldDeadline?.toISOString() ?? null,
      cadenceChangeAllowedAt: allowedAt && allowedAt > now() ? allowedAt.toISOString() : null,
      chosen: { cadenceDays: chosen.days, timeZone: chosen.timeZone },
    };
  }

  app.get('/me/streak', { config: { access: 'startup' } }, (request) =>
    controls(request.account.startup!.id),
  );

  app.post('/me/streak/shield', { config: { access: 'startup' } }, async (request) => {
    const { closedAt } = parse(useShieldSchema, request.body);
    const startupId = request.account.startup!.id;
    if ((await useShield(services, startupId, new Date(closedAt))) !== 'used')
      throw new HttpError(409, 'nothing_at_risk');
    return controls(startupId);
  });

  app.post('/me/streak/cadence', { config: { access: 'startup' } }, async (request) => {
    const { cadenceDays, timeZone } = parse(changeCadenceSchema, request.body);
    const startupId = request.account.startup!.id;
    const { refused, allowedAt } = await changeCadence(services, startupId, {
      days: cadenceDays,
      timeZone,
    });
    if (refused === 'too_soon') throw new HttpError(409, 'too_soon', allowedAt);
    if (refused) throw new HttpError(409, refused);
    return controls(startupId);
  });
}
