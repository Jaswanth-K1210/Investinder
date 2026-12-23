import {
  accountSchema,
  cooldownSchema,
  interestSchema,
  matchSchema,
  pageOf,
  reelSchema,
  postDraftSchema,
  streakControlsSchema,
  postSchema,
  uploadStateSchema,
  signInResultSchema,
  startupProfileSchema,
  investorProfileSchema,
  healthSchema,
  type Account,
  type SignInResult,
} from '@investinder/contracts';
import type { ApiClient } from './client';
import { ApiError } from './error';
import type { Transport } from './session';

/** Parts of the API that a later phase builds. They fail clearly instead of pretending. */
function later<Shape extends object>(names: (keyof Shape & string)[]): Shape {
  const refuse = () => Promise.reject(new ApiError('server', 'not_built_yet'));
  return Object.fromEntries(names.map((name) => [name, refuse])) as Shape;
}

interface Schema<Value> {
  safeParse(input: unknown): { success: true; data: Value } | { success: false };
}

/** The real client. Every answer is checked against its contract before a screen sees it. */
export function createRealClient(transport: Transport): ApiClient {
  async function ask<Value>(
    schema: Schema<Value>,
    method: string,
    path: string,
    body?: unknown,
    options?: { guest?: boolean },
  ): Promise<Value> {
    const result = schema.safeParse(await transport.request(method, path, body, options));
    if (!result.success) throw new ApiError('server', 'unexpected_answer');
    return result.data;
  }
  async function signIn(path: string, body: unknown): Promise<Account> {
    const { tokens, account }: SignInResult = await ask(signInResultSchema, 'POST', path, body, {
      guest: true,
    });
    await transport.setTokens(tokens);
    return account;
  }
  const id = encodeURIComponent;
  const reels = (feed: string, cursor?: string | null) =>
    ask(pageOf(reelSchema), 'GET', `/feed/${feed}${cursor ? `?cursor=${id(cursor)}` : ''}`);
  const answer = (interestId: string, action: string) =>
    ask(interestSchema, 'POST', `/interests/${id(interestId)}/${action}`);

  return {
    health: () => ask(healthSchema, 'GET', '/health', undefined, { guest: true }),
    auth: {
      startEmail: (email) =>
        transport.request('POST', '/auth/email/start', { email }, { guest: true }),
      verifyEmail: (email, code) => signIn('/auth/email/verify', { email, code }),
      withIdToken: (provider, input) => signIn(`/auth/${provider}`, input),
      withLinkedIn: (input) => signIn('/auth/linkedin', input),
      signOut: () => transport.signOut(),
      signOutEverywhere: async () => {
        await transport.request('POST', '/auth/logout-everywhere');
        await transport.setTokens(null);
      },
    },
    account: {
      get: () => ask(accountSchema, 'GET', '/me'),
      update: (change) => ask(accountSchema, 'PATCH', '/me', change),
      remove: async () => {
        await transport.request('DELETE', '/me');
        await transport.setTokens(null);
      },
      saveInvestor: (profile) => ask(investorProfileSchema, 'PUT', '/investor-profile', profile),
      submitInvestor: () => ask(investorProfileSchema, 'POST', '/investor-profile/submit'),
    },
    startups: {
      create: (startup) => ask(startupProfileSchema, 'POST', '/startups', startup),
      update: (startupId, change) =>
        ask(startupProfileSchema, 'PATCH', `/startups/${id(startupId)}`, change),
      get: (slug) => ask(startupProfileSchema, 'GET', `/startups/${id(slug)}`),
      posts: (slug, cursor) =>
        ask(
          pageOf(postSchema),
          'GET',
          `/startups/${id(slug)}/posts${cursor ? `?cursor=${id(cursor)}` : ''}`,
        ),
      follow: (startupId) => transport.request('PUT', `/startups/${id(startupId)}/follow`),
      unfollow: (startupId) => transport.request('DELETE', `/startups/${id(startupId)}/follow`),
      pass: (startupId) => ask(cooldownSchema, 'POST', `/startups/${id(startupId)}/pass`),
    },
    feed: {
      discover: (cursor) => reels('discover', cursor),
      following: (cursor) => reels('following', cursor),
    },
    interests: {
      express: (startupId, postId) =>
        ask(interestSchema, 'POST', `/startups/${id(startupId)}/interest`, { postId }),
      list: () => ask(interestSchema.array(), 'GET', '/interests'),
      accept: (interestId) => answer(interestId, 'accept'),
      decline: (interestId) => answer(interestId, 'decline'),
      withdraw: (interestId) => answer(interestId, 'withdraw'),
    },
    cooldowns: { list: () => ask(cooldownSchema.array(), 'GET', '/cooldowns') },
    views: { send: (events) => transport.request('POST', '/events/views', { events }) },
    matches: {
      ...later<ApiClient['matches']>([
        'get',
        'unmatch',
        'messages',
        'send',
        'markRead',
        'meetings',
        'proposeMeeting',
      ]),
      list: () => ask(matchSchema.array(), 'GET', '/matches'),
    },
    meetings: later(['choose', 'cancel']),
    posts: {
      create: (post) => ask(postDraftSchema, 'POST', '/posts', post),
      uploadUrls: (postId, mediaId) =>
        ask(uploadStateSchema, 'POST', `/posts/${id(postId)}/upload-url`, { mediaId }),
      publish: (postId) => ask(postSchema, 'POST', `/posts/${id(postId)}/publish`),
      edit: (postId, change) => ask(postSchema, 'PATCH', `/posts/${id(postId)}`, change),
      remove: (postId) => transport.request('DELETE', `/posts/${id(postId)}`),
    },
    streak: {
      controls: () => ask(streakControlsSchema, 'GET', '/me/streak'),
      useShield: (closedAt) => ask(streakControlsSchema, 'POST', '/me/streak/shield', { closedAt }),
      changeCadence: (next) => ask(streakControlsSchema, 'POST', '/me/streak/cadence', next),
    },
    analytics: later(['startup']),
  };
}
