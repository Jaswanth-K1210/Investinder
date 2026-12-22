import { z } from 'zod';
import { isoDateSchema, localDaySchema } from './common';

export const MIN_CADENCE_DAYS = 1;
export const MAX_CADENCE_DAYS = 14;
export const cadenceDaysSchema = z.number().int().min(MIN_CADENCE_DAYS).max(MAX_CADENCE_DAYS);

export const windowStatusSchema = z.enum(['open', 'kept', 'at_risk', 'shielded', 'missed']);
export type WindowStatus = z.infer<typeof windowStatusSchema>;

export const streakWindowSchema = z.object({
  index: z.number().int().min(0),
  firstDay: localDaySchema,
  lastDay: localDaySchema,
  opensAt: isoDateSchema,
  closesAt: isoDateSchema,
  status: windowStatusSchema,
  points: z.number().min(0),
});
export type StreakWindowView = z.infer<typeof streakWindowSchema>;

export const badgeSchema = z.enum(['ironclad', 'founding_startup']);
export type Badge = z.infer<typeof badgeSchema>;

/** The number is never sent without its cadence, so no screen can show one alone. */
export const streakSummarySchema = z.object({
  current: z.number().int().min(0),
  longest: z.number().int().min(0),
  cadenceDays: cadenceDaysSchema,
  atRisk: z.boolean(),
});
export type StreakSummary = z.infer<typeof streakSummarySchema>;

export const streakPanelSchema = streakSummarySchema.extend({
  timeZone: z.string(),
  shieldsUsed: z.number().int().min(0),
  monthsActive: z.number().int().min(0),
  badges: z.array(badgeSchema),
  /** Null until the first qualifying post. */
  openWindow: streakWindowSchema.nullable(),
  /** Oldest first, at most the latest 120. */
  windows: z.array(streakWindowSchema).max(120),
  cadenceChanges: z.array(
    z.object({ day: localDaySchema, cadenceDays: cadenceDaysSchema, timeZone: z.string() }),
  ),
});
export type StreakPanel = z.infer<typeof streakPanelSchema>;

/** Only the startup's own team sees this. */
export const streakControlsSchema = z.object({
  shieldAvailable: z.boolean(),
  /** Set while a window is at risk and a shield can still save it. */
  shieldDeadline: isoDateSchema.nullable(),
  cadenceChangeAllowedAt: isoDateSchema.nullable(),
});
export type StreakControls = z.infer<typeof streakControlsSchema>;
