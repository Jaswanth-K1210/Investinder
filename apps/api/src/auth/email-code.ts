import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { Db } from '@investinder/db';
import type { Mailer } from '@investinder/server';
import { HttpError } from '../errors';

export const CODE_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const MAX_CODES_PER_HOUR = 5;

export function createEmailCodes(deps: {
  db: Db;
  mailer: Mailer;
  secret: string;
  now: () => Date;
}) {
  const { db, mailer, now } = deps;
  // Six digits are easy to try offline, so the stored hash is keyed with a server secret.
  const hash = (email: string, code: string): string =>
    createHmac('sha256', deps.secret).update(`${email}:${code}`).digest('hex');

  return {
    async start(email: string): Promise<void> {
      const since = new Date(now().getTime() - 3_600_000);
      const recent = await db.emailCode.count({ where: { email, createdAt: { gt: since } } });
      if (recent >= MAX_CODES_PER_HOUR) throw new HttpError(429, 'too_many_codes');
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await db.emailCode.create({
        data: {
          email,
          codeHash: hash(email, code),
          createdAt: now(),
          expiresAt: new Date(now().getTime() + CODE_MINUTES * 60_000),
        },
      });
      await mailer.send({
        to: email,
        subject: `${code} is your Investinder code`,
        text: `Your sign-in code is ${code}. It works for ${CODE_MINUTES} minutes.\n\nIf you did not ask for it, you can ignore this email.`,
      });
    },

    /** Throws the same error for a wrong, old and unknown code. */
    async verify(email: string, code: string): Promise<void> {
      const refuse = () => new HttpError(401, 'wrong_code');
      const latest = await db.emailCode.findFirst({
        where: { email, consumedAt: null, expiresAt: { gt: now() } },
        orderBy: { createdAt: 'desc' },
      });
      if (!latest) throw refuse();
      // The try is counted before the check, so parallel guesses cannot get extra ones.
      const counted = await db.emailCode.updateMany({
        where: { id: latest.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
      });
      if (counted.count === 0) throw refuse();
      const matches = timingSafeEqual(Buffer.from(hash(email, code)), Buffer.from(latest.codeHash));
      if (!matches) throw refuse();
      const consumed = await db.emailCode.updateMany({
        where: { id: latest.id, consumedAt: null },
        data: { consumedAt: now() },
      });
      if (consumed.count === 0) throw refuse();
    },
  };
}
