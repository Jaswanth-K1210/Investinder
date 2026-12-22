import type {
  Account,
  CreateStartup,
  PutInvestorProfile,
  SignInResult,
} from '@investinder/contracts';
import { openTestDb, type TestDb } from '@investinder/db/testing';
import { createMemoryMailer, type MemoryMailer } from '@investinder/server';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../app';
import type { Identity, SignInProviders } from '../auth/providers';
import { readConfig, type ApiConfig } from '../config';
import { HttpError } from '../errors';

export const START = new Date('2026-12-23T06:00:00Z');

/** Accepts tokens like "fake:<provider id>:<email>:<name>:padding" instead of calling a provider. */
function fakeProviders(): SignInProviders {
  const read = (provider: Identity['provider'], token: string): Identity => {
    const [kind, id, email, name] = token.split(':');
    if (kind !== 'fake' || !id) throw new HttpError(401, 'sign_in_failed');
    return { provider, providerId: id, verifiedEmail: email || null, name: name ?? '' };
  };
  return {
    google: { verify: async ({ idToken }) => read('google', idToken) },
    apple: { verify: async ({ idToken }) => read('apple', idToken) },
    linkedin: { exchange: async ({ code }) => read('linkedin', code) },
  };
}

export interface Person {
  id: string;
  token: string;
  refreshToken: string;
  account: Account;
}
export interface Reply<Body> {
  status: number;
  body: Body;
}

export interface Harness {
  app: FastifyInstance;
  test: TestDb;
  mailer: MemoryMailer;
  config: ApiConfig;
  /** Moves the clock that the API sees. */
  clock: { now: Date; forward(ms: number): void };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read many different bodies
  call<Body = any>(
    as: Person | null,
    method: InjectOptions['method'],
    url: string,
    payload?: object,
  ): Promise<Reply<Body>>;
  signIn(email: string, name?: string): Promise<Person>;
  founder(
    name?: string,
    startup?: Partial<CreateStartup>,
  ): Promise<Person & { startupId: string; slug: string }>;
  investor(
    name?: string,
    profile?: Partial<PutInvestorProfile>,
  ): Promise<Person & { investorId: string }>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export const startupInput: CreateStartup = {
  name: 'Tiffinloop',
  oneLiner: 'Reusable lunch boxes for offices',
  sector: 'climate',
  stage: 'launched',
  city: 'Hyderabad',
  timeZone: 'Asia/Kolkata',
  cadenceDays: 1,
};
export const investorInput: PutInvestorProfile = {
  thesis: 'Everyday infrastructure for small shops',
  linkedinUrl: 'https://www.linkedin.com/in/sample',
  sectors: ['climate'],
  stages: ['launched'],
  pastInvestments: [
    { company: 'Sample Works 1', year: 2021 },
    { company: 'Sample Works 2', year: 2023 },
  ],
};

export async function createHarness(env: Record<string, string> = {}): Promise<Harness> {
  const test = await openTestDb();
  const mailer = createMemoryMailer();
  const config = readConfig({ NODE_ENV: 'test', ...env });
  const clock = {
    now: START,
    forward(ms: number) {
      clock.now = new Date(clock.now.getTime() + ms);
    },
  };
  const app = await buildApp({
    db: test.db,
    mailer,
    config,
    providers: fakeProviders(),
    now: () => clock.now,
  });
  let people = 0;

  const call: Harness['call'] = async (as, method, url, payload) => {
    const response = await app.inject({
      method: method!,
      url,
      ...(payload ? { payload } : {}),
      headers: as ? { authorization: `Bearer ${as.token}` } : {},
    });
    return { status: response.statusCode, body: response.body ? response.json() : null } as never;
  };
  async function expectOk<Body>(reply: Promise<Reply<Body>>): Promise<Body> {
    const { status, body } = await reply;
    if (status >= 300) throw new Error(`Setup failed: ${status} ${JSON.stringify(body)}`);
    return body;
  }
  async function signIn(email: string, name = 'Asha'): Promise<Person> {
    const { tokens, account } = await expectOk(
      call<SignInResult>(null, 'POST', '/auth/google', {
        idToken: `fake:g-${email}:${email}:${name}:padding-padding`,
        nonce: 'n'.repeat(16),
      }),
    );
    return {
      id: account.id,
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      account,
    };
  }
  async function join(role: 'startup' | 'investor', name: string): Promise<Person> {
    const person = await signIn(`person${(people += 1)}@example.com`, name);
    await expectOk(
      call(person, 'PATCH', '/me', {
        role,
        birthDate: '1990-01-01',
        country: 'IN',
        consents: person.account.requiredConsents,
      }),
    );
    return person;
  }
  return {
    app,
    test,
    mailer,
    config,
    clock,
    call,
    signIn,
    async founder(name = 'Asha', startup = {}) {
      const person = await join('startup', name);
      const created = await expectOk(
        call(person, 'POST', '/startups', { ...startupInput, ...startup }),
      );
      return { ...person, startupId: created.id, slug: created.slug };
    },
    async investor(name = 'Meera', profile = {}) {
      const person = await join('investor', name);
      const saved = await expectOk(
        call(person, 'PUT', '/investor-profile', { ...investorInput, ...profile }),
      );
      return { ...person, investorId: saved.id };
    },
    async reset() {
      await test.reset();
      mailer.sent.length = 0;
      clock.now = START;
    },
    async close() {
      await app.close();
      await test.close();
    },
  };
}
