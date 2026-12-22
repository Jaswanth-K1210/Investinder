import { z } from 'zod';
import { idSchema, isoDateSchema } from './common';
import { investorProfileSchema } from './people';
import { postSchema } from './post';
import { interestStatusSchema, startupSummarySchema } from './startup';

export const interestSchema = z.object({
  id: idSchema,
  status: interestStatusSchema,
  createdAt: isoDateSchema,
  expiresAt: isoDateSchema,
  respondedAt: isoDateSchema.nullable(),
  /** After a decline: when the investor may try again. */
  retryAt: isoDateSchema.nullable(),
  startup: startupSummarySchema,
  investor: investorProfileSchema,
  /** The exact reel that triggered the interest. */
  triggerPost: postSchema.nullable(),
  matchId: idSchema.nullable(),
});
export type Interest = z.infer<typeof interestSchema>;

export const cooldownSchema = z.object({
  startup: startupSummarySchema,
  passCount: z.number().int().min(1),
  passedAt: isoDateSchema,
  hiddenUntil: isoDateSchema,
});
export type Cooldown = z.infer<typeof cooldownSchema>;

export const MESSAGE_MAX = 2000;
export const messageSchema = z.object({
  id: idSchema,
  /** Made by the client, so a retry never creates a second message. */
  clientId: idSchema,
  matchId: idSchema,
  mine: z.boolean(),
  senderName: z.string(),
  body: z.string(),
  sentAt: isoDateSchema,
  readAt: isoDateSchema.nullable(),
});
export type Message = z.infer<typeof messageSchema>;
export const sendMessageSchema = z.object({
  clientId: idSchema,
  body: z.string().trim().min(1).max(MESSAGE_MAX),
});
export type SendMessage = z.infer<typeof sendMessageSchema>;

export const matchSchema = z.object({
  id: idSchema,
  status: z.enum(['active', 'closed']),
  createdAt: isoDateSchema,
  startup: startupSummarySchema,
  investor: investorProfileSchema,
  lastMessage: messageSchema.nullable(),
  unread: z.number().int().min(0),
});
export type Match = z.infer<typeof matchSchema>;

export const MAX_SLOTS = 3;
export const meetingSchema = z.object({
  id: idSchema,
  matchId: idSchema,
  status: z.enum(['proposed', 'confirmed', 'cancelled']),
  proposedByMe: z.boolean(),
  slots: z.array(isoDateSchema).min(1).max(MAX_SLOTS),
  durationMinutes: z.number().int().min(15).max(120),
  chosenSlot: isoDateSchema.nullable(),
  link: z.url().nullable(),
});
export type Meeting = z.infer<typeof meetingSchema>;
export const proposeMeetingSchema = z.object({
  slots: z
    .array(isoDateSchema)
    .min(1)
    .max(MAX_SLOTS)
    .refine((slots) => new Set(slots).size === slots.length, 'Each time can be used once'),
  durationMinutes: z.number().int().min(15).max(120).default(30),
  link: z
    .url({ protocol: /^https$/ })
    .nullable()
    .default(null),
});
export type ProposeMeeting = z.input<typeof proposeMeetingSchema>;
