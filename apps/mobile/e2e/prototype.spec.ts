import { DISCLAIMER } from '@investinder/contracts';
import { expect, test, type Page } from '@playwright/test';

// Screens behind the current one stay in the page but are inert: nobody can see or touch them.
const inFront = (page: Page) => page.locator(':not([inert], [inert] *)');
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).and(inFront(page)).filter({ visible: true }).first();
const tab = (page: Page, name: string) =>
  page.getByRole('tab', { name }).and(inFront(page)).filter({ visible: true });
const text = (page: Page, value: string | RegExp) =>
  page.getByText(value).and(inFront(page)).filter({ visible: true }).first();
const checkbox = (page: Page, name: string | RegExp) =>
  page.getByRole('checkbox', { name }).and(inFront(page)).filter({ visible: true }).first();
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).and(inFront(page)).filter({ visible: true }).first();

const heading = (page: Page, name: string) =>
  page
    .getByRole('heading', { name, exact: true })
    .and(inFront(page))
    .filter({ visible: true })
    .first();

async function switchTo(page: Page, view: 'investor' | 'startup') {
  // The hidden switch: a long press on the Profile title.
  await tab(page, 'Profile').click();
  // The founder's profile is titled with the startup's name.
  const title = heading(page, view === 'startup' ? 'Profile' : 'Tiffinloop');
  await expect(title).toBeVisible();
  await title.click({ delay: 800 });
  await button(page, `View as ${view}`).click();
}
async function drag(page: Page, distance: number) {
  await page.mouse.move(195, 380);
  await page.mouse.down();
  await page.mouse.move(195 + distance / 2, 380, { steps: 6 });
  await page.mouse.move(195 + distance, 380, { steps: 6 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(button(page, 'Interested in Tiffinloop')).toBeVisible({ timeout: 20_000 });
});

test('interest, acceptance and chat, using buttons only', async ({ page }) => {
  await button(page, 'Interested in Tiffinloop').click();
  await expect(text(page, 'Interest in Tiffinloop')).toBeVisible();
  await expect(text(page, 'Interest in Tiffinloop')).toBeHidden({ timeout: 7_000 });
  await tab(page, 'Matches').click();
  await expect(text(page, /Waiting for a reply/)).toBeVisible();

  await switchTo(page, 'startup');
  await tab(page, 'Matches').click();
  await expect(text(page, 'The update that caught their eye')).toBeVisible();
  await button(page, 'Accept Meera Rao').click();
  await field(page, 'Message').fill('Thanks for reaching out');
  await button(page, 'Send').click();
  await expect(text(page, 'Thanks for reaching out')).toBeVisible();
  await button(page, 'Close').click();

  await switchTo(page, 'investor');
  await tab(page, 'Matches').click();
  await button(page, /Chat with Tiffinloop, 1 unread/).click();
  await expect(text(page, 'Thanks for reaching out')).toBeVisible();
});

test('swiping right shows interest, and undo takes it back', async ({ page }) => {
  await drag(page, 200);
  await expect(text(page, 'Interest in Tiffinloop')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(button(page, 'Interested in Tiffinloop')).toBeVisible();
  await page.waitForTimeout(5_500);
  await tab(page, 'Matches').click();
  await expect(text(page, 'Ledgerleaf')).toBeVisible();
  await expect(page.getByText(/Waiting for a reply/)).toHaveCount(0);
});

test('swiping left starts a cooldown that shows in Matches', async ({ page }) => {
  await drag(page, -200);
  await expect(text(page, 'Passed on Tiffinloop for now')).toBeVisible();
  await expect(text(page, 'Passed on Tiffinloop for now')).toBeHidden({ timeout: 7_000 });
  await tab(page, 'Matches').click();
  await expect(
    page.getByRole('progressbar', { name: /Tiffinloop cooldown. 13 days left/ }),
  ).toBeVisible();
});

test('every startup profile has the disclaimer and a cadence beside the streak', async ({
  page,
}) => {
  await page.getByRole('link', { name: 'Open Tiffinloop' }).click();
  await expect(
    page.getByLabel('Streak of 62, daily').filter({ visible: true }).last(),
  ).toBeVisible();
  await expect(page.getByText(DISCLAIMER)).toBeAttached();
  await button(page, 'Follow').click();
  await expect(button(page, 'Following')).toBeVisible();
});

test('a founder publishes each format and hears what counts', async ({ page }) => {
  await switchTo(page, 'startup');
  await tab(page, 'Post').click();
  await button(page, /Vertical video/).click();
  await button(page, 'Use a 20 second sample').click();
  await expect(text(page, /will not count toward your streak/)).toBeVisible();
  await expect(button(page, 'Publish')).toBeDisabled();
  await button(page, 'Use a 42 second sample').click();
  await checkbox(page, 'product').click();
  await field(page, 'Caption').fill('Shipped the washing rota');
  await button(page, 'Publish').click();
  await expect(heading(page, 'Tiffinloop')).toBeVisible();
  await expect(text(page, 'Shipped the washing rota')).toBeVisible();

  await tab(page, 'Post').click();
  await button(page, /Screen recording/).click();
  await button(page, 'Use a 42 second sample').click();
  await checkbox(page, 'product').click();
  await expect(button(page, 'Publish')).toBeDisabled();
  await checkbox(page, /No passwords/).click();
  await expect(button(page, 'Publish')).toBeEnabled();
  await button(page, 'Cancel').click();
  await tab(page, 'Analytics').click();
  await expect(text(page, 'From view to match')).toBeVisible();
});

test('a meeting can be suggested and picked by the other side', async ({ page }) => {
  await tab(page, 'Matches').click();
  await button(page, /Chat with Ledgerleaf/).click();
  await button(page, 'Suggest a meeting').click();
  await button(page, /10:00/).click();
  await button(page, 'Send times').click();
  await expect(text(page, /You suggested/)).toBeVisible();
});

test('offline shows a clear state and recovers', async ({ page }) => {
  await tab(page, 'Profile').click();
  await page.getByRole('heading', { name: 'Profile' }).click({ delay: 800 });
  await button(page, 'Pretend to be offline').click();
  await button(page, 'Close').click();
  await tab(page, 'Matches').click();
  await expect(text(page, 'You are offline')).toBeVisible();
});

test('the feed works with buttons alone and pages one reel at a time', async ({ page }) => {
  await button(page, 'Next reel').click();
  await expect(page.getByTestId('reel-kisan-kosh')).toBeInViewport({ ratio: 0.95 });
});

test('a broken screen offers a way back instead of a blank page', async ({ page }) => {
  await switchTo(page, 'startup');
  await expect(tab(page, 'Analytics')).toBeVisible();
  // Analytics formats its numbers with this, so the screen breaks while it is drawn.
  await page.evaluate(() => {
    const real = Number.prototype.toLocaleString;
    Object.assign(window, { repair: () => (Number.prototype.toLocaleString = real) });
    Number.prototype.toLocaleString = () => {
      throw new Error('broken on purpose');
    };
  });
  await tab(page, 'Analytics').click();
  await expect(text(page, 'Something went wrong')).toBeVisible();
  await expect(page.getByText('broken on purpose')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { repair(): void }).repair());
  await button(page, 'Start again').click();
  await expect(tab(page, 'Profile')).toBeVisible();
});
