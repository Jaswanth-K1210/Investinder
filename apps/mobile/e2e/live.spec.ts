import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DISCLAIMER } from '@investinder/contracts';
import { expect, test, type Page } from '@playwright/test';

/** Phase 2 against the real API and a real (in-process) PostgreSQL. Only the mailbox is local. */
const api = 'http://127.0.0.1:4099';
const outbox = () => readFileSync(join(process.env.LIVE_DATA_DIR!, 'outbox.txt'), 'utf8');
const inFront = (page: Page) => page.locator(':not([inert], [inert] *)');
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).and(inFront(page)).filter({ visible: true }).first();
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).and(inFront(page)).filter({ visible: true }).first();
const text = (page: Page, value: string | RegExp) =>
  page.getByText(value).and(inFront(page)).filter({ visible: true }).first();
const pick = (page: Page, role: 'radio' | 'checkbox', name: string) =>
  page.getByRole(role, { name, exact: true }).and(inFront(page)).filter({ visible: true }).click();

async function signIn(page: Page, email: string) {
  const codes = () => [
    ...outbox().matchAll(new RegExp(`Email to ${email.replace('.', '\\.')}: (\\d{6})`, 'g')),
  ];
  const before = (() => {
    try {
      return codes().length;
    } catch {
      return 0;
    }
  })();
  await field(page, 'Email').fill(email);
  await button(page, 'Email me a code').click();
  await expect(field(page, 'Code')).toBeVisible();
  expect(codes().length).toBe(before + 1);
  await field(page, 'Code').fill(codes().at(-1)![1]!);
  await button(page, 'Continue').click();
}
async function aboutYou(page: Page, name: string, role: string) {
  await expect(text(page, 'About you')).toBeVisible();
  await field(page, 'Your name').fill(name);
  await pick(page, 'radio', role);
  await field(page, 'Birth day').fill('1');
  await field(page, 'Month').fill('5');
  await field(page, 'Year').fill('1990');
  await expect(button(page, 'Continue')).toBeDisabled();
  await pick(page, 'checkbox', 'I am based in India');
  await pick(page, 'checkbox', 'I agree to the terms and the privacy policy');
  await button(page, 'Continue').click();
}

test('a founder joins, comes back, is seen by a guest, and deletes everything', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await signIn(page, 'asha@example.com');
  await aboutYou(page, 'Asha', 'A startup founder');

  await expect(text(page, 'Your startup')).toBeVisible();
  await field(page, 'Name').fill('Washing Rota');
  await field(page, 'In one line').fill('Shared laundry for hostels');
  await field(page, 'City').fill('Pune');
  await pick(page, 'radio', 'Climate');
  await pick(page, 'radio', 'Launched');
  await button(page, 'Create profile').click();
  await expect(text(page, 'Shared laundry for hostels')).toBeVisible();

  const guest = await request.get(`${api}/startups/washing-rota`);
  expect(guest.status()).toBe(200);
  expect(await guest.text()).not.toContain('asha@example.com');

  await button(page, 'Settings').click();
  await button(page, 'Sign out').click();
  await signIn(page, 'asha@example.com');
  await expect(text(page, 'Shared laundry for hostels')).toBeVisible();

  await button(page, 'Settings').click();
  await button(page, 'Sign out everywhere').click();
  await signIn(page, 'asha@example.com');
  await expect(text(page, 'Shared laundry for hostels')).toBeVisible();

  await button(page, 'Settings').click();
  await button(page, 'Delete my account').click();
  await button(page, 'Delete everything').click();
  await expect(field(page, 'Email')).toBeVisible();
  expect((await request.get(`${api}/startups/washing-rota`)).status()).toBe(404);
});

test('an investor joins and sends their profile for review', async ({ page }) => {
  await page.goto('/');
  await signIn(page, 'meera@example.com');
  await aboutYou(page, 'Meera Rao', 'An investor');
  await expect(text(page, 'Your profile')).toBeVisible();
  await field(page, 'Thesis').fill('Everyday infrastructure for small shops');
  await field(page, 'LinkedIn address').fill('https://www.linkedin.com/in/sample');
  await field(page, 'Past investment 1').fill('Sample Works');
  await field(page, 'Year 1').fill('2021');
  await expect(button(page, 'Save for now')).toBeVisible();
  await field(page, 'Past investment 2').fill('Other Works');
  await field(page, 'Year 2').fill('2023');
  await button(page, 'Save and send for review').click();
  await page
    .getByRole('tab', { name: 'Profile' })
    .and(inFront(page))
    .filter({ visible: true })
    .click();
  await expect(text(page, 'Everyday infrastructure for small shops')).toBeVisible();
});

test('a guest reads a public profile without signing in', async ({ page, request }) => {
  // Guests can open a link straight away. The profile shows the disclaimer, like everywhere else.
  expect((await request.get(`${api}/me`)).status()).toBe(401);
  await page.goto('/');
  await signIn(page, 'dev@example.com');
  await aboutYou(page, 'Dev', 'A startup founder');
  await field(page, 'Name').fill('Open Ledger');
  await field(page, 'In one line').fill('Plain accounts for tiny shops');
  await field(page, 'City').fill('Kochi');
  await pick(page, 'radio', 'Fintech');
  await pick(page, 'radio', 'Prototype');
  await button(page, 'Create profile').click();
  await expect(text(page, 'Plain accounts for tiny shops')).toBeVisible();
  // A new page load forgets the browser build's session, so this is a guest.
  await page.goto('/startup/open-ledger');
  await expect(text(page, 'Plain accounts for tiny shops')).toBeVisible();
  await expect(page.getByText(DISCLAIMER)).toBeAttached();
});
