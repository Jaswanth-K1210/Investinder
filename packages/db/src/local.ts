import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from './generated/client';

const migrationsDir = join(import.meta.dirname, '..', 'prisma', 'migrations');

/** The migration files in the order they apply. */
export function migrations(): { name: string; sql: string }[] {
  return readdirSync(migrationsDir)
    .filter((name) => statSync(join(migrationsDir, name)).isDirectory())
    .sort()
    .map((name) => ({
      name,
      sql: readFileSync(join(migrationsDir, name, 'migration.sql'), 'utf8'),
    }));
}

export interface LocalDb {
  db: PrismaClient;
  pglite: PGlite;
  close(): Promise<void>;
}

/**
 * PostgreSQL inside this process, for tests and local work without Docker. It runs the same
 * migration files, but has one connection, so it cannot prove anything about concurrency.
 */
export async function openLocalDb(
  options: { dataDir?: string; from?: Blob } = {},
): Promise<LocalDb> {
  if (options.dataDir) mkdirSync(options.dataDir, { recursive: true });
  const pglite = new PGlite({
    ...(options.dataDir ? { dataDir: options.dataDir } : {}),
    ...(options.from ? { loadDataDir: options.from } : {}),
  });
  if (!options.from) {
    await pglite.exec('CREATE TABLE IF NOT EXISTS _local_migrations (name text PRIMARY KEY)');
    const done = await pglite.query<{ name: string }>('SELECT name FROM _local_migrations');
    const applied = new Set(done.rows.map((row) => row.name));
    for (const { name, sql } of migrations()) {
      if (applied.has(name)) continue;
      await pglite.exec(`BEGIN;\n${sql}\nCOMMIT;`);
      await pglite.query('INSERT INTO _local_migrations VALUES ($1)', [name]);
    }
  }
  const db = new PrismaClient({ adapter: new PrismaPGlite(pglite) });
  return {
    db,
    pglite,
    async close() {
      await db.$disconnect();
      await pglite.close();
    },
  };
}
