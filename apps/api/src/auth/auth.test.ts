import {
  exportJWK,
  generateKeyPair,
  SignJWT,
  createLocalJWKSet,
  type CryptoKey,
  type JWTVerifyGetKey,
} from 'jose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../testing/harness';
import { createIdTokenVerifier, linkedinVerifier } from './providers';

const MINUTE = 60_000;
const DAY = 86_400_000;
const nonce = 'n'.repeat(16);

describe('sign-in', () => {
  let h: Harness;
  beforeAll(async () => void (h = await createHarness()));
  afterEach(() => h.reset());
  afterAll(() => h.close());
  const google = (id: string, email: string) =>
    h.call(null, 'POST', '/auth/google', {
      idToken: `fake:${id}:${email}:Asha:padding-padding`,
      nonce,
    });
  const refresh = (refreshToken: string) => h.call(null, 'POST', '/auth/refresh', { refreshToken });
  const codeFrom = (n = -1) => /code is (\d{6})/.exec(h.mailer.sent.at(n)!.text)![1]!;

  it('works with all four methods, and joins accounts by verified email', async () => {
    const ids = new Set<string>();
    ids.add((await google('g1', 'asha@example.com')).body.account.id);
    ids.add(
      (
        await h.call(null, 'POST', '/auth/apple', {
          idToken: 'fake:a1:asha@example.com::padding-padding',
          nonce,
        })
      ).body.account.id,
    );
    ids.add(
      (
        await h.call(null, 'POST', '/auth/linkedin', {
          code: 'fake:l1:asha@example.com:Asha',
          redirectUri: 'investinder://x',
        })
      ).body.account.id,
    );
    await h.call(null, 'POST', '/auth/email/start', { email: 'Asha@Example.com' });
    ids.add(
      (
        await h.call(null, 'POST', '/auth/email/verify', {
          email: 'asha@example.com',
          code: codeFrom(),
        })
      ).body.account.id,
    );
    expect(ids.size).toBe(1);
    expect([...ids][0]).toBeTruthy();
  });

  it('does not trust an address the provider has not verified', async () => {
    await google('g1', 'asha@example.com');
    expect(await google('attacker', '')).toMatchObject({
      status: 422,
      body: { error: 'verified_email_needed' },
    });
  });

  it('keeps access tokens for 15 minutes', async () => {
    const person = await h.signIn('asha@example.com');
    h.clock.forward(15 * MINUTE - 1000);
    expect((await h.call(person, 'GET', '/me')).status).toBe(200);
    h.clock.forward(2000);
    expect((await h.call(person, 'GET', '/me')).status).toBe(401);
  });

  it('rotates refresh tokens, and ends the session when an old one is used again', async () => {
    const person = await h.signIn('asha@example.com');
    const other = await h.signIn('asha@example.com');
    const second = await refresh(person.refreshToken);
    expect(second.status).toBe(200);
    expect((await refresh(person.refreshToken)).status).toBe(401);
    expect((await refresh(second.body.refreshToken)).status).toBe(401);
    // Another device is another session and carries on.
    expect((await refresh(other.refreshToken)).status).toBe(200);
  });

  it('stores refresh tokens and codes only as hashes', async () => {
    const person = await h.signIn('asha@example.com');
    await h.call(null, 'POST', '/auth/email/start', { email: 'asha@example.com' });
    const stored = JSON.stringify([
      await h.test.db.refreshToken.findMany(),
      await h.test.db.emailCode.findMany(),
    ]);
    expect(stored).not.toContain(person.refreshToken);
    expect(stored).not.toContain(codeFrom());
  });

  it('ends a session on logout and after 60 days', async () => {
    const [a, b] = [await h.signIn('a@example.com'), await h.signIn('b@example.com')];
    expect(
      (await h.call(null, 'POST', '/auth/logout', { refreshToken: a.refreshToken })).status,
    ).toBe(204);
    expect((await refresh(a.refreshToken)).status).toBe(401);
    h.clock.forward(60 * DAY);
    expect((await refresh(b.refreshToken)).status).toBe(401);
  });

  it('signs one person out everywhere, and nobody else', async () => {
    const [phone, laptop] = [await h.signIn('a@example.com'), await h.signIn('a@example.com')];
    const other = await h.signIn('b@example.com');
    expect((await h.call(null, 'POST', '/auth/logout-everywhere')).status).toBe(401);
    expect((await h.call(phone, 'POST', '/auth/logout-everywhere')).status).toBe(204);
    expect((await refresh(phone.refreshToken)).status).toBe(401);
    expect((await refresh(laptop.refreshToken)).status).toBe(401);
    expect((await refresh(other.refreshToken)).status).toBe(200);
    // Signing in again starts a session that works.
    expect((await refresh((await h.signIn('a@example.com')).refreshToken)).status).toBe(200);
  });

  it('accepts a code once, for 10 minutes, with 5 tries', async () => {
    const email = 'asha@example.com';
    const start = () => h.call(null, 'POST', '/auth/email/start', { email });
    const verify = (code: string) => h.call(null, 'POST', '/auth/email/verify', { email, code });
    await start();
    const code = codeFrom();
    const wrong = code === '000000' ? '000001' : '000000';
    expect((await verify(wrong)).status).toBe(401);
    expect((await verify(code)).status).toBe(200);
    expect((await verify(code)).status).toBe(401);

    await start();
    const late = codeFrom();
    h.clock.forward(10 * MINUTE);
    expect((await verify(late)).status).toBe(401);

    await start();
    for (let i = 0; i < 5; i += 1) await verify(wrong);
    expect((await verify(codeFrom())).status).toBe(401);
  });

  it('sends at most 5 codes an hour to one address', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1)
      statuses.push(
        (await h.call(null, 'POST', '/auth/email/start', { email: 'x@example.com' })).status,
      );
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
  });

  it('lets existing people in, and nobody new, while registration is closed', async () => {
    await h.signIn('old@example.com');
    h.config.registrationOpen = false;
    try {
      expect((await google('g-old@example.com', 'old@example.com')).status).toBe(200);
      expect(await google('new', 'new@example.com')).toMatchObject({
        status: 403,
        body: { error: 'registration_closed' },
      });
    } finally {
      h.config.registrationOpen = true;
    }
  });
});

