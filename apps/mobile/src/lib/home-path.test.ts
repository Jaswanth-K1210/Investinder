import type { Account } from '@investinder/contracts';
import { expect, it } from 'vitest';
import { homePath, moveTo } from './home-path';

const account = (role: Account['role'], missing: Account['missing']) =>
  ({ role, missing }) as Account;

it('walks a new person through each step, then to their own side', () => {
  const start: Account['missing'] = ['age', 'consent', 'role', 'profile'];
  expect(homePath(account(null, start), 'investor')).toBe('/join/details');
  expect(homePath(account('startup', ['profile']), 'startup')).toBe('/join/startup');
  expect(homePath(account('investor', ['profile']), 'investor')).toBe('/join/investor');
  expect(homePath(account('startup', []), 'startup')).toBe('/founder/profile');
  expect(homePath(account('investor', []), 'investor')).toBe('/investor/discover');
});
it('asks again when the terms change', () => {
  expect(homePath(account('startup', ['consent']), 'startup')).toBe('/join/details');
});

it('moves people only when they are in the wrong place', () => {
  const done = account('startup', []);
  const half = account('startup', ['profile']);
  expect(moveTo('/', 'loading', null, 'investor')).toBeNull();
  expect(moveTo('/', 'signed_out', null, 'investor')).toBe('/join');
  expect(moveTo('/join', 'signed_out', null, 'investor')).toBeNull();
  expect(moveTo('/chat/1', 'signed_out', null, 'investor')).toBe('/join');
  expect(moveTo('/join', 'ready', half, 'startup')).toBe('/join/startup');
  expect(moveTo('/join/startup', 'ready', half, 'startup')).toBeNull();
  expect(moveTo('/founder/post', 'ready', half, 'startup')).toBe('/join/startup');
  expect(moveTo('/join/startup', 'ready', done, 'startup')).toBe('/founder/profile');
  expect(moveTo('/', 'ready', done, 'startup')).toBe('/founder/profile');
  expect(moveTo('/settings', 'ready', done, 'startup')).toBeNull();
  expect(moveTo('/founder/post', 'unreachable', null, 'startup')).toBe('/');
});
it('lets anyone read a public profile', () => {
  for (const phase of ['loading', 'unreachable', 'signed_out', 'ready'] as const)
    expect(moveTo('/startup/tiffinloop', phase, null, 'investor')).toBeNull();
});
