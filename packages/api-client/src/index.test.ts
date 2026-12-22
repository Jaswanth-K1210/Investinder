import { expect, it } from 'vitest';
import { createHttpClient } from './index';

const health = { status: 'ok', service: 'api', time: '2026-12-23T00:00:00.000Z' };

it('reads API health and tolerates a trailing slash', async () => {
  let url = '';
  const client = createHttpClient({
    baseUrl: 'http://api.test/',
    fetch: async (input) => {
      url = String(input);
      return Response.json(health);
    },
  });
  expect(await client.health()).toEqual(health);
  expect(url).toBe('http://api.test/health');
});

it('rejects an error status and an unexpected body', async () => {
  const failing = createHttpClient({
    baseUrl: 'http://x',
    fetch: async () => new Response('', { status: 503 }),
  });
  await expect(failing.health()).rejects.toThrow('503');
  const odd = createHttpClient({
    baseUrl: 'http://x',
    fetch: async () => Response.json({ status: 'no' }),
  });
  await expect(odd.health()).rejects.toThrow();
});
