import { expect, test } from '@playwright/test';

/** Saves the main screens, so the design can be reviewed without a phone. CI keeps them. */
test('captures the main screens', async ({ page }) => {
  const shot = (name: string) => page.screenshot({ path: `screens/${name}.png` });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Interested in Tiffinloop' })).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(500);
  await shot('discover');
  for (const [path, ready, name] of [
    ['/investor/matches', 'Passed for now', 'investor-matches'],
    ['/startup/kisan-kosh', 'Ironclad', 'startup-ironclad'],
    ['/startup/papertrail', 'Start again today', 'startup-broken'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(ready).filter({ visible: true }).first()).toBeVisible();
    await shot(name);
  }
  await page.goto('/demo');
  await page.getByRole('button', { name: 'View as startup' }).click();
  for (const name of ['Profile', 'Post', 'Matches', 'Analytics']) {
    await page.getByRole('tab', { name }).filter({ visible: true }).click();
    await page.waitForTimeout(600);
    await shot(`founder-${name.toLowerCase()}`);
  }
});
