import {
  codeSignInSchema,
  emailStartSchema,
  emailVerifySchema,
  idTokenSignInSchema,
  refreshSchema,
  type SignInResult,
} from '@investinder/contracts';
import type { FastifyInstance } from 'fastify';
import { loadAccount, publicAccount } from '../accounts';
import type { Services } from '../services';
import { parse } from '../validate';

/** If tries cannot be counted, because Redis is down, nobody gets to try. */
const strict = (max: number) => ({
  rateLimit: { max, timeWindow: '10 minutes', skipOnError: false },
});

export function authRoutes(app: FastifyInstance, services: Services): void {
  const { db, tokens, signIn, emailCodes, config } = services;

  async function finish(userId: string): Promise<SignInResult> {
    const account = await loadAccount(db, userId, config.consentVersion);
    if (!account) throw new Error('Signed-in user is missing');
    return { tokens: await tokens.issue(userId), account: publicAccount(account) };
  }

  for (const provider of ['google', 'apple'] as const) {
    app.post(
      `/auth/${provider}`,
      { config: { access: 'public', ...strict(20) } },
      async (request) => {
        const { name, ...input } = parse(idTokenSignInSchema, request.body);
        const identity = await signIn.withIdToken(provider, input);
        return finish(
          await signIn.findOrCreate({ ...identity, name: identity.name || name || '' }),
        );
      },
    );
  }
  app.post('/auth/linkedin', { config: { access: 'public', ...strict(20) } }, async (request) => {
    const identity = await signIn.withCode(parse(codeSignInSchema, request.body));
    return finish(await signIn.findOrCreate(identity));
  });

  app.post(
    '/auth/email/start',
    { config: { access: 'public', ...strict(10) } },
    async (request, reply) => {
      await emailCodes.start(parse(emailStartSchema, request.body).email);
      return reply.code(204).send();
    },
  );
  app.post(
    '/auth/email/verify',
    { config: { access: 'public', ...strict(20) } },
    async (request) => {
      const { email, code } = parse(emailVerifySchema, request.body);
      await emailCodes.verify(email, code);
      return finish(
        await signIn.findOrCreate({
          provider: 'email',
          providerId: email,
          verifiedEmail: email,
          name: '',
        }),
      );
    },
  );

  app.post('/auth/refresh', { config: { access: 'public', ...strict(60) } }, async (request) => {
    return tokens.refresh(parse(refreshSchema, request.body).refreshToken);
  });
  app.post('/auth/logout', { config: { access: 'public' } }, async (request, reply) => {
    await tokens.revoke(parse(refreshSchema, request.body).refreshToken);
    return reply.code(204).send();
  });
  /** For a lost phone. Access tokens cannot be called back, so others stop within 15 minutes. */
  app.post(
    '/auth/logout-everywhere',
    { config: { access: 'signed_in' } },
    async (request, reply) => {
      await tokens.revokeAll(request.account.id);
      return reply.code(204).send();
    },
  );
}
