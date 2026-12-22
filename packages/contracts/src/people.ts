import { z } from 'zod';
import { idSchema, isoDateSchema, sectorSchema, stageSchema } from './common';

export const roleSchema = z.enum(['startup', 'investor', 'viewer', 'admin']);
export type Role = z.infer<typeof roleSchema>;

export const verificationStatusSchema = z.enum(['unverified', 'pending', 'verified', 'rejected']);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

export const pastInvestmentSchema = z.object({
  id: idSchema,
  company: z.string().min(1).max(80),
  year: z.number().int().min(1980).max(2100),
  checked: z.boolean(),
});
export type PastInvestment = z.infer<typeof pastInvestmentSchema>;

export const investorProfileSchema = z.object({
  id: idSchema,
  name: z.string(),
  bio: z.string(),
  thesis: z.string(),
  linkedinUrl: z.url().nullable(),
  sectors: z.array(sectorSchema),
  stages: z.array(stageSchema),
  verification: verificationStatusSchema,
  pastInvestments: z.array(pastInvestmentSchema),
  joinedAt: isoDateSchema,
});
export type InvestorProfile = z.infer<typeof investorProfileSchema>;
