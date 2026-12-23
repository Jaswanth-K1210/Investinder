import { Redis } from 'ioredis';

/**
 * For rate limits. Fails at once while Redis is away: with a queue of waiting commands, every
 * request would hang for seconds first.
 */
export const connectRedis = (url: string): Redis =>
  new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false });

/** `quit` needs a connection, so a server that lost Redis just lets go. */
export async function closeRedis(redis: Redis): Promise<void> {
  if (redis.status === 'ready') await redis.quit();
  else redis.disconnect();
}
