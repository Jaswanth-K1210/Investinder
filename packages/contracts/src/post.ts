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

export const POST_FAILURES = [
  'not_a_video',
  'not_a_photo',
  'too_short',
  'too_long',
  'processing',
] as const;
/** `processing` is our fault and can be tried again. The others need a different file. */
export const postFailureSchema = z.enum(POST_FAILURES);
export type PostFailure = z.infer<typeof postFailureSchema>;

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
  /** Every photo of a text post, in order. */
  photos: z.array(z.string()),
  /** Only the team sees these two. */
  failure: postFailureSchema.nullable(),
  duplicate: z.boolean(),
});
export type Post = z.infer<typeof postSchema>;

export const VIDEO_MIN_SECONDS = 15;
export const VIDEO_MAX_SECONDS = 90;
export const VIDEO_COUNTS_FROM_SECONDS = 30;
/** Phones record "30 seconds" as 29.97, so each limit has this much room. */
export const DURATION_TOLERANCE_SECONDS = 0.25;

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime'] as const;
export const PHOTOS_MAX = 4;
/** A 90 second 4K clip from a recent phone is around 600 MB. */
export const VIDEO_MAX_BYTES = 700 * 1024 * 1024;
export const PHOTO_MAX_BYTES = 20 * 1024 * 1024;

/**
 * Starts a post. The app makes `clientKey` once, so sending this again after a lost connection
 * finds the same post. Length is not here on purpose: the server measures it.
 */
export const createPostSchema = z
  .strictObject({
    clientKey: z.uuid(),
    format: postFormatSchema,
    caption: captionSchema,
    tags: tagsSchema,
    media: z
      .array(
        z.strictObject({
          contentType: z.enum([...VIDEO_TYPES, ...PHOTO_TYPES]),
          size: z.number().int().positive(),
        }),
      )
      .max(PHOTOS_MAX),
  })
  .superRefine(({ format, caption, media }, context) => {
    const fail = (field: string, message: string) =>
      context.addIssue({ code: 'custom', path: [field], message });
    const photos = format === 'text_photo';
    const allowed: readonly string[] = photos ? PHOTO_TYPES : VIDEO_TYPES;
    const most = photos ? PHOTO_MAX_BYTES : VIDEO_MAX_BYTES;
    if (photos && caption === '') fail('caption', 'A text post needs text');
    if (
      format === 'metrics_card' ? media.length > 0 : photos ? media.length < 1 : media.length !== 1
    )
      fail('media', 'Wrong number of files');
    if (media.some((file) => !allowed.includes(file.contentType) || file.size > most))
      fail('media', 'Wrong type or size');
  });
export type CreatePost = z.input<typeof createPostSchema>;

export const editPostSchema = z.strictObject({ caption: captionSchema, tags: tagsSchema });
export type EditPost = z.input<typeof editPostSchema>;

/** Which parts the server already has, and signed addresses for some that are missing. */
export const uploadStateSchema = z.object({
  mediaId: idSchema,
  partSize: z.number().int().positive(),
  partCount: z.number().int().positive(),
  uploaded: z.array(z.number().int().positive()),
  urls: z.array(z.object({ part: z.number().int().positive(), url: z.string() })),
});
export type UploadState = z.infer<typeof uploadStateSchema>;
export const uploadUrlRequestSchema = z.strictObject({ mediaId: idSchema });

export const postDraftSchema = z.object({ post: postSchema, mediaIds: z.array(idSchema) });
export type PostDraft = z.infer<typeof postDraftSchema>;
