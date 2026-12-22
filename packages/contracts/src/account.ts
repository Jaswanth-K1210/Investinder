import { z } from 'zod';
import { idSchema, isoDateSchema, sectorSchema, stageSchema } from './common';
import { investorProfileSchema, roleSchema } from './people';
import { cadenceDaysSchema } from './streak';

/** Roles people can pick. Admins are made on the server only, and viewers sign up on the web. */
export const signUpRoleSchema = z.enum(['startup', 'investor', 'viewer']);

export const emailSchema = z
  .email()
  .max(254)
  .transform((value) => value.trim().toLowerCase());
export const emailStartSchema = z.object({ email: emailSchema });
export const emailVerifySchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/),
});
/** Google and Apple give the app an identity token. The nonce ties it to this attempt. */
export const idTokenSignInSchema = z.object({
  idToken: z.string().min(20).max(8_192),
  nonce: z.string().min(16).max(256),
  /** Apple sends the name only once, and only to the app. */
  name: z.string().trim().max(80).optional(),
});
/** LinkedIn gives a code, which the server exchanges with its secret. */
export const codeSignInSchema = z.object({
  code: z.string().min(1).max(2_048),
  redirectUri: z.string().min(1).max(512),
});
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(256) });

export const tokensSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: isoDateSchema,
  refreshToken: z.string(),
});
export type Tokens = z.infer<typeof tokensSchema>;

export const CONSENT_DOCUMENTS = ['terms', 'privacy'] as const;
export const consentSchema = z.object({
  document: z.enum(CONSENT_DOCUMENTS),
  version: z.string().min(1).max(40),
});

export const accountSchema = z.object({
  id: idSchema,
  email: z.string(),
  name: z.string(),
  role: roleSchema.nullable(),
  /** What is still missing before the account can be used, in order. */
  missing: z.array(z.enum(['age', 'consent', 'role', 'profile'])),
  requiredConsents: z.array(consentSchema),
  startup: z
    .object({ id: idSchema, slug: z.string(), role: z.enum(['owner', 'member']) })
    .nullable(),
  investor: investorProfileSchema.nullable(),
});
export type Account = z.infer<typeof accountSchema>;

export const signInResultSchema = z.object({ tokens: tokensSchema, account: accountSchema });
export type SignInResult = z.infer<typeof signInResultSchema>;

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    role: signUpRoleSchema,
    birthDate: z.iso.date(),
    country: z.string().regex(/^[A-Z]{2}$/),
    consents: z.array(consentSchema).min(1),
  })
  .partial();
export type UpdateAccount = z.input<typeof updateAccountSchema>;

export const timeZoneSchema = z
  .string()
  .max(64)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      // Fixed offsets such as +05:30 are valid to Intl but carry no daylight saving rules.
      return /^[A-Za-z]/.test(zone);
    } catch {
      return false;
    }
  }, 'Unknown time zone');

const httpsUrl = z.url({ protocol: /^https$/ }).max(300);
const startupFields = {
  name: z.string().trim().min(2).max(60),
  oneLiner: z.string().trim().min(5).max(120),
  about: z.string().trim().max(1_000),
  sector: sectorSchema,
  stage: stageSchema,
  city: z.string().trim().min(2).max(60),
  websiteUrl: httpsUrl.nullable(),
};
export const createStartupSchema = z.strictObject({
  ...startupFields,
  about: startupFields.about.default(''),
  websiteUrl: startupFields.websiteUrl.default(null),
  timeZone: timeZoneSchema,
  cadenceDays: cadenceDaysSchema,
});
export type CreateStartup = z.input<typeof createStartupSchema>;
/** Both at once, because they share one limit: at most one change every 30 days. */
export const changeCadenceSchema = z.strictObject({
  cadenceDays: cadenceDaysSchema,
  timeZone: timeZoneSchema,
});
export type ChangeCadence = z.input<typeof changeCadenceSchema>;
/** Cadence and time zone are left out on purpose: they have their own rules. */
export const updateStartupSchema = z
  .strictObject({ ...startupFields, hidden: z.boolean() })
  .partial();
export type UpdateStartup = z.input<typeof updateStartupSchema>;

export const putInvestorProfileSchema = z.strictObject({
  bio: z.string().trim().max(500).default(''),
  thesis: z.string().trim().min(10).max(500),
  linkedinUrl: httpsUrl
    .refine(
      (url) => /^https:\/\/([a-z0-9-]+\.)*linkedin\.com(\/|$)/i.test(url),
      'Use a linkedin.com address',
    )
    .nullable()
    .default(null),
  sectors: z.array(sectorSchema).max(11).default([]),
  stages: z.array(stageSchema).max(4).default([]),
  pastInvestments: z
    .array(
      z.strictObject({
        company: z.string().trim().min(1).max(80),
        year: z.number().int().min(1980).max(2100),
        evidenceUrl: httpsUrl.nullable().default(null),
      }),
    )
    .max(20)
    .default([]),
});
export type PutInvestorProfile = z.input<typeof putInvestorProfileSchema>;
export const MIN_PAST_INVESTMENTS = 2;
