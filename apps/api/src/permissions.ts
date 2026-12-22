import type { AccountRecord } from './accounts';
import { HttpError } from './errors';

/**
 * The only place that decides who may do what. Every route names its access level, and the app
 * refuses to start if one does not. Checks on a single record use the functions below.
 */
export type Access =
  /** Anyone, signed in or not. */
  | 'public'
  /** Signed in, even if sign-up is not finished. Only for finishing it, or for leaving. */
  | 'signed_in'
  /** Signed in and finished: age, consent, role and profile. */
  | 'member'
  | 'startup'
  | 'startup_owner'
  | 'investor'
  | 'admin';

export function assertAccess(access: Access, actor: AccountRecord | null): void {
  if (access === 'public') return;
  if (!actor) throw new HttpError(401, 'sign_in_needed');
  if (actor.status !== 'active') throw new HttpError(403, 'suspended');
  if (access === 'signed_in') return;
  if (access === 'admin') {
    // The same answer as for a page that does not exist, so nobody can map the admin area.
    if (actor.role !== 'admin') throw new HttpError(404, 'not_found');
    return;
  }
  if (actor.missing.length > 0) throw new HttpError(403, 'finish_sign_up');
  if (access === 'member') return;
  if (access === 'investor') {
    if (actor.role !== 'investor') throw new HttpError(403, 'investor_only');
    return;
  }
  if (actor.role !== 'startup' || !actor.startup) throw new HttpError(403, 'startup_only');
  if (access === 'startup_owner' && actor.startup.role !== 'owner')
    throw new HttpError(403, 'owner_only');
}

/** Someone else's record looks the same as a missing one. */
export function assertOwnStartup(actor: AccountRecord, startupId: string): void {
  if (actor.startup?.id !== startupId) throw new HttpError(404, 'not_found');
}
