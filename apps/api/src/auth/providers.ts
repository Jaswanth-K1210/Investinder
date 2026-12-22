import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { HttpError } from '../errors';

export interface Identity {
  provider: 'google' | 'linkedin' | 'apple';
  providerId: string;
  /** Null unless the provider says that this person controls the address. */
  verifiedEmail: string | null;
  name: string;
}

export interface IdTokenVerifier {
  verify(input: { idToken: string; nonce: string }): Promise<Identity>;
}
export interface CodeVerifier {
  exchange(input: { code: string; redirectUri: string }): Promise<Identity>;
}
export interface SignInProviders {
  google?: IdTokenVerifier;
  apple?: IdTokenVerifier;
  linkedin?: CodeVerifier;
}

const refuse = () => new HttpError(401, 'sign_in_failed');

function toIdentity(provider: Identity['provider'], payload: JWTPayload): Identity {
  if (!payload.sub) throw refuse();
  // Apple sends "true" as text, the others as a boolean.
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  const email =
    typeof payload.email === 'string' && verified ? payload.email.trim().toLowerCase() : null;
  return {
    provider,
    providerId: payload.sub,
    verifiedEmail: email,
    name: typeof payload.name === 'string' ? payload.name.slice(0, 80) : '',
  };
}

interface OidcOptions {
  issuer: string | string[];
  audience: string[];
  keys: JWTVerifyGetKey;
}

export function createIdTokenVerifier(
  provider: 'google' | 'apple',
  options: OidcOptions,
): IdTokenVerifier {
  return {
    async verify({ idToken, nonce }) {
      const result = await jwtVerify(idToken, options.keys, {
        issuer: options.issuer,
        audience: options.audience,
        algorithms: ['RS256', 'ES256'],
        maxTokenAge: '10m',
      }).catch(() => {
        throw refuse();
      });
      if (result.payload.nonce !== nonce) throw refuse();
      return toIdentity(provider, result.payload);
    },
  };
}

/** Only the ways to sign in that have settings. The others answer "provider_not_set_up". */
export function providersFrom(config: {
  googleClientIds: string[];
  appleClientIds: string[];
  linkedin: { clientId: string; clientSecret: string; redirectUris: string[] } | null;
}): SignInProviders {
  return {
    ...(config.googleClientIds.length > 0
      ? { google: googleVerifier(config.googleClientIds) }
      : {}),
    ...(config.appleClientIds.length > 0 ? { apple: appleVerifier(config.appleClientIds) } : {}),
    ...(config.linkedin ? { linkedin: linkedinVerifier(config.linkedin) } : {}),
  };
}

export const googleVerifier = (clientIds: string[]): IdTokenVerifier =>
  createIdTokenVerifier('google', {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientIds,
    keys: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  });

export const appleVerifier = (clientIds: string[]): IdTokenVerifier =>
  createIdTokenVerifier('apple', {
    issuer: 'https://appleid.apple.com',
    audience: clientIds,
    keys: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
  });

export function linkedinVerifier(options: {
  clientId: string;
  clientSecret: string;
  redirectUris: string[];
  fetch?: typeof fetch;
  keys?: JWTVerifyGetKey;
}): CodeVerifier {
  const send = options.fetch ?? fetch;
  const keys =
    options.keys ?? createRemoteJWKSet(new URL('https://www.linkedin.com/oauth/openid/jwks'));
  return {
    async exchange({ code, redirectUri }) {
      if (!options.redirectUris.includes(redirectUri)) throw refuse();
      const response = await send('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: options.clientId,
          client_secret: options.clientSecret,
        }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (!response?.ok) throw refuse();
      const body = z
        .object({ id_token: z.string() })
        .safeParse(await response.json().catch(() => null));
      if (!body.success) throw refuse();
      const result = await jwtVerify(body.data.id_token, keys, {
        issuer: ['https://www.linkedin.com', 'https://www.linkedin.com/oauth'],
        audience: options.clientId,
        algorithms: ['RS256'],
      }).catch(() => {
        throw refuse();
      });
      return toIdentity('linkedin', result.payload);
    },
  };
}
