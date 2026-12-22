import { healthSchema } from '@investinder/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readConfig } from './config';
import { createHarness, type Harness } from './testing/harness';

describe('api', () => {
  let h: Harness;
  beforeAll(async () => void (h = await createHarness({ WEB_ORIGINS: 'http://localhost:8081' })));
  afterAll(() => h.close());

  it('GET /health matches the contract', async () => {
    const { status, body } = await h.call(null, 'GET', '/health');
    expect(status).toBe(200);
    expect(healthSchema.parse(body).time).toBe('2026-12-23T06:00:00.000Z');
  });
  it('allows only listed web origins', async () => {
    const ask = (origin: string) => h.app.inject({ url: '/health', headers: { origin } });
    expect((await ask('http://localhost:8081')).headers['access-control-allow-origin']).toBe(
      'http://localhost:8081',
    );
    expect(
      (await ask('https://evil.example')).headers['access-control-allow-origin'],
    ).toBeUndefined();
  });
  it('answers unknown paths and broken JSON without details', async () => {
    expect(await h.call(null, 'GET', '/nope')).toEqual({
      status: 404,
      body: { error: 'not_found', retryAt: null },
    });
    const broken = await h.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    expect([broken.statusCode, broken.json().error]).toEqual([400, 'invalid:body']);
  });
  it('limits how often sign-in can be tried', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i += 1) {
      statuses.push(
        (
          await h.call(null, 'POST', '/auth/google', {
            idToken: 'wrong-token-wrong-token',
            nonce: 'n'.repeat(16),
          })
        ).status,
      );
    }
    expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
  it('counts signed-in people on their own, because phones share network addresses', async () => {
    const [busy, other] = [await h.signIn('busy@example.com'), await h.signIn('other@example.com')];
    let status = 200;
    for (let i = 0; i < 310 && status !== 429; i += 1)
      status = (await h.call(busy, 'GET', '/me')).status;
    expect(status).toBe(429);
    expect((await h.call(other, 'GET', '/me')).status).toBe(200);
  });
});

describe('config', () => {
  it('refuses a bad port, and production without a secret', () => {
    expect(() => readConfig({ API_PORT: 'abc' })).toThrow();
    expect(() => readConfig({ NODE_ENV: 'production' })).toThrow('AUTH_SECRET');
  });
  it('treats blank settings as not set, so a copied .env.example starts', () => {
    const config = readConfig({ AUTH_SECRET: '', LINKEDIN_CLIENT_ID: ' ', MAIL_FROM: '' });
    expect(config).toMatchObject({ linkedin: null, mail: null, registrationOpen: true });
    expect(() => readConfig({ NODE_ENV: 'production', AUTH_SECRET: '' })).toThrow('AUTH_SECRET');
  });
  it('refuses production without a real email sender, so codes never land in logs', () => {
    expect(() => readConfig({ NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(32) })).toThrow(
      'MAIL_FROM',
    );
  });
  it('starts production with registration closed and India only', () => {
    const config = readConfig({
      NODE_ENV: 'production',
      AUTH_SECRET: 'x'.repeat(32),
      MAIL_FROM: 'hello@example.com',
    });
    expect(config.registrationOpen).toBe(false);
    expect(config.signUpCountries).toEqual(['IN']);
  });
});
