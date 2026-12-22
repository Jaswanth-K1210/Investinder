import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { connect } from './connect';
import { migrations, openLocalDb, type LocalDb } from './local';
import type { PrismaClient } from './generated/client';

export interface TestDb {
  db: PrismaClient;
  /** Empties every table. */
  reset(): Promise<void>;
  close(): Promise<void>;
  /** True on a real server, where two connections can race. */
  real: boolean;
}

/**
 * The same tests run on PGlite locally and on real PostgreSQL in CI, chosen by TEST_DATABASE_URL.
 * CI applies the migrations first and gives each test file its own schema-complete database.
 */
export async function openTestDb(): Promise<TestDb> {
  const url = process.env.TEST_DATABASE_URL;
  const { db, close } = url ? await openReal(url) : await openSnapshot();
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT tablename AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`;
  const list = tables.map(({ name }) => `"${name}"`).join(', ');
  return {
    db,
    close,
    real: Boolean(url),
    reset: async () => void (await db.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`)),
  };
}

const cacheDir = join(import.meta.dirname, '..', 'node_modules', '.cache', 'pglite');

/**
 * Creating a database cluster is the slow part, so it happens once for each set of migrations.
 * The name holds a hash of every migration: changing one can never reuse an old snapshot.
 */
async function openSnapshot(): Promise<LocalDb> {
  const hash = createHash('sha256').update(JSON.stringify(migrations())).digest('hex').slice(0, 16);
  const file = join(cacheDir, `${hash}.tar`);
  if (!existsSync(file)) {
    const fresh = await openLocalDb();
    const dump = await fresh.pglite.dumpDataDir('none');
    await fresh.close();
    await mkdir(cacheDir, { recursive: true });
    // Written beside it and then renamed, so another test file never reads half a snapshot.
    const partial = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    await writeFile(partial, new Uint8Array(await dump.arrayBuffer()));
    await rename(partial, file).catch((error: unknown) => {
      if (!existsSync(file)) throw error;
    });
  }
  return openLocalDb({ from: new Blob([await readFile(file)]) });
}

/** Copies the migrated template, so test files can run side by side without touching each other. */
async function openReal(url: string): Promise<{ db: PrismaClient; close: () => Promise<void> }> {
  const template = new URL(url).pathname.slice(1);
  const name = `t_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = connect(adminUrl.href, { max: 1 });
  // CREATE DATABASE needs the template to have no other users, so copies wait for each other.
  for (let attempt = 1; ; attempt += 1) {
    try {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
      break;
    } catch (error) {
      if (attempt === 40) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100 + Math.random() * 200));
    }
  }
  const own = new URL(url);
  own.pathname = `/${name}`;
  const db = connect(own.href);
  return {
    db,
    async close() {
      await db.$disconnect();
      await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
      await admin.$disconnect();
    },
  };
}
