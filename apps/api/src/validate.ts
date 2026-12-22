import type { z } from 'zod';
import { HttpError } from './errors';

/** Reports which field was wrong, and never repeats what was sent. */
export function parse<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const field = result.error.issues[0]?.path.join('.') || 'body';
  throw new HttpError(400, `invalid:${field}`);
}
