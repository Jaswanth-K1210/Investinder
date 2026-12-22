import { z } from 'zod';
import { postSchema } from './post';

/** Passes under 5 are not shown exactly, because a small total reveals who passed. */
export const PASS_TOTAL_MIN = 5;
export const passTotalSchema = z.union([
  z.number().int().min(PASS_TOTAL_MIN),
  z.literal('fewer_than_5'),
]);
export type PassTotal = z.infer<typeof passTotalSchema>;
export function toPassTotal(count: number): PassTotal {
  return count < PASS_TOTAL_MIN ? 'fewer_than_5' : count;
}

export const startupAnalyticsSchema = z.object({
  days: z.number().int().positive(),
  views: z.number().int().min(0),
  completionRate: z.number().min(0).max(1),
  newFollowers: z.number().int().min(0),
  passes: passTotalSchema,
  funnel: z.object({
    viewers: z.number().int().min(0),
    profileVisits: z.number().int().min(0),
    interests: z.number().int().min(0),
    matches: z.number().int().min(0),
  }),
  topReels: z
    .array(
      z.object({ post: postSchema, views: z.number().int().min(0), completionRate: z.number() }),
    )
    .max(5),
});
export type StartupAnalytics = z.infer<typeof startupAnalyticsSchema>;
