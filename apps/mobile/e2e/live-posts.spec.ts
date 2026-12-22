import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** Phase 3 in a browser: a real file, the real API and real FFmpeg. Only AWS is replaced. */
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

function clip(seconds: number): string {
  const path = join(folder, `clip-${seconds}.mp4`);
  if (!existsSync(path))
    execFileSync('ffmpeg', [
      ...['-v', 'error', '-f', 'lavfi', '-i'],
      `life=s=36x64:r=6:seed=5:ratio=0.35:mold=8,scale=360:640:flags=neighbor,trim=duration=${seconds}`,
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path],
    ]);
  return path;
}

async function joinAsFounder(page: Page) {
  await page.goto('/');
  await field(page, 'Email').fill('poster@example.com');
  await button(page, 'Email me a code').click();
  await expect(field(page, 'Code')).toBeVisible();
  const outbox = readFileSync(join(folder, 'outbox.txt'), 'utf8');
  const codes = [...outbox.matchAll(/Email to poster@example\.com: (\d{6})/g)];
  await field(page, 'Code').fill(codes.at(-1)![1]!);
  await button(page, 'Continue').click();
  await field(page, 'Your name').fill('Asha');
  await pick(page, 'radio', 'A startup founder');
  await field(page, 'Birth day').fill('1');
  await field(page, 'Month').fill('5');
  await field(page, 'Year').fill('1990');
  await pick(page, 'checkbox', 'I am based in India');
  await pick(page, 'checkbox', 'I agree to the terms and the privacy policy');
  await button(page, 'Continue').click();
  await field(page, 'Name').fill('Clip Works');
  await field(page, 'In one line').fill('Tools for small studios');
  await field(page, 'City').fill('Pune');
  await pick(page, 'radio', 'Media');
  await pick(page, 'radio', 'Launched');
  await button(page, 'Create profile').click();
  await expect(text(page, 'No updates yet')).toBeVisible();
}

async function postVideo(page: Page, seconds: number, caption: string) {
  await tab(page, 'Post').click();
  await button(page, /Vertical video/).click();
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Choose a video').click();
  await (await chooser).setFiles(clip(seconds));
  await field(page, 'Caption').fill(caption);
  await pick(page, 'checkbox', 'product');
}

test('a video survives a lost connection, goes live once, and its copy does not count', async ({
  page,
  request,
}) => {
  test.setTimeout(100_000);
  await joinAsFounder(page);

  await postVideo(page, 32, 'Shipped the washing rota');
  await expect(text(page, 'Counts toward this window.')).toBeVisible();
  await page.route('**/local-storage/upload**', (route) => route.abort());
  await button(page, 'Publish').click();
  await expect(text(page, /Waiting for a connection/)).toBeVisible();
  await page.unroute('**/local-storage/upload**');
  await button(page, 'Try now').click();
  await expect(text(page, /Getting ready/)).toBeVisible();
  await expect(text(page, /Getting ready/)).toBeHidden({ timeout: 40_000 });
  await expect(text(page, 'Shipped the washing rota')).toBeVisible();

  const { items } = await (
    await request.get('http://127.0.0.1:4099/startups/clip-works/posts')
  ).json();
  expect(items).toHaveLength(1);
  expect(items[0].points).toBe(1);
  expect((await request.get(items[0].media.playbackUrl)).status()).toBe(200);
  expect((await request.get(items[0].media.thumbnailUrl)).status()).toBe(200);

  // The first update started a weekly streak, and the number never stands alone.
  const streak = page.getByLabel(/^Streak of 1, /).and(inFront(page));
  await expect(streak).toHaveAttribute('aria-label', 'Streak of 1, weekly');
  await expect(streak).toContainText('weekly');
  await button(page, 'Change how often you post').click();
  await pick(page, 'radio', 'Daily');
  await button(page, 'Save change').click();
  await expect(text(page, /^Changes to daily on /)).toBeVisible();
  await button(page, 'Change how often you post').click();
  await expect(
    text(page, /You can change this once every 30 days\. The next time is/),
  ).toBeVisible();
  await button(page, 'Close').click();

  await button(page, 'Edit words').click();
  await field(page, 'Caption').fill('Shipped the new rota');
  await button(page, 'Save').click();
  await expect(text(page, /Edited/)).toBeVisible();

  await postVideo(page, 32, 'The same clip again');
  await button(page, 'Publish').click();
  await expect(text(page, /you posted before/)).toBeVisible({ timeout: 40_000 });

  await tab(page, 'Post').click();
  await button(page, /Vertical video/).click();
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Choose a video').click();
  await (await chooser).setFiles(clip(10));
  await expect(text(page, 'Videos need at least 15 seconds.')).toBeVisible();
  await expect(button(page, 'Publish')).toBeDisabled();

  // A missed window needs a day to pass, so here the answer is changed. The rules are tested in
  // apps/api: this shows that the founder can find and use the shield.
  const closedAt = '2026-12-01T18:30:00.000Z';
  await page.route('**/me/streak', async (route) => {
    const response = await route.fetch();
    const atRiskWindow = { firstDay: '2026-12-01', lastDay: '2026-12-01', closedAt };
    const json = { ...(await response.json()), atRiskWindow, shieldDeadline: closedAt };
    await route.fulfill({ response, json });
  });
  await tab(page, 'Profile').click();
  await button(page, 'Edit words').click();
  await button(page, 'Save').click();
  await expect(text(page, /This month’s shield keeps your streak/)).toBeVisible();
  const shield = page.waitForRequest('**/me/streak/shield');
  await button(page, 'Use shield').click();
  expect((await shield).postDataJSON()).toEqual({ closedAt });
  await expect(text(page, /The shield was not used/)).toBeVisible();

  // Our own processing failed: the founder reads why, and can try again. The server side of this
  // is tested in apps/api, so here only its answer is changed.
  await page.route('**/startups/clip-works/posts', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    Object.assign(body.items[0], { status: 'failed', failure: 'processing' });
    await route.fulfill({ response, json: body });
  });
  // Saving an edit makes the app read its updates again.
  await button(page, 'Edit words').click();
  await button(page, 'Save').click();
  await expect(text(page, /We could not prepare this video. Your time is saved/)).toBeVisible();
  const again = page.waitForRequest((sent) => /\/posts\/[^/]+\/publish$/.test(sent.url()));
  await button(page, 'Try again').click();
  expect((await again).method()).toBe('POST');
});
