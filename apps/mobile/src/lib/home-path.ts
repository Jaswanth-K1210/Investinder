import type { Account } from '@investinder/contracts';

/** Where someone belongs right now: the next step of joining, or their own side of the app. */
export function homePath(account: Account | null, persona: 'investor' | 'startup') {
  if (account?.missing.some((step) => step !== 'profile')) return '/join/details';
  if (account?.missing.includes('profile'))
    return account.role === 'investor' ? '/join/investor' : '/join/startup';
  return persona === 'investor' ? '/investor/discover' : '/founder/profile';
}

/** `unreachable` keeps people signed in when only the network is down. */
export type Phase = 'loading' | 'unreachable' | 'signed_out' | 'ready';

/**
 * Where to send someone who is on the wrong screen, or null when they may stay. This is only for
 * convenience: the server decides what anyone may see or do.
 */
export function moveTo(
  pathname: string,
  phase: Phase,
  account: Account | null,
  persona: 'investor' | 'startup',
) {
  // Anyone may read a startup's public profile.
  if (phase === 'loading' || pathname.startsWith('/startup/')) return null;
  const joining = pathname === '/join' || pathname.startsWith('/join/');
  if (phase === 'ready') {
    const home = homePath(account, persona);
    const wrong = home.startsWith('/join') || joining || pathname === '/';
    return wrong && pathname !== home ? home : null;
  }
  const only = phase === 'signed_out' ? '/join' : '/';
  return pathname === only ? null : only;
}
