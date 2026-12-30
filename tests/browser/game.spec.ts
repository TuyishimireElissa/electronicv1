import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function dismissGuide(page: Parameters<typeof openLab>[0]) {
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
}

test('default workbench previews solver readings and pays a mouse order only once', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await dismissGuide(page);
  await expect(page.locator('.workshop-scene')).toBeVisible();
  await expect(page.locator('.order-card')).toHaveCount(3);
  await page.getByRole('button', { name: 'Rotate view right' }).click();
  await expect(page.locator('.scene-zoom-label')).toContainText('ROT +8');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.locator('.scene-zoom-label')).toContainText('112%');

  const source = page.locator('.test-point-row > div').filter({ hasText: 'V1.+' }).first();
  await source.getByRole('button', { name: 'A', exact: true }).click();
  const ground = page.locator('.test-point-row > div').filter({ hasText: 'GND.GND' }).first();
  await ground.getByRole('button', { name: 'B', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.preview-meter-reading')).toContainText('5.000');
  await page.getByRole('button', { name: 'Schematic view', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Accessible schematic view' })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Accept order & start repair' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.repair-page')).toBeVisible();
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();
  await page.getByRole('button', { name: 'Open soldering station' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Reflow joint' }).first().focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Test repaired circuit' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expect(page.locator('.payment-confirmation')).toContainText('+80 fictional credits');
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.payment-confirmation')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('eml:profile') ?? '{}').credits)).toBe(80);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('.game-career-strip')).toContainText('80 cr');
  await expect(page.locator('.game-career-strip')).toContainText('1 / 3 featured');
  await expectNoBrowserErrors(errors);
});

test('free practice uses the real repair solver without customer payment', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await dismissGuide(page);
  await page.locator('[data-order="speaker-no-sound"]').click();
  await page.getByRole('button', { name: 'Free practice', exact: true }).click();
  await expect(page.locator('.repair-page')).toBeVisible();
  await expect(page.locator('.heading-actions')).toContainText('FREE PRACTICE');
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await page.getByRole('button', { name: 'Remove part', exact: true }).click();
  await page.getByRole('button', { name: 'Install replacement', exact: true }).click();
  await page.getByRole('button', { name: 'Test repaired circuit' }).click();
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expect(page.locator('.payment-confirmation')).toHaveCount(0);
  const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('eml:profile') ?? '{}'));
  expect(profile.credits ?? 0).toBe(0);
  expect(profile.completedOrders ?? []).toEqual([]);
  await nav(page, 'Workshop');
  await expect(page.locator('.workshop-scene')).toBeVisible();
  await expectNoBrowserErrors(errors);
});
