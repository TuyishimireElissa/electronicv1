import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openRework(page: import('@playwright/test').Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Arduino rework' }).click();
  await expect(page.locator('.rework-workspace')).toBeVisible();
}

test('Arduino rework mission completes with real tools, keyboard probes, and restored evidence', async ({ page }) => {
  const errors = watchErrors(page);
  await openRework(page);
  await page.getByRole('button', { name: 'Start Arduino rework mission' }).click();
  await expect(page.locator('.rework-scene')).toBeVisible();
  await expect(page.locator('[data-rework-hole]')).toHaveCount(6);

  await page.getByRole('button', { name: 'Screwdriver', exact: true }).click();
  await page.getByLabel('Screwdriver set').selectOption('115');
  await page.getByLabel('Screwdriver bit').selectOption('PH1');
  await page.getByRole('button', { name: 'Remove enclosure screws' }).click();
  await page.getByLabel('5 V isolated').check();
  await page.getByRole('button', { name: 'Microscope', exact: true }).click();
  await page.getByRole('button', { name: 'Inspect J2 joint' }).click();

  await page.getByRole('button', { name: 'Place probe A', exact: true }).click();
  await page.locator('[data-rework-hole="t-2-6"]').focus();
  await page.locator('[data-rework-hole="t-2-6"]').press('Enter');
  await page.getByRole('button', { name: 'Place probe B', exact: true }).click();
  await page.locator('[data-rework-hole="t-22-0"]').click();
  await page.getByRole('button', { name: 'Continuity', exact: true }).click();
  await expect(page.locator('[data-rework-meter]')).toContainText('OL');
  await page.getByRole('button', { name: 'Open J2 connection', exact: true }).click();

  for (const label of ['ESD mat', 'Wrist strap', 'Fume extractor', 'Heat mat', 'Helping hands']) await page.getByLabel(label, { exact: true }).check();
  await page.getByRole('button', { name: 'Desolder pump', exact: true }).click();
  await page.getByRole('button', { name: 'Desolder J2', exact: true }).click();
  await page.getByRole('button', { name: 'Tweezers', exact: true }).click();
  await page.locator('[data-rework-hole="t-2-6"]').click();
  await page.locator('[data-rework-hole="t-22-0"]').click();
  await page.getByRole('button', { name: 'Soldering iron', exact: true }).click();
  await page.getByLabel('0.8 mm solder wire', { exact: true }).check();
  await page.getByRole('button', { name: 'Solder J2', exact: true }).click();

  await page.getByLabel('Mission sensor temperature').fill('31.5');
  await page.getByLabel('Mission sensor humidity').fill('62');
  await page.getByLabel('Enable behavioral controller gate').check();
  await page.getByRole('button', { name: 'Read sensor / update gate' }).click();
  await page.getByRole('button', { name: 'Verify repair', exact: true }).click();
  await expect(page.locator('.rework-workspace')).toContainText('MISSION VERIFIED');
  await expect(page.locator('.rework-message')).toContainText('Repair verified');
  await expect(page.locator('.rework-evidence-panel')).toContainText('100/100');

  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Arduino rework' }).click();
  await expect(page.locator('.rework-workspace')).toContainText('MISSION VERIFIED');
  await expect(page.locator('.rework-evidence-panel')).toContainText('100/100');
  await expectNoBrowserErrors(errors);
});

test('rework scene supports 400 holes and a small-screen layout', async ({ page }) => {
  const errors = watchErrors(page);
  await openRework(page);
  await page.getByLabel('Rework mission board size').selectOption('400');
  await page.getByRole('button', { name: 'Start Arduino rework mission' }).click();
  await expect(page.locator('.rework-scene')).toBeVisible();
  await page.getByRole('button', { name: 'Zoom scene in' }).click();
  await page.getByRole('button', { name: 'Rotate scene right' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.rework-workspace')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
