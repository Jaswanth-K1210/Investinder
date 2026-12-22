import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, investorInput, startupInput, type Harness } from './testing/harness';

describe('permissions', () => {
  let h: Harness;
  beforeAll(async () => void (h = await createHarness()));
  afterAll(() => h.close());

  it('refuses guests on every private route', async () => {
    for (const [method, url] of [
      ['GET', '/me'],
      ['PATCH', '/me'],
      ['DELETE', '/me'],
      ['POST', '/startups'],
      ['PATCH', '/startups/x'],
      ['PUT', '/investor-profile'],
      ['POST', '/investor-profile/submit'],
    ] as const) {
      expect([
        url,
        (await h.call(null, method, url, method === 'GET' || method === 'DELETE' ? undefined : {}))
          .status,
      ]).toEqual([url, 401]);
    }
  });

  it('refuses an invented or altered token', async () => {
    const person = await h.signIn('token@example.com');
    const altered = `${person.token.slice(0, -3)}abc`;
    expect((await h.call({ ...person, token: altered }, 'GET', '/me')).status).toBe(401);
    expect((await h.call({ ...person, token: 'x' }, 'GET', '/me')).status).toBe(401);
  });

  it('does not let one startup edit another', async () => {
    const [a, b] = [
      await h.founder('Asha', { name: 'First Co' }),
      await h.founder('Bilal', { name: 'Second Co' }),
    ];
    expect(
      (await h.call(a, 'PATCH', `/startups/${b.startupId}`, { name: 'Taken over' })).status,
    ).toBe(404);
    expect((await h.call(null, 'GET', `/startups/${b.slug}`)).body.name).toBe('Second Co');
    expect(
      (await h.call(a, 'PATCH', `/startups/${a.startupId}`, { name: 'First Co Ltd' })).body.name,
    ).toBe('First Co Ltd');
  });

  it('lets a team member read but not manage the startup', async () => {
    const owner = await h.founder('Owner', { name: 'Team Co' });
    const member = await h.signIn('member@example.com', 'Member');
    await h.call(member, 'PATCH', '/me', {
      role: 'startup',
      birthDate: '1990-01-01',
      country: 'IN',
      consents: member.account.requiredConsents,
    });
    await h.test.db.startupMember.create({
      data: { startupId: owner.startupId, userId: member.id, role: 'member' },
    });
    expect((await h.call(member, 'GET', '/me')).body.startup.role).toBe('member');
    expect(
      await h.call(member, 'PATCH', `/startups/${owner.startupId}`, { name: 'No' }),
    ).toMatchObject({ status: 403, body: { error: 'owner_only' } });
  });

  it('keeps each role to its own actions', async () => {
    const [founder, investor] = [await h.founder(), await h.investor()];
    expect((await h.call(founder, 'PUT', '/investor-profile', investorInput)).status).toBe(403);
    expect((await h.call(investor, 'POST', '/startups', startupInput)).status).toBe(403);
    expect(
      (await h.call(investor, 'PATCH', `/startups/${founder.startupId}`, { name: 'No' })).status,
    ).toBe(403);
  });

  it('nobody can make themselves an admin or verified', async () => {
    const person = await h.signIn('sneaky@example.com');
    expect((await h.call(person, 'PATCH', '/me', { role: 'admin' })).status).toBe(400);
    const investor = await h.investor();
    expect(
      (
        await h.call(investor, 'PUT', '/investor-profile', {
          ...investorInput,
          verification: 'verified',
        })
      ).status,
    ).toBe(400);
  });

  it('shuts out a suspended person at once', async () => {
    const person = await h.founder();
    await h.test.db.user.update({ where: { id: person.id }, data: { status: 'suspended' } });
    expect(await h.call(person, 'GET', '/me')).toMatchObject({
      status: 403,
      body: { error: 'suspended' },
    });
    expect(
      (await h.call(null, 'POST', '/auth/refresh', { refreshToken: person.refreshToken })).status,
    ).toBe(401);
  });
});
