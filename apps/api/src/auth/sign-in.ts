import type { Db, Prisma } from '@investinder/db';
import { HttpError } from '../errors';
import type { Identity, SignInProviders } from './providers';

export type AnyIdentity = Omit<Identity, 'provider'> & { provider: Identity['provider'] | 'email' };

export function createSignIn(deps: {
  db: Db;
  providers: SignInProviders;
  registrationOpen: () => boolean | Promise<boolean>;
  now: () => Date;
}) {
  const { db, providers, now } = deps;
  const missing = () => new HttpError(503, 'provider_not_set_up');

  async function find(tx: Prisma.TransactionClient, identity: AnyIdentity): Promise<string | null> {
    const key = { provider: identity.provider, providerId: identity.providerId };
    const known = await tx.authIdentity.findUnique({ where: { provider_providerId: key } });
    if (known) return known.userId;
    if (!identity.verifiedEmail) throw new HttpError(422, 'verified_email_needed');
    // Same verified address means the same person, whichever button they used last time.
    const user = await tx.user.findUnique({ where: { email: identity.verifiedEmail } });
    if (!user) return null;
    await tx.authIdentity.create({ data: { ...key, userId: user.id } });
    return user.id;
  }

  return {
    withIdToken(provider: 'google' | 'apple', input: { idToken: string; nonce: string }) {
      const verifier = providers[provider];
      if (!verifier) throw missing();
      return verifier.verify(input);
    },
    withCode(input: { code: string; redirectUri: string }) {
      if (!providers.linkedin) throw missing();
      return providers.linkedin.exchange(input);
    },
    async findOrCreate(identity: AnyIdentity): Promise<string> {
      const attempt = () =>
        db.$transaction(async (tx) => {
          const existing = await find(tx, identity);
          if (existing) return existing;
          if (!(await deps.registrationOpen())) throw new HttpError(403, 'registration_closed');
          const user = await tx.user.create({
            data: {
              email: identity.verifiedEmail!,
              name: identity.name,
              createdAt: now(),
              identities: {
                create: { provider: identity.provider, providerId: identity.providerId },
              },
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: user.id,
              action: 'account.created',
              targetType: 'user',
              targetId: user.id,
              details: { provider: identity.provider },
            },
          });
          return user.id;
        });
      try {
        return await attempt();
      } catch (error) {
        // Two first sign-ins at the same moment: one creates the account, the other finds it.
        if ((error as { code?: string }).code === 'P2002') return attempt();
        throw error;
      }
    },
  };
}
export type SignIn = ReturnType<typeof createSignIn>;
