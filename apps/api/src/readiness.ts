import type { Readiness } from '@investinder/contracts';
import type { Db } from '@investinder/db';
import type { Redis } from 'ioredis';

const LIMIT_MS = 2_000;

/**
 * Asks the database and Redis for a sign of life. Only the database decides whether this server
 * gets traffic: taking every server away because Redis is down would turn a small problem into
 * a big one. Callers at the same moment share one check, so this cannot be used to load them.
 */
export function createReadiness(deps: {
  db: Db;
  redis?: Redis | undefined;
  onProblem: (what: 'database' | 'redis', error: unknown) => void;
}): () => Promise<Readiness['status']> {
  const { db, redis, onProblem } = deps;

  async function answers(what: 'database' | 'redis', ask: () => Promise<unknown>) {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        ask(),
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => reject(new DOMException('', 'TimeoutError')), LIMIT_MS);
        }),
      ]);
      return true;
    } catch (error) {
      onProblem(what, error);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
  async function check(): Promise<Readiness['status']> {
    const [database, cache] = await Promise.all([
      answers('database', () => db.$queryRaw`SELECT 1`),
      redis ? answers('redis', () => redis.ping()) : true,
    ]);
    if (!database) return 'unavailable';
    return cache ? 'ready' : 'degraded';
  }

  let running: Promise<Readiness['status']> | undefined;
  return () => {
    running ??= check().finally(() => {
      running = undefined;
    });
    return running;
  };
}
