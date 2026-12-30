import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('oscilloscope shows honest sampling guidance and trigger status', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Oscilloscope"]').click();
  await expect(page.locator('.scope-uncertainty-band')).toBeVisible();
  await expect(page.locator('.scope-guide-status')).toContainText('not calibrated instrument uncertainty');
  await page.getByLabel('Trigger level').fill('999');
  await expect(page.locator('.trigger-status')).toHaveText('No crossing in acquisition window');
  await page.getByLabel('Sampling guide').uncheck();
  await expect(page.locator('.scope-uncertainty-band')).toHaveCount(0);
  await page.getByLabel('Sampling guide').check();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'SVG', exact: true }).click();
  const download = await pending;
  const path = await download.path();
  expect(path).toBeTruthy();
  expect(readFileSync(path!, 'utf8')).toContain('scope-uncertainty-band');
  await expectNoBrowserErrors(errors);
});
