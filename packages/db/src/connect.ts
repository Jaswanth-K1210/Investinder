import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

export function connect(databaseUrl: string, options: { max?: number } = {}): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl, max: options.max ?? 10 }),
  });
}
