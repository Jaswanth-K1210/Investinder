import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { Health } from '@investinder/contracts';
import type { LocalStorage } from '@investinder/server';
import fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { loadAccount, type AccountRecord } from './accounts';
import { HttpError } from './errors';
import { assertAccess, type Access } from './permissions';
import { authRoutes } from './routes/auth';
import { connectionRoutes } from './routes/connections';
import { feedRoutes } from './routes/feed';
import { investorRoutes } from './routes/investors';
import { meRoutes } from './routes/me';
import { localStorageRoutes } from './routes/local-storage';
import { postRoutes } from './routes/posts';
import { startupRoutes } from './routes/startups';
import { streakRoutes } from './routes/streak';
import { createServices, type ServiceDeps } from './services';

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    /** Who is asking, or null for a guest. */
    actor: AccountRecord | null;
    /** The same, on routes that need someone signed in. */
    readonly account: AccountRecord;
  }
}

export interface AppOptions extends ServiceDeps {
  /** Shares rate limits between servers. Without it each process counts on its own. */
  redis?: Redis;
  /** Serves uploads and media from a folder. Development and tests only. */
  localStorage?: LocalStorage;
  logger?: boolean;
}

export async function buildApp({
  redis,
  localStorage,
  logger = false,
  ...deps
}: AppOptions): Promise<FastifyInstance> {
  const { config, now, db } = deps;
  const services = createServices(deps);
  const app = fastify({
    // Only the method, path without its query, and status are logged. Never headers or bodies.
    logger: logger && {
      serializers: {
        req: (request: FastifyRequest) => ({
          method: request.method,
          path: request.url.split('?')[0],
        }),
      },
    },
    trustProxy: config.trustProxy,
    bodyLimit: 256 * 1024,
  });

  app.decorateRequest('actor', null);
  app.decorateRequest('account', {
    getter(this: FastifyRequest) {
      if (!this.actor) throw new HttpError(401, 'sign_in_needed');
      return this.actor;
    },
  });
  app.addHook('onRoute', (route) => {
    if (route.method === 'OPTIONS') return;
    if (!route.config?.access)
      throw new Error(`Route ${String(route.method)} ${route.url} has no access level`);
  });

  await app.register(helmet);
  await app.register(cors, {
    origin: config.webOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  const signedInAs = async (request: FastifyRequest): Promise<string | null> => {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
    return token ? services.tokens.verify(token) : null;
  };
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    // Many phones share one mobile network address, so people who are signed in count on their own.
    keyGenerator: async (request) => {
      const userId = await signedInAs(request);
      return userId ? `user:${userId}` : `ip:${request.ip}`;
    },
    ...(redis ? { redis } : {}),
    errorResponseBuilder: () => new HttpError(429, 'too_many_requests'),
  });

  app.addHook('preHandler', async (request) => {
    const access = request.routeOptions.config.access;
    if (!access) return;
    const userId = await signedInAs(request);
    request.actor = userId ? await loadAccount(db, userId, config.consentVersion) : null;
    assertAccess(access, request.actor);
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof HttpError) {
      return reply
        .code(error.statusCode)
        .send({ error: error.reason, retryAt: error.retryAt?.toISOString() ?? null });
    }
    const status = error.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ error: 'invalid:body', retryAt: null });
    request.log.error({ err: { name: error.name, stack: error.stack } }, 'request failed');
    return reply.code(500).send({ error: 'server', retryAt: null });
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: 'not_found', retryAt: null }),
  );

  app.get(
    '/health',
    { config: { access: 'public', rateLimit: false } },
    async (): Promise<Health> => {
      return { status: 'ok', service: 'api', time: now().toISOString() };
    },
  );
  authRoutes(app, services);
  meRoutes(app, services);
  startupRoutes(app, services);
  investorRoutes(app, services);
  postRoutes(app, services);
  streakRoutes(app, services);
  connectionRoutes(app, services);
  feedRoutes(app, services);
  if (localStorage) await app.register(localStorageRoutes(localStorage));
  return app;
}
