import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, openLab, watchErrors } from './helpers';

test('mobile navigation and core laboratory layouts fit narrow screens', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const menuButton = page.locator('.mobile-menu-button');
  await menuButton.click();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.main-nav button').filter({ hasText: 'Workshop' }).click();
  await expect(page.locator('.workshop-page')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);

  await menuButton.click();
  await page.locator('.main-nav button').filter({ hasText: 'Academy' }).click();
  await expect(page.locator('.academy-page')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
