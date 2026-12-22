import { updateAccountSchema } from '@investinder/contracts';
import type { FastifyInstance } from 'fastify';
import { loadAccount, publicAccount } from '../accounts';
import { isAdult } from '../age';
import { deleteAccount } from '../delete-account';
import { HttpError } from '../errors';
import type { Services } from '../services';
import { parse } from '../validate';

export function meRoutes(app: FastifyInstance, services: Services): void {
  const { db, config, now } = services;

  app.get('/me', { config: { access: 'signed_in' } }, async (request) =>
    publicAccount(request.account),
  );

  app.patch('/me', { config: { access: 'signed_in' } }, async (request) => {
    const { account } = request;
    const change = parse(updateAccountSchema, request.body);

    if (change.birthDate && !isAdult(change.birthDate, now()))
      throw new HttpError(403, 'adults_only');
    if (change.country && !config.signUpCountries.includes(change.country)) {
      throw new HttpError(403, 'country_not_open');
    }
    // The country is asked with the age check, so neither can be skipped.
    if (change.birthDate && !change.country) throw new HttpError(400, 'invalid:country');
    if (change.role && account.role && change.role !== account.role)
      throw new HttpError(409, 'role_already_chosen');
    for (const consent of change.consents ?? []) {
      if (consent.version !== config.consentVersion) throw new HttpError(409, 'consent_outdated');
    }

    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: account.id },
        data: {
          ...(change.name ? { name: change.name } : {}),
          ...(change.role ? { role: change.role } : {}),
          ...(change.birthDate ? { adultConfirmedAt: now(), country: change.country! } : {}),
        },
      });
      if (change.consents) {
        await tx.consent.createMany({
          data: change.consents.map((consent) => ({
            ...consent,
            userId: account.id,
            acceptedAt: now(),
          })),
          skipDuplicates: true,
        });
      }
    });
    return publicAccount((await loadAccount(db, account.id, config.consentVersion))!);
  });

  app.delete('/me', { config: { access: 'signed_in' } }, async (request, reply) => {
    await deleteAccount(services, request.account);
    return reply.code(204).send();
  });
}
