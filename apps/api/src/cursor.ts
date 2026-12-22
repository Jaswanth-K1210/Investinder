import { z } from 'zod';
import { HttpError } from './errors';

const schema = z.tuple([z.iso.datetime(), z.uuid()]);

/** Where a page ended: a time and an id, so items added meanwhile never shift the next page. */
export function readCursor(text: string | undefined): { at: Date; id: string } | null {
  if (!text) return null;
  try {
    const [at, id] = schema.parse(JSON.parse(Buffer.from(text, 'base64url').toString('utf8')));
    return { at: new Date(at), id };
  } catch {
    throw new HttpError(400, 'invalid:cursor');
  }
}
export const writeCursor = (at: Date, id: string): string =>
  Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
