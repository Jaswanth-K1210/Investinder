import { z } from 'zod';
import { createS3Storage } from '../storage/s3';
import type { Storage } from '../storage/types';
import { createLocalTranscoder, createMediaConvertTranscoder, type Transcoder } from './transcoder';

const envSchema = z.object({
  AWS_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string({ error: 'S3_BUCKET is required. For local work run: pnpm dev:local' }),
  MEDIA_BASE_URL: z.url({ error: 'MEDIA_BASE_URL is required: the CloudFront address' }),
  /** Only for a local S3 server. On AWS the server's role is used. */
  S3_ENDPOINT: z.url().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** Without it, FFmpeg on the worker makes one version of each video. */
  MEDIACONVERT_ROLE_ARN: z.string().optional(),
});

/** The API and the worker read the same settings here, so they always agree. */
export function mediaFromEnv(env: Record<string, string | undefined>): {
  storage: Storage;
  transcoder: Transcoder;
} {
  const value = envSchema.parse(
    Object.fromEntries(Object.entries(env).filter(([, text]) => text?.trim())),
  );
  const storage = createS3Storage({
    region: value.AWS_REGION,
    bucket: value.S3_BUCKET,
    publicBaseUrl: value.MEDIA_BASE_URL.replace(/\/$/, ''),
    ...(value.S3_ENDPOINT ? { endpoint: value.S3_ENDPOINT } : {}),
    ...(value.S3_ACCESS_KEY_ID && value.S3_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: value.S3_ACCESS_KEY_ID,
            secretAccessKey: value.S3_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  });
  const transcoder = value.MEDIACONVERT_ROLE_ARN
    ? createMediaConvertTranscoder({
        region: value.AWS_REGION,
        bucket: value.S3_BUCKET,
        roleArn: value.MEDIACONVERT_ROLE_ARN,
      })
    : createLocalTranscoder(storage);
  return { storage, transcoder };
}
