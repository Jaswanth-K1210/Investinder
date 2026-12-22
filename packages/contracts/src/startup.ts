import { z } from 'zod';
import { idSchema, isoDateSchema, sectorSchema, stageSchema } from './common';
import { postSchema } from './post';
import { badgeSchema, streakPanelSchema, streakSummarySchema } from './streak';

export const startupSummarySchema = z.object({
  id: idSchema,
  slug: z.string(),
  name: z.string(),
  oneLiner: z.string(),
  sector: sectorSchema,
  stage: stageSchema,
  city: z.string(),
  badges: z.array(badgeSchema),
  streak: streakSummarySchema,
});
export type StartupSummary = z.infer<typeof startupSummarySchema>;

export const interestStatusSchema = z.enum([
  'pending',
  'accepted',
  'declined',
  'withdrawn',
  'expired',
]);
export type InterestStatus = z.infer<typeof interestStatusSchema>;

/** How the signed-in person relates to a startup. All false or null for guests. */
export const relationshipSchema = z.object({
  following: z.boolean(),
  interest: interestStatusSchema.nullable(),
  matchId: idSchema.nullable(),
  hiddenUntil: isoDateSchema.nullable(),
});
export type Relationship = z.infer<typeof relationshipSchema>;

export const startupProfileSchema = startupSummarySchema.extend({
  about: z.string(),
  websiteUrl: z.url().nullable(),
  joinedAt: isoDateSchema,
  followers: z.number().int().min(0),
  postCount: z.number().int().min(0),
  panel: streakPanelSchema,
  relationship: relationshipSchema,
});
export type StartupProfile = z.infer<typeof startupProfileSchema>;

/** Shown when a startup comes back to Discover after a pass. */
export const sinceLastSeenSchema = z.object({
  newPosts: z.number().int().min(1),
  streakThen: z.number().int().min(0),
  streakNow: z.number().int().min(0),
});
export type SinceLastSeen = z.infer<typeof sinceLastSeenSchema>;

export const reelSchema = z.object({
  post: postSchema,
  startup: startupSummarySchema,
  relationship: relationshipSchema,
  sinceLastSeen: sinceLastSeenSchema.nullable(),
});
export type Reel = z.infer<typeof reelSchema>;
