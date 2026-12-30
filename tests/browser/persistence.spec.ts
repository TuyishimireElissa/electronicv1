import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('current circuit and saved projects survive a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Library');
  await expect(page.locator('.project-card')).toHaveCount(28);
  const projectCard = page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first();
  await projectCard.getByRole('button', { name: 'Open in studio' }).click();
  await expect(page.locator('.studio-page')).toBeVisible();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText(/Saved “Loaded voltage divider” locally/)).toBeVisible();
  await nav(page, 'Library');
  await expect(page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first().getByRole('button', { name: 'Saved copy' })).toBeVisible();
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('.project-identity strong')).toHaveText('Loaded voltage divider');
  await expectNoBrowserErrors(errors);
});

test('randomized mission metadata survives navigation and reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Repair missions');
  await page.getByRole('button', { name: 'New randomized fault' }).click();
  await page.getByRole('button', { name: 'Reveal faults (practice)' }).click();
  await expect(page.locator('.fault-reveal')).toBeVisible();
  const revealedFaults = await page.locator('.fault-reveal').textContent();
  await nav(page, 'Circuit studio');
  await nav(page, 'Repair missions');
  await page.getByRole('button', { name: 'Reveal faults (practice)' }).click();
  await expect(page.locator('.fault-reveal')).toHaveText(revealedFaults ?? '');
  await page.reload({ waitUntil: 'networkidle' });
  await nav(page, 'Repair missions');
  await page.getByRole('button', { name: 'Reveal faults (practice)' }).click();
  await expect(page.locator('.fault-reveal')).toHaveText(revealedFaults ?? '');
  await expectNoBrowserErrors(errors);
});

test('project export and import restore a reusable circuit', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Library');
  await page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first().getByRole('button', { name: 'Open in studio' }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export project', exact: true }).click();
  const download = await pending;
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(filePath!);
  await expect(page.locator('.project-identity strong')).toHaveText('Loaded voltage divider');
  await expect(page.getByText(/Imported “Loaded voltage divider”/)).toBeVisible();
  await expectNoBrowserErrors(errors);
});
