import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import type { Health } from '@investinder/contracts';
import fastify, { type FastifyInstance } from 'fastify';

export interface AppOptions {
  webOrigins: string[];
  now?: () => Date;
  logger?: boolean;
}

export async function buildApp({
  webOrigins,
  now = () => new Date(),
  logger = false,
}: AppOptions): Promise<FastifyInstance> {
  const app = fastify({ logger });
  await app.register(helmet);
  await app.register(cors, { origin: webOrigins });

  app.get('/health', async (): Promise<Health> => {
    return { status: 'ok', service: 'api', time: now().toISOString() };
  });
  return app;
}
