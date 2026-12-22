import { accountSchema, startupProfileSchema } from '@investinder/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { isAdult } from '../age';
import { slugify } from '../slug';
import { createHarness, investorInput, startupInput, type Harness } from '../testing/harness';

describe('accounts and profiles', () => {
  let h: Harness;
  beforeAll(async () => void (h = await createHarness()));
  afterEach(() => h.reset());
  afterAll(() => h.close());

  it('walks through sign-up in order and remembers what was agreed, and when', async () => {
    const person = await h.signIn('asha@example.com');
    expect(accountSchema.parse(person.account).missing).toEqual([
      'age',
      'consent',
      'role',
      'profile',
    ]);
    expect((await h.call(person, 'POST', '/startups', startupInput)).body.error).toBe(
      'finish_sign_up',
    );
    const consents = person.account.requiredConsents;
    const { body } = await h.call(person, 'PATCH', '/me', {
      birthDate: '1990-05-01',
      country: 'IN',
      role: 'startup',
      consents,
    });
    expect(body.missing).toEqual(['profile']);
    const stored = await h.test.db.consent.findMany({ orderBy: { document: 'asc' } });
    expect(stored.map((c) => [c.document, c.version, c.acceptedAt])).toEqual([
      ['privacy', 'draft-1', h.clock.now],
      ['terms', 'draft-1', h.clock.now],
    ]);
    expect(JSON.stringify(await h.test.db.user.findMany())).not.toContain('1990');
  });

  it('refuses people under 18, other countries, and old terms', async () => {
    const person = await h.signIn('kid@example.com');
    const patch = (body: object) => h.call(person, 'PATCH', '/me', body);
    expect(await patch({ birthDate: '2008-12-24', country: 'IN' })).toMatchObject({
      status: 403,
      body: { error: 'adults_only' },
    });
    expect(await patch({ birthDate: '1990-01-01', country: 'US' })).toMatchObject({
      status: 403,
      body: { error: 'country_not_open' },
    });
    expect((await patch({ birthDate: '1990-01-01' })).status).toBe(400);
    expect((await patch({ consents: [{ document: 'terms', version: 'old' }] })).body.error).toBe(
      'consent_outdated',
    );
    expect((await h.call(person, 'GET', '/me')).body.missing).toContain('age');
  });

  it('fixes the role once it is chosen', async () => {
    const founder = await h.founder();
    expect(await h.call(founder, 'PATCH', '/me', { role: 'investor' })).toMatchObject({
      status: 409,
    });
  });

  it('creates one startup per founder with a readable address', async () => {
    const a = await h.founder('Asha', { name: 'Café Tiffin!' });
    const b = await h.founder('Bilal', { name: 'Cafe Tiffin' });
    expect(a.slug).toBe('cafe-tiffin');
    expect(b.slug).toMatch(/^cafe-tiffin-\d+$/);
    expect((await h.call(a, 'POST', '/startups', startupInput)).body.error).toBe('startup_exists');
    expect(slugify('Admin')).toBe('startup-admin');
    expect(slugify('टिफिन')).toBe('startup-new');
  });

  it('checks startup input, and refuses fundraising fields', async () => {
    const person = await h.signIn('new@example.com');
    await h.call(person, 'PATCH', '/me', {
      role: 'startup',
      birthDate: '1990-01-01',
      country: 'IN',
      consents: person.account.requiredConsents,
    });
    for (const bad of [
      { cadenceDays: 0 },
      { cadenceDays: 15 },
      { cadenceDays: 1.5 },
      { timeZone: 'Mars/Base' },
      { timeZone: '+05:30' },
      { stage: 'seed' },
      { sector: 'x' },
      { name: '' },
      { websiteUrl: 'http://plain.example' },
      { websiteUrl: 'javascript:alert(1)' },
      { valuation: 5 },
      { roundSize: 1 },
    ]) {
      expect([
        bad,
        (await h.call(person, 'POST', '/startups', { ...startupInput, ...bad })).status,
      ]).toEqual([bad, 400]);
    }
    expect(
      (await h.call(person, 'POST', '/startups', { ...startupInput, cadenceDays: 14 })).status,
    ).toBe(201);
  });

  it('shows a guest the public profile and nothing private', async () => {
    const founder = await h.founder();
    const { status, body } = await h.call(null, 'GET', `/startups/${founder.slug}`);
    expect(status).toBe(200);
    startupProfileSchema.strict().parse(body);
    const text = JSON.stringify(body);
    expect(text).not.toContain('@example.com');
    expect(text).not.toContain(founder.id);
  });

  it('hides a hidden startup from everyone but its team', async () => {
    const [founder, investor] = [await h.founder(), await h.investor()];
    await h.call(founder, 'PATCH', `/startups/${founder.startupId}`, { hidden: true });
    expect((await h.call(null, 'GET', `/startups/${founder.slug}`)).status).toBe(404);
    expect((await h.call(investor, 'GET', `/startups/${founder.slug}`)).status).toBe(404);
    expect((await h.call(founder, 'GET', `/startups/${founder.slug}`)).status).toBe(200);
    await h.call(founder, 'PATCH', `/startups/${founder.startupId}`, { hidden: false });
    expect((await h.call(null, 'GET', `/startups/${founder.slug}`)).status).toBe(200);
  });

  it('submits an investor for review only with LinkedIn and two investments', async () => {
    const thin = await h.investor('Thin', { pastInvestments: [{ company: 'One', year: 2020 }] });
    expect(await h.call(thin, 'POST', '/investor-profile/submit')).toMatchObject({
      status: 422,
      body: { error: 'past_investments_needed' },
    });
    const unlinked = await h.investor('Unlinked', { linkedinUrl: null });
    expect((await h.call(unlinked, 'POST', '/investor-profile/submit')).body.error).toBe(
      'linkedin_needed',
    );
    const full = await h.investor();
    expect((await h.call(full, 'POST', '/investor-profile/submit')).body.verification).toBe(
      'pending',
    );
    expect((await h.call(full, 'POST', '/investor-profile/submit')).body.verification).toBe(
      'pending',
    );
  });

  it('drops verification when the checked claims change, not when the bio does', async () => {
    const investor = await h.investor();
    await h.test.db.investorProfile.update({
      where: { userId: investor.id },
      data: { verification: 'verified' },
    });
    const put = (change: object) =>
      h.call(investor, 'PUT', '/investor-profile', { ...investorInput, ...change });
    expect((await put({ bio: 'New bio' })).body.verification).toBe('verified');
    expect(
      (
        await put({
          pastInvestments: [
            { company: 'Invented', year: 2024 },
            { company: 'Other', year: 2024 },
          ],
        })
      ).body.verification,
    ).toBe('unverified');
  });

  it('accepts only LinkedIn addresses as LinkedIn', async () => {
    const investor = await h.investor();
    const put = (linkedinUrl: string) =>
      h.call(investor, 'PUT', '/investor-profile', { ...investorInput, linkedinUrl });
    expect((await put('https://linkedin.com.evil.example/in/x')).status).toBe(400);
    expect((await put('https://in.linkedin.com/in/x')).status).toBe(200);
  });

  it('deletes an owner with the startup, and leaves no personal data', async () => {
    const founder = await h.founder('Very Unusual Name');
    await h.call(null, 'POST', '/auth/email/start', { email: founder.account.email });
    expect((await h.call(founder, 'DELETE', '/me')).status).toBe(204);
    expect((await h.call(founder, 'GET', '/me')).status).toBe(401);
    expect(
      (await h.call(null, 'POST', '/auth/refresh', { refreshToken: founder.refreshToken })).status,
    ).toBe(401);
    expect((await h.call(null, 'GET', `/startups/${founder.slug}`)).status).toBe(404);
    const { db } = h.test;
    const left = JSON.stringify([
      await db.user.findMany(),
      await db.authIdentity.findMany(),
      await db.refreshToken.findMany(),
      await db.emailCode.findMany(),
      await db.consent.findMany(),
      await db.startup.findMany(),
      await db.startupMember.findMany(),
      await db.auditLog.findMany(),
    ]);
    expect(left).not.toContain('Very Unusual Name');
    expect(left).not.toContain('@example.com');
  });
});

describe('age', () => {
  it('counts from the birthday itself', () => {
    expect(isAdult('2008-12-23', new Date('2026-12-23T13:00:00Z'))).toBe(true);
    expect(isAdult('2008-12-24', new Date('2026-12-23T13:00:00Z'))).toBe(false);
    expect(isAdult('2008-12-23', new Date('2026-12-22T23:00:00Z'))).toBe(false);
  });
});
