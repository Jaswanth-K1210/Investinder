import type { Tokens } from '@investinder/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryTokenStore, createRealClient, createTransport } from './index';

const start = Date.parse('2026-12-23T00:00:00Z');
const make = (n: number, at = start): Tokens => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: new Date(at + 15 * 60_000).toISOString(),
  refreshToken: `refresh-${n}-${'x'.repeat(20)}`,
});

async function setup(answer: (url: string, auth: string | null) => Response) {
  const tokens = createMemoryTokenStore();
  await tokens.save(make(1));
  const calls: string[] = [];
  const onSignedOut = vi.fn();
  const clock = { now: start };
  const transport = createTransport({
    baseUrl: 'http://api.test/',
    tokens,
    onSignedOut,
    now: () => new Date(clock.now),
    fetch: async (input, init) => {
      const url = String(input).replace('http://api.test', '');
      const auth = new Headers(init?.headers).get('authorization');
      calls.push(`${url} ${auth ?? 'guest'}`);
      return answer(url, auth);
    },
  });
  return { transport, tokens, calls, onSignedOut, clock };
}

describe('transport', () => {
  it('refreshes once for many requests at the same time', async () => {
    const { transport, calls, clock, tokens } = await setup((url) =>
      Response.json(url === '/auth/refresh' ? make(2, start + 900_000) : { ok: true }),
    );
    clock.now += 15 * 60_000;
    await Promise.all([1, 2, 3].map((n) => transport.request('GET', `/x${n}`)));
    expect(calls.filter((call) => call.startsWith('/auth/refresh'))).toHaveLength(1);
    expect(calls.filter((call) => call.endsWith('Bearer access-2'))).toHaveLength(3);
    expect((await tokens.load())?.accessToken).toBe('access-2');
  });
  it('tries again after a surprise 401', async () => {
    const { transport } = await setup((url, auth) =>
      url === '/auth/refresh'
        ? Response.json(make(2))
        : auth === 'Bearer access-2'
          ? Response.json({ ok: true })
          : Response.json({ error: 'sign_in_needed' }, { status: 401 }),
    );
    expect(await transport.request('GET', '/me')).toEqual({ ok: true });
  });
  it('signs out when the refresh is refused, but not when offline', async () => {
    const refused = await setup(() => Response.json({ error: 'session_ended' }, { status: 401 }));
    await expect(refused.transport.request('GET', '/me')).rejects.toMatchObject({
      code: 'unauthorized',
    });
    expect(refused.onSignedOut).toHaveBeenCalledTimes(1);
    expect(await refused.tokens.load()).toBeNull();

    const offline = await setup(() => {
      throw new TypeError('network');
    });
    offline.clock.now += 15 * 60_000;
    await expect(offline.transport.request('GET', '/me')).rejects.toMatchObject({
      code: 'offline',
    });
    expect(await offline.tokens.load()).not.toBeNull();
  });
  it('passes on the reason and retry time', async () => {
    const { transport } = await setup(() =>
      Response.json({ error: 'too_soon', retryAt: '2027-01-01T00:00:00.000Z' }, { status: 409 }),
    );
    await expect(transport.request('POST', '/x', {})).rejects.toMatchObject({
      code: 'conflict',
      reason: 'too_soon',
      retryAt: '2027-01-01T00:00:00.000Z',
    });
  });
  it('forgets the tokens after signing out everywhere, and keeps them when that failed', async () => {
    const online = await setup(() => new Response(null, { status: 204 }));
    await createRealClient(online.transport).auth.signOutEverywhere();
    expect(online.calls).toEqual(['/auth/logout-everywhere Bearer access-1']);
    expect(await online.tokens.load()).toBeNull();

    const offline = await setup(() => {
      throw new TypeError('network');
    });
    await expect(
      createRealClient(offline.transport).auth.signOutEverywhere(),
    ).rejects.toMatchObject({ code: 'offline' });
    expect(await offline.tokens.load()).not.toBeNull();
  });
});
