import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('first-run guide dismisses locally and eight pathways open guided lessons', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await expect(page.locator('[data-onboarding]')).toBeVisible();
  await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await expect(page.locator('[data-onboarding]')).toHaveCount(0);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('[data-onboarding]')).toHaveCount(0);

  await nav(page, 'Academy');
  await expect(page.locator('.pathway-card')).toHaveCount(8);
  const sensors = page.locator('[data-pathway="sensors-temperature"]');
  await sensors.getByRole('button', { name: /Continue:/ }).click();
  await expect(page.locator('#lesson-detail h1')).toHaveText('Signal conditioning');
  await page.locator('.lesson-list-item').filter({ hasText: 'Thermistors and temperature dividers' }).click();
  await page.getByRole('button', { name: 'Run experiment', exact: true }).click();
  await expect(page.locator('.experiment-result')).toContainText('0.49008 V');
  await expect(page.locator('.experiment-result')).toContainText('Numerical error vs documented target');
  await page.getByLabel('Your reading (V)').fill('0.49');
  await page.getByRole('button', { name: 'Check reading' }).click();
  await expect(page.locator('.measurement-section .feedback.success')).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('welcome guide can be replayed from settings without blocking navigation', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await page.getByRole('button', { name: 'Lab settings' }).click();
  await expect(page.locator('.settings-page')).toBeVisible();
  await page.getByRole('button', { name: 'Show welcome guide' }).click();
  await expect(page.locator('.workshop-page')).toBeVisible();
  await expect(page.locator('[data-onboarding]')).toBeVisible();
  await page.getByRole('button', { name: 'Start guided lab' }).click();
  await expect(page.locator('.academy-page')).toBeVisible();
  await expectNoBrowserErrors(errors);
});
