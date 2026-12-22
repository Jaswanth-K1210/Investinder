import type { Db } from '@investinder/db';
import type { Mailer } from '@investinder/server';
import { createEmailCodes } from './auth/email-code';
import type { SignInProviders } from './auth/providers';
import { createSignIn } from './auth/sign-in';
import { createTokenService } from './auth/tokens';
import type { ApiConfig } from './config';

export interface ServiceDeps {
  db: Db;
  mailer: Mailer;
  providers: SignInProviders;
  config: ApiConfig;
  now: () => Date;
}

export function createServices({ db, mailer, providers, config, now }: ServiceDeps) {
  return {
    db,
    config,
    now,
    tokens: createTokenService({ db, secret: config.authSecret, now }),
    emailCodes: createEmailCodes({ db, mailer, secret: config.authSecret, now }),
    signIn: createSignIn({ db, providers, now, registrationOpen: () => config.registrationOpen }),
  };
}
export type Services = ReturnType<typeof createServices>;
