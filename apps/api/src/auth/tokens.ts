import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Tokens } from '@investinder/contracts';
import type { Db } from '@investinder/db';
import { jwtVerify, SignJWT } from 'jose';
import { HttpError } from '../errors';

export const ACCESS_TOKEN_MINUTES = 15;
export const REFRESH_TOKEN_DAYS = 60;
const ISSUER = 'investinder';

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export interface TokenService {
  issue(userId: string): Promise<Tokens>;
  refresh(refreshToken: string): Promise<Tokens>;
  revoke(refreshToken: string): Promise<void>;
  /** Ends every session of this person, on every device. */
  revokeAll(userId: string): Promise<void>;
  /** The user id, or null when the token is missing, wrong or old. */
  verify(accessToken: string): Promise<string | null>;
}

export function createTokenService(deps: {
  db: Db;
  secret: string;
  now: () => Date;
}): TokenService {
  const { db, now } = deps;
  const key = new TextEncoder().encode(deps.secret);

  async function sign(userId: string, familyId: string, refreshToken: string): Promise<Tokens> {
    const issuedAt = Math.floor(now().getTime() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_MINUTES * 60;
    const accessToken = await new SignJWT({ sid: familyId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(ISSUER)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(key);
    return {
      accessToken,
      accessTokenExpiresAt: new Date(expiresAt * 1000).toISOString(),
      refreshToken,
    };
  }

  function newRefreshToken(userId: string, familyId: string) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now().getTime() + REFRESH_TOKEN_DAYS * 86_400_000);
    return {
      token,
      row: { userId, familyId, tokenHash: sha256(token), expiresAt, createdAt: now() },
    };
  }

  const revokeFamily = (familyId: string) =>
    db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now() },
    });

  return {
    async issue(userId) {
      const familyId = randomUUID();
      const { token, row } = newRefreshToken(userId, familyId);
      await db.refreshToken.create({ data: row });
      return sign(userId, familyId, token);
    },

    async refresh(refreshToken) {
      const stored = await db.refreshToken.findUnique({
        where: { tokenHash: sha256(refreshToken) },
        include: { user: { select: { status: true } } },
      });
      const refuse = () => new HttpError(401, 'session_ended');
      if (!stored || stored.revokedAt || stored.expiresAt <= now()) throw refuse();
      if (stored.user.status !== 'active') {
        await revokeFamily(stored.familyId);
        throw refuse();
      }
      const next = newRefreshToken(stored.userId, stored.familyId);
      // Marking it used and creating the next one happen together. Of two requests with the same
      // token only one can win, and the other is treated as a stolen copy.
      const rotated = await db.$transaction(async (tx) => {
        const claimed = await tx.refreshToken.updateMany({
          where: { id: stored.id, usedAt: null, revokedAt: null },
          data: { usedAt: now() },
        });
        if (claimed.count === 0) return false;
        await tx.refreshToken.create({ data: next.row });
        return true;
      });
      if (!rotated) {
        await revokeFamily(stored.familyId);
        throw refuse();
      }
      return sign(stored.userId, stored.familyId, next.token);
    },

    async revoke(refreshToken) {
      const stored = await db.refreshToken.findUnique({
        where: { tokenHash: sha256(refreshToken) },
      });
      if (stored) await revokeFamily(stored.familyId);
    },

    async revokeAll(userId) {
      // A device that refreshes at this very moment can add a token that the first pass does not
      // see yet, so look again until nothing is left.
      let ended: number;
      do {
        ({ count: ended } = await db.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now() },
        }));
      } while (ended > 0);
    },

    async verify(accessToken) {
      try {
        const { payload } = await jwtVerify(accessToken, key, {
          issuer: ISSUER,
          audience: ISSUER,
          algorithms: ['HS256'],
          currentDate: now(),
        });
        return payload.sub ?? null;
      } catch {
        return null;
      }
    },
  };
}