describe('identity tokens', () => {
  let privateKey: CryptoKey;
  let keys: JWTVerifyGetKey;
  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    keys = createLocalJWKSet({
      keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' }],
    });
  });
  const sign = (
    claims: Record<string, unknown>,
    audience = 'our-app',
    issuer = 'https://accounts.google.com',
    key = privateKey,
  ) =>
    new SignJWT({ email: 'Asha@Example.com', email_verified: true, nonce, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setSubject('123')
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key);
  const verifier = () =>
    createIdTokenVerifier('google', {
      issuer: 'https://accounts.google.com',
      audience: ['our-app'],
      keys,
    });

  it('accepts a real token and reads the verified address', async () => {
    expect(await verifier().verify({ idToken: await sign({}), nonce })).toEqual({
      provider: 'google',
      providerId: '123',
      verifiedEmail: 'asha@example.com',
      name: '',
    });
    expect(
      (await verifier().verify({ idToken: await sign({ email_verified: 'true' }), nonce }))
        .verifiedEmail,
    ).toBe('asha@example.com');
    expect(
      (await verifier().verify({ idToken: await sign({ email_verified: false }), nonce }))
        .verifiedEmail,
    ).toBeNull();
  });
  it('refuses another app, another issuer, another key and a replayed nonce', async () => {
    const stranger = (await generateKeyPair('RS256')).privateKey;
    for (const idToken of [
      await sign({}, 'other-app'),
      await sign({}, 'our-app', 'https://evil.example'),
      await sign({}, 'our-app', 'https://accounts.google.com', stranger),
      await sign({ nonce: 'someone-elses-nonce' }),
      'not.a.token',
    ]) {
      await expect(verifier().verify({ idToken, nonce })).rejects.toMatchObject({
        reason: 'sign_in_failed',
      });
    }
  });
  it('exchanges a LinkedIn code on the server, for listed addresses only', async () => {
    const idToken = await sign({ name: 'Meera Rao' }, 'li-client', 'https://www.linkedin.com');
    let sent = '';
    const linkedin = linkedinVerifier({
      clientId: 'li-client',
      clientSecret: 'li-secret',
      redirectUris: ['investinder://auth'],
      keys,
      fetch: async (_url, init) => {
        sent = String(init?.body);
        return Response.json({ id_token: idToken });
      },
    });
    expect((await linkedin.exchange({ code: 'c', redirectUri: 'investinder://auth' })).name).toBe(
      'Meera Rao',
    );
    expect(sent).toContain('client_secret=li-secret');
    await expect(
      linkedin.exchange({ code: 'c', redirectUri: 'https://evil.example' }),
    ).rejects.toMatchObject({ reason: 'sign_in_failed' });
  });
});
