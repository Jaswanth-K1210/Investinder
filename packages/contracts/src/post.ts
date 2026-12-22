import { z } from 'zod';
import { idSchema, isoDateSchema, tagSchema } from './common';

export const POST_FORMATS = ['video', 'screen_recording', 'metrics_card', 'text_photo'] as const;
export const postFormatSchema = z.enum(POST_FORMATS);
export type PostFormat = z.infer<typeof postFormatSchema>;

export const postStatusSchema = z.enum([
  'draft',
  'uploading',
  'processing',
  'published',
  'failed',
  'removed',
]);
export type PostStatus = z.infer<typeof postStatusSchema>;

export const CAPTION_MAX = 500;
export const captionSchema = z.string().trim().max(CAPTION_MAX);
export const tagsSchema = z
  .array(tagSchema)
  .min(1)
  .max(3)
  .refine((tags) => new Set(tags).size === tags.length, 'Each tag can be used once');

export const PROVIDERS = [
  'stripe',
  'razorpay',
  'github',
  'google_analytics',
  'notion',
  'custom',
] as const;
export const providerSchema = z.enum(PROVIDERS);
export type Provider = z.infer<typeof providerSchema>;
export const trustLabelSchema = z.enum(['verified_source', 'connected', 'self_reported']);
export type TrustLabel = z.infer<typeof trustLabelSchema>;
/** plan.md section 4. Values founders can type in never carry the Verified label. */
export const trustLabelOf: Record<Provider, TrustLabel> = {
  stripe: 'verified_source',
  razorpay: 'verified_source',
  github: 'verified_source',
  google_analytics: 'verified_source',
  notion: 'connected',
  custom: 'self_reported',
};
export const trustLabelText: Record<TrustLabel, string> = {
  verified_source: 'Verified source',
  connected: 'Connected',
  self_reported: 'Self-reported',
};

export const metricValueSchema = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  value: z.number(),
  /** An ISO currency code for money, otherwise null. */
  currency: z.string().length(3).nullable(),
});
export type MetricValue = z.infer<typeof metricValueSchema>;

export const metricsCardSchema = z.object({
  provider: providerSchema,
  trustLabel: trustLabelSchema,
  periodStart: isoDateSchema,
  periodEnd: isoDateSchema,
  fetchedAt: isoDateSchema,
  values: z.array(metricValueSchema).min(1).max(6),
});
export type MetricsCard = z.infer<typeof metricsCardSchema>;

export const mediaSchema = z.object({
  playbackUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  durationSeconds: z.number().min(0).nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type Media = z.infer<typeof mediaSchema>;

export const postSchema = z.object({
  id: idSchema,
  startupId: idSchema,
  format: postFormatSchema,
  caption: z.string(),
  tags: z.array(tagSchema),
  status: postStatusSchema,
  points: z.number().min(0).max(1),
  media: mediaSchema.nullable(),
  metrics: metricsCardSchema.nullable(),
  publishedAt: isoDateSchema.nullable(),
  editedAt: isoDateSchema.nullable(),
});
export type Post = z.infer<typeof postSchema>;

export const VIDEO_MIN_SECONDS = 15;
export const VIDEO_MAX_SECONDS = 90;
export const VIDEO_COUNTS_FROM_SECONDS = 30;
/** Phones record "30 seconds" as 29.97, so each limit has this much room. */
export const DURATION_TOLERANCE_SECONDS = 0.25;

/** What the app sends to publish. The server measures the media itself and never trusts it. */
export const newPostSchema = z
  .object({
    format: postFormatSchema,
    caption: captionSchema,
    tags: tagsSchema,
    durationSeconds: z.number().positive().nullable().default(null),
    photoCount: z.number().int().min(0).max(4).default(0),
  })
  .refine((post) => post.format !== 'text_photo' || (post.photoCount > 0 && post.caption !== ''), {
    message: 'A text post needs text and at least one photo',
  });
export type NewPost = z.input<typeof newPostSchema>;
