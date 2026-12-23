import { z } from 'zod';

export const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  time: z.iso.datetime(),
});
export type Health = z.infer<typeof healthSchema>;

/** Whether this server should get traffic. `degraded` still works: only Redis is away. */
export const readinessSchema = z.object({
  status: z.enum(['ready', 'degraded', 'unavailable']),
});
export type Readiness = z.infer<typeof readinessSchema>;
