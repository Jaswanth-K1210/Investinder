import { DEFAULT_RANKING, type RankingConfig } from '@investinder/core';
import { z } from 'zod';

const list = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);
const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGINS: list.default(['http://localhost:3000', 'http://localhost:8081']),
  TRUST_PROXY: flag.default(false),
  /** Signs access tokens and email codes. At least 32 characters. */
  AUTH_SECRET: z.string().min(32).optional(),
  /** plan.md section 9: India only until the lawyer has answered. */
  SIGN_UP_COUNTRIES: list.default(['IN']),
  REGISTRATION_OPEN: flag.optional(),
  /** Discover and Following. Off in production until it is opened on purpose. */
  INVESTOR_FEED_OPEN: flag.optional(),
  /** JSON with any part of RankingConfig, to tune the feed without a release. */
  RANKING: z.string().optional(),
  /** Change this when the terms or the privacy policy change. Everyone is then asked again. */
  CONSENT_VERSION: z.string().min(1).default('draft-1'),

  /** Each way to sign in works only once its settings are here. Email needs MAIL_FROM. */
  GOOGLE_CLIENT_IDS: list.default([]),
  APPLE_CLIENT_IDS: list.default([]),
  LINKEDIN_CLIENT_ID: z.string().min(1).optional(),
  LINKEDIN_CLIENT_SECRET: z.string().min(1).optional(),
  LINKEDIN_REDIRECT_URIS: list.default([]),
  MAIL_FROM: z.string().min(3).optional(),
  AWS_REGION: z.string().min(1).default('ap-south-1'),
});

const weight = z.number().min(0).max(1);
const count = z.number().int().min(1);
const rankingSchema = z
  .strictObject({
    weights: z
      .strictObject({
        freshness: weight,
        consistency: weight,
        thesis: weight,
        completion: weight,
        exploration: weight,
      })
      .partial(),
    freshnessHalfLifeHours: z.number().positive(),
    newStartupEvery: count.min(2),
    newStartupDays: count,
    gap: z.number().int().min(1).max(100),
  })
  .partial();
function readRanking(text: string | undefined): RankingConfig {
  const { weights, ...rest } = rankingSchema.parse(JSON.parse(text ?? '{}'));
  const given = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined));
  return {
    ...DEFAULT_RANKING,
    ...given,
    weights: { ...DEFAULT_RANKING.weights, ...(weights as object | undefined) },
  };
}

const DEV_SECRET = 'development-only-secret-never-use-in-production';

export interface ApiConfig {
  production: boolean;
  host: string;
  port: number;
  webOrigins: string[];
  trustProxy: boolean;
  authSecret: string;
  signUpCountries: string[];
  registrationOpen: boolean;
  investorFeedOpen: boolean;
  ranking: RankingConfig;
  consentVersion: string;
  googleClientIds: string[];
  appleClientIds: string[];
  linkedin: { clientId: string; clientSecret: string; redirectUris: string[] } | null;
  mail: { from: string; region: string } | null;
}

export function readConfig(env: Record<string, string | undefined>): ApiConfig {
  // A blank line such as AUTH_SECRET= in .env means "not set".
  const value = envSchema.parse(
    Object.fromEntries(Object.entries(env).filter(([, text]) => text?.trim())),
  );
  const production = value.NODE_ENV === 'production';
  if (production && !value.AUTH_SECRET) throw new Error('AUTH_SECRET is required in production');
  if (production && !value.MAIL_FROM) throw new Error('MAIL_FROM is required in production');
  return {
    production,
    host: value.API_HOST,
    port: value.API_PORT,
    webOrigins: value.WEB_ORIGINS,
    trustProxy: value.TRUST_PROXY,
    authSecret: value.AUTH_SECRET ?? DEV_SECRET,
    signUpCountries: value.SIGN_UP_COUNTRIES,
    // In production registration starts closed and is opened on purpose.
    registrationOpen: value.REGISTRATION_OPEN ?? !production,
    investorFeedOpen: value.INVESTOR_FEED_OPEN ?? !production,
    ranking: readRanking(value.RANKING),
    consentVersion: value.CONSENT_VERSION,
    googleClientIds: value.GOOGLE_CLIENT_IDS,
    appleClientIds: value.APPLE_CLIENT_IDS,
    linkedin:
      value.LINKEDIN_CLIENT_ID && value.LINKEDIN_CLIENT_SECRET
        ? {
            clientId: value.LINKEDIN_CLIENT_ID,
            clientSecret: value.LINKEDIN_CLIENT_SECRET,
            redirectUris: value.LINKEDIN_REDIRECT_URIS,
          }
        : null,
    mail: value.MAIL_FROM ? { from: value.MAIL_FROM, region: value.AWS_REGION } : null,
  };
}
