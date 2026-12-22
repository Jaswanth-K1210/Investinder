import { randomInt } from 'node:crypto';
import type { Prisma } from '@investinder/db';

/** Addresses the website needs for itself. */
const RESERVED = new Set([
  'admin',
  'api',
  'app',
  'new',
  'about',
  'terms',
  'privacy',
  'contact',
  'rules',
  'login',
  'investinder',
]);

export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return slug.length >= 2 && !RESERVED.has(slug) ? slug : `startup-${slug || 'new'}`;
}

export async function freeSlug(tx: Prisma.TransactionClient, name: string): Promise<string> {
  const base = slugify(name);
  if (!(await tx.startup.findUnique({ where: { slug: base }, select: { id: true } }))) return base;
  return `${base}-${randomInt(1_000, 1_000_000)}`;
}
