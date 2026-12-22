import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/** Phase 5 in a browser: a founder's update reaches an investor through the real API. */
const api = 'http://127.0.0.1:4099';
const folder = process.env.LIVE_DATA_DIR!;
const inFront = (page: Page) => page.locator(':not([inert], [inert] *)');
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).and(inFront(page)).filter({ visible: true }).first();
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).and(inFront(page)).filter({ visible: true }).first();
const text = (page: Page, value: string | RegExp) =>
  page.getByText(value).and(inFront(page)).filter({ visible: true }).first();
const pick = (page: Page, role: 'radio' | 'checkbox', name: string) =>
  page.getByRole(role, { name, exact: true }).and(inFront(page)).filter({ visible: true }).click();
const tab = (page: Page, name: string) =>
  page.getByRole('tab', { name }).and(inFront(page)).filter({ visible: true });
const codeFor = (email: string) =>
  [
    ...readFileSync(join(folder, 'outbox.txt'), 'utf8').matchAll(
      new RegExp(`Email to ${email.replaceAll('.', '\\.')}: (\\d{6})`, 'g'),
    ),
  ].at(-1)![1]!;

function photo(): Buffer {
  const path = join(folder, 'photo.jpg');
  if (!existsSync(path))
    execFileSync('ffmpeg', [
      ...['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=720x1280', '-frames:v', '1', path],
    ]);
  return readFileSync(path);
}

/** Joining and posting on screen are tested in the other files, so here they go straight to the API. */
async function founderWithUpdate(request: APIRequestContext, name: string, caption: string) {
  const email = `${name.toLowerCase().replaceAll(' ', '-')}@example.com`;
  let token = '';
  const send = async (method: string, path: string, data?: object) => {
    const response = await request.fetch(`${api}${path}`, {
      method,
      ...(data ? { data } : {}),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    expect(response.ok(), `${method} ${path} ${response.status()}`).toBe(true);
    return response.status() === 204 ? null : response.json();
  };
  await request.post(`${api}/auth/email/start`, { data: { email } });
  const signedIn = await send('POST', '/auth/email/verify', { email, code: codeFor(email) });
  token = signedIn.tokens.accessToken;
  await send('PATCH', '/me', {
    name: 'Ravi',
    role: 'startup',
    birthDate: '1990-05-01',
    country: 'IN',
    consents: signedIn.account.requiredConsents,
  });
  await send('POST', '/startups', {
    name,
    oneLiner: 'Pickup points for small parcels',
    sector: 'logistics',
    stage: 'launched',
    city: 'Kochi',
    timeZone: 'Asia/Kolkata',
    cadenceDays: 7,
  });
  const file = photo();
  const { post, mediaIds } = await send('POST', '/posts', {
    clientKey: crypto.randomUUID(),
    format: 'text_photo',
    caption,
    tags: ['milestone'],
    media: [{ contentType: 'image/jpeg', size: file.length }],
  });
  const { urls } = await send('POST', `/posts/${post.id}/upload-url`, { mediaId: mediaIds[0] });
  const put = await request.put(urls[0].url, {
    data: file,
    headers: { 'content-type': 'application/octet-stream' },
  });
  expect(put.ok()).toBe(true);
  await send('POST', `/posts/${post.id}/publish`);
}

test('an investor watches, follows, passes with undo, and is refused interest until verified', async ({
  page,
  request,
}) => {
  test.setTimeout(100_000);
  await founderWithUpdate(request, 'Parcel Corner', 'Our tenth pickup point opened');
  await expect
    .poll(async () => {
      const response = await request.get(`${api}/startups/parcel-corner/posts`);
      return (await response.json()).items.length;
    })
    .toBe(1);

  await page.goto('/');
  await field(page, 'Email').fill('watcher@example.com');
  await button(page, 'Email me a code').click();
  await expect(field(page, 'Code')).toBeVisible();
  await field(page, 'Code').fill(codeFor('watcher@example.com'));
  await button(page, 'Continue').click();
  await field(page, 'Your name').fill('Meera');
  await pick(page, 'radio', 'An investor');
  await field(page, 'Birth day').fill('1');
  await field(page, 'Month').fill('5');
  await field(page, 'Year').fill('1990');
  await pick(page, 'checkbox', 'I am based in India');
  await pick(page, 'checkbox', 'I agree to the terms and the privacy policy');
  await button(page, 'Continue').click();
  await field(page, 'Thesis').fill('Everyday logistics for small towns');
  await button(page, 'Save for now').click();

  // Other tests may have left startups here too, so go on until this one is in front.
  const card = page.getByTestId('reel-parcel-corner');
  await expect(page.getByTestId(/^reel-/).first()).toBeVisible();
  for (let i = 0; i < 5 && !(await card.isVisible()); i += 1)
    await button(page, 'Next reel').click();
  await expect(card).toBeInViewport({ ratio: 0.9 });
  await expect(card.getByText('Our tenth pickup point opened')).toBeVisible();

  // Interest is sent after 5 seconds. The server refuses, and the reel comes back.
  await button(page, 'Interested in Parcel Corner').click();
  await expect(text(page, 'Interest in Parcel Corner')).toBeVisible();
  await expect(text(page, /Only verified investors can show interest/)).toBeVisible({
    timeout: 10_000,
  });
  await expect(card).toBeAttached();

  // Long enough to count as watched, then the profile. Leaving the reel reports it.
  const views = page.waitForRequest('**/events/views', { timeout: 30_000 });
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(3_200);
  await card.getByRole('link', { name: 'Open Parcel Corner' }).click();
  await button(page, 'Follow').click();
  await expect(button(page, 'Following')).toBeVisible();
  await expect(text(page, /1 follower/)).toBeVisible();
  const { events } = (await views).postDataJSON();
  expect(events).toContainEqual(expect.objectContaining({ source: 'discover' }));
  expect(events.some((event: { startupId?: string }) => event.startupId)).toBe(true);
  expect((await (await views).response())!.status()).toBe(204);
  await button(page, 'Close').click();

  // Undo sends nothing. The second pass does.
  let passes = 0;
  page.on('request', (sent) => {
    if (sent.url().endsWith('/pass')) passes += 1;
  });
  const passButton = page
    .getByRole('button', { name: 'Pass on Parcel Corner for now' })
    .filter({ visible: true });
  await passButton.click();
  await button(page, 'Undo').click();
  await expect(card).toBeAttached();
  await page.waitForTimeout(5_500);
  expect(passes).toBe(0);
  await passButton.click();
  await expect(card).toBeHidden();
  await expect.poll(() => passes, { timeout: 10_000 }).toBe(1);

  await tab(page, 'Following').click();
  await expect(text(page, 'Our tenth pickup point opened')).toBeVisible();
  await tab(page, 'Matches').click();
  await expect(text(page, 'Passed for now')).toBeVisible();
  await expect(text(page, /Back in Discover after a new update/)).toBeVisible();

  // "Save for now" is not a dead end.
  await tab(page, 'Profile').click();
  await button(page, 'Get verified').click();
  await expect(field(page, 'Thesis')).toHaveValue('Everyday logistics for small towns');
  await field(page, 'LinkedIn address').fill('https://www.linkedin.com/in/sample');
  for (const n of [1, 2]) {
    await field(page, `Past investment ${n}`).fill(`Sample Works ${n}`);
    await field(page, `Year ${n}`).fill(`202${n}`);
  }
  await button(page, 'Save and send for review').click();
  await expect(text(page, 'Verification in review')).toBeVisible();
});
