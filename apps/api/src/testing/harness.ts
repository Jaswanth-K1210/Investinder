import type {
  Account,
  CreateStartup,
  PutInvestorProfile,
  SignInResult,
  Tokens,
} from '@investinder/contracts';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { openTestDb, type TestDb } from '@investinder/db/testing';
import {
  createLocalStorage,
  createLocalTranscoder,
  createMemoryMailer,
  createMemoryQueue,
  createPostHandlers,
  createStreakHandlers,
  sweepConnections,
  failProcessing,
  type Jobs,
  type LocalStorage,
  type MediaDeps,
  type MemoryMailer,
  type MemoryQueue,
  type Transcoder,
} from '@investinder/server';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp, type AppOptions } from '../app';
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
  storage: LocalStorage;
  queue: MemoryQueue<Jobs>;
  /** The real one, with FFmpeg. Most tests use one that finishes at once and writes nothing. */
  ffmpeg: Transcoder;
  /** What the worker uses. Tests replace parts of it to make processing fail. */
  media: MediaDeps;
  /** Moves the clock, then renews these people's 15 minute sign-ins, as the app does. */
  later(ms: number, ...people: Person[]): Promise<void>;
  /** Runs every job that is due, as the worker would, and reports errors of failed tries. */
  runJobs(): Promise<unknown[]>;
  /** Sends the missing parts of a file. `only` stops early, like a lost connection. */
  upload(
    as: Person,
    postId: string,
    mediaId: string,
    file: Buffer,
    options?: { only?: number },
  ): Promise<void>;
  /** Paths of every stored file. */
  files(): Promise<string[]>;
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

export async function createHarness(
  env: Record<string, string> = {},
  extra: Pick<AppOptions, 'redis'> = {},
): Promise<Harness> {
  const test = await openTestDb();
  const mailer = createMemoryMailer();
  const config = readConfig({ NODE_ENV: 'test', ...env });
  const clock = {
    now: START,
    forward(ms: number) {
      clock.now = new Date(clock.now.getTime() + ms);
    },
  };
  const folder = await mkdtemp(joinPath(tmpdir(), 'investinder-test-'));
  const now = () => clock.now;
  const storage = createLocalStorage({
    folder,
    baseUrl: 'http://localhost/local-storage',
    secret: config.authSecret,
    now,
  });
  const jobErrors: unknown[] = [];
  const queue = createMemoryQueue<Jobs>({
    now,
    onError(job, error) {
      jobErrors.push(error);
      if (job.final && job.name === 'post.process')
        failing.push(failProcessing(media, (job.data as Jobs['post.process']).postId));
    },
  });
  const failing: Promise<void>[] = [];
  const instant: Transcoder = { start: async () => 'instant', status: async () => 'done' };
  const media: MediaDeps = {
    db: test.db,
    storage,
    queue,
    transcoder: instant,
    now,
  };
  const app = await buildApp({
    db: test.db,
    storage,
    localStorage: storage,
    queue,
    mailer,
    config,
    providers: fakeProviders(),
    now,
    ...extra,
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
  let phones = 0;
  /** Each request comes from its own network address, or the sign-in limit would stop the tests. */
  const nextPhone = () => `10.0.${((phones += 1) >> 8) & 255}.${phones & 255}`;
  async function signIn(email: string, name = 'Asha'): Promise<Person> {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/google',
      remoteAddress: nextPhone(),
      payload: {
        idToken: `fake:g-${email}:${email}:${name}:padding-padding`,
        nonce: 'n'.repeat(16),
      },
    });
    if (response.statusCode !== 200) throw new Error(`Sign-in failed: ${response.statusCode}`);
    const { tokens, account } = response.json<SignInResult>();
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
    storage,
    queue,
    media,
    ffmpeg: createLocalTranscoder(storage),
    async later(ms, ...signedIn) {
      clock.forward(ms);
      for (const person of signedIn) {
        const { refreshToken } = person;
        const response = await app.inject({
          method: 'POST',
          url: '/auth/refresh',
          remoteAddress: nextPhone(),
          payload: { refreshToken },
        });
        if (response.statusCode !== 200) throw new Error(`Refresh failed: ${response.statusCode}`);
        const tokens = response.json<Tokens>();
        Object.assign(person, { token: tokens.accessToken, refreshToken: tokens.refreshToken });
      }
    },
    async runJobs() {
      jobErrors.length = 0;
      const handlers = {
        heartbeat: async () => undefined,
        ...createPostHandlers(media),
        ...createStreakHandlers(media),
        'connections.sweep': () => sweepConnections(media),
      };
      await queue.runDue(handlers);
      await Promise.all(failing.splice(0));
      return [...jobErrors];
    },
    async upload(as, postId, mediaId, file, { only = Infinity } = {}) {
      let sent = 0;
      for (;;) {
        const state = await expectOk(call(as, 'POST', `/posts/${postId}/upload-url`, { mediaId }));
        if (state.urls.length === 0) return;
        for (const { part, url } of state.urls) {
          if (sent === only) return;
          const start = (part - 1) * state.partSize;
          const response = await app.inject({
            method: 'PUT',
            url: url.replace('http://localhost', ''),
            headers: { 'content-type': 'application/octet-stream' },
            payload: file.subarray(start, start + state.partSize),
          });
          if (response.statusCode !== 200) throw new Error(`Upload: ${response.statusCode}`);
          sent += 1;
        }
      }
    },
    async files() {
      const all = await readdir(folder, { recursive: true, withFileTypes: true });
      return all.filter((entry) => entry.isFile()).map((entry) => entry.name);
    },
    async reset() {
      media.transcoder = instant;
      await queue.close();
      for (const name of await readdir(folder))
        await rm(joinPath(folder, name), { recursive: true, force: true });
      await test.reset();
      mailer.sent.length = 0;
      clock.now = START;
    },
    async close() {
      await app.close();
      await test.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
