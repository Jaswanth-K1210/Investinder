import { healthSchema } from '@investinder/contracts';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app';
import { readConfig } from './config';

describe('api', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({
      webOrigins: ['http://localhost:8081'],
      now: () => new Date('2026-12-23T00:00:00Z'),
    });
  });
  afterAll(() => app.close());

  it('GET /health matches the contract', async () => {
    const response = await app.inject('/health');
    expect(response.statusCode).toBe(200);
    expect(healthSchema.parse(response.json()).time).toBe('2026-12-23T00:00:00.000Z');
  });

  it('allows only listed web origins', async () => {
    const ask = (origin: string) => app.inject({ url: '/health', headers: { origin } });
    const allowed = await ask('http://localhost:8081');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:8081');
    const refused = await ask('https://evil.example');
    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('refuses a bad port at start', () => {
    expect(() => readConfig({ API_PORT: 'abc' })).toThrow();
    expect(readConfig({}).API_PORT).toBe(4000);
  });
});
