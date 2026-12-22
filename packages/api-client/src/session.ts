import { tokensSchema, type Tokens } from '@investinder/contracts';
import { ApiError, type ApiErrorCode } from './error';

/** Where tokens are kept: secure storage on a phone, memory in tests. */
export interface TokenStore {
  load(): Promise<Tokens | null>;
  save(tokens: Tokens | null): Promise<void>;
}

export interface TransportOptions {
  baseUrl: string;
  tokens: TokenStore;
  fetch?: typeof fetch;
  now?: () => Date;
  /** Called once when the server ends the session. */
  onSignedOut?: () => void;
}

export interface Transport {
  request<Result>(
    method: string,
    path: string,
    body?: unknown,
    options?: { guest?: boolean },
  ): Promise<Result>;
  setTokens(tokens: Tokens | null): Promise<void>;
  /** Forgets the tokens here first, so signing out works offline too. */
  signOut(): Promise<void>;
}

const CODES: Record<number, ApiErrorCode> = {
  400: 'invalid',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'invalid',
  429: 'rate_limited',
};
/** Refresh slightly early, so a request never leaves with a token that dies on the way. */
const EARLY_MS = 30_000;

export function createTransport(options: TransportOptions): Transport {
  const { tokens, onSignedOut, now = () => new Date() } = options;
  const send = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/+$/, '');
  let refreshing: Promise<Tokens | null> | undefined;

  async function call(
    method: string,
    path: string,
    body: unknown,
    accessToken: string | null,
  ): Promise<Response> {
    try {
      return await send(`${base}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new ApiError('offline');
    }
  }

  async function toError(response: Response): Promise<ApiError> {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      retryAt?: string | null;
    } | null;
    return new ApiError(CODES[response.status] ?? 'server', body?.error, body?.retryAt ?? null);
  }

  async function refresh(old: Tokens): Promise<Tokens | null> {
    const response = await call('POST', '/auth/refresh', { refreshToken: old.refreshToken }, null);
    if (response.status === 401) {
      await tokens.save(null);
      onSignedOut?.();
      return null;
    }
    if (!response.ok) throw await toError(response);
    const next = tokensSchema.parse(await response.json());
    await tokens.save(next);
    return next;
  }

  /** Requests that need a new token at the same time share one refresh: a second would end the session. */
  function refreshOnce(): Promise<Tokens | null> {
    refreshing ??= (async () => {
      const current = await tokens.load();
      return current && refresh(current);
    })().finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  }

  return {
    async request<Result>(
      method: string,
      path: string,
      body?: unknown,
      { guest = false } = {},
    ): Promise<Result> {
      let current = guest ? null : await tokens.load();
      if (current && Date.parse(current.accessTokenExpiresAt) - EARLY_MS <= now().getTime())
        current = await refreshOnce();
      let response = await call(method, path, body, current?.accessToken ?? null);
      if (response.status === 401 && current) {
        const latest = await tokens.load();
        const next =
          latest && latest.accessToken !== current.accessToken ? latest : await refreshOnce();
        if (next) response = await call(method, path, body, next.accessToken);
      }
      if (!response.ok) throw await toError(response);
      return (response.status === 204 ? undefined : await response.json()) as Result;
    },
    setTokens: (next) => tokens.save(next),
    async signOut() {
      const current = await tokens.load();
      await tokens.save(null);
      if (current)
        await call('POST', '/auth/logout', { refreshToken: current.refreshToken }, null).catch(
          () => undefined,
        );
    },
  };
}

export function createMemoryTokenStore(): TokenStore {
  let value: Tokens | null = null;
  return {
    load: async () => value,
    save: async (next) => {
      value = next;
    },
  };
}
