import { MIN_PAST_INVESTMENTS, putInvestorProfileSchema } from '@investinder/contracts';
import type { FastifyInstance } from 'fastify';
import { loadAccount } from '../accounts';
import { HttpError } from '../errors';
import type { Services } from '../services';
import { parse } from '../validate';

export function investorRoutes(app: FastifyInstance, services: Services): void {
  const { db, config, now } = services;
  const profile = async (userId: string) =>
    (await loadAccount(db, userId, config.consentVersion))!.investor!;

  app.put('/investor-profile', { config: { access: 'signed_in' } }, async (request) => {
    const { account } = request;
    const { pastInvestments, ...fields } = parse(putInvestorProfileSchema, request.body);
    if (account.missing.some((step) => step === 'age' || step === 'consent'))
      throw new HttpError(403, 'finish_sign_up');
    if (account.role !== 'investor') throw new HttpError(403, 'investor_only');

    await db.$transaction(async (tx) => {
      const before = await tx.investorProfile.findUnique({
        where: { userId: account.id },
        include: { pastInvestments: true },
      });
      const same = (
        a: { company: string; year: number; evidenceUrl: string | null },
        b: typeof a,
      ) => a.company === b.company && a.year === b.year && a.evidenceUrl === b.evidenceUrl;
      const kept = before?.pastInvestments ?? [];
      const claimsChanged =
        kept.length !== pastInvestments.length ||
        pastInvestments.some((item) => !kept.some((old) => same(old, item))) ||
        (before !== null && before.linkedinUrl !== fields.linkedinUrl);
      // An admin checked these exact claims. Changing them means that check no longer covers the profile.
      const verification = before && !claimsChanged ? before.verification : 'unverified';
      const saved = await tx.investorProfile.upsert({
        where: { userId: account.id },
        create: { ...fields, userId: account.id, createdAt: now() },
        update: { ...fields, verification },
      });
      if (!claimsChanged) return;
      await tx.pastInvestment.deleteMany({ where: { investorId: saved.id } });
      await tx.pastInvestment.createMany({
        data: pastInvestments.map((item) => ({ ...item, investorId: saved.id })),
      });
    });
    return profile(account.id);
  });

  app.post('/investor-profile/submit', { config: { access: 'investor' } }, async (request) => {
    const { account } = request;
    const investor = account.investor!;
    if (investor.verification === 'verified' || investor.verification === 'pending')
      return investor;
    if (!investor.linkedinUrl) throw new HttpError(422, 'linkedin_needed');
    if (investor.pastInvestments.length < MIN_PAST_INVESTMENTS)
      throw new HttpError(422, 'past_investments_needed');
    await db.investorProfile.updateMany({
      where: { userId: account.id, verification: { in: ['unverified', 'rejected'] } },
      data: { verification: 'pending', submittedAt: now() },
    });
    return profile(account.id);
  });
}
