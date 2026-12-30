import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('full-lab backup exports, validates, and restores the local workbench', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Library');
  await page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first().getByRole('button', { name: 'Open in studio' }).click();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText(/Saved “Loaded voltage divider” locally/)).toBeVisible();

  await nav(page, 'Settings');
  await page.getByLabel('Display name').fill('Backup learner');
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export full backup' }).click();
  const download = await pendingDownload;
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  const backup = JSON.parse(readFileSync(backupPath!, 'utf8')) as { format: string; version: number; state: { projects: unknown[]; profile: { name: string } } };
  expect(backup.format).toBe('electronics-master-lab-full-backup');
  expect(backup.version).toBe(1);
  expect(backup.state.projects).toHaveLength(1);
  expect(backup.state.profile.name).toBe('Backup learner');

  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  await nav(page, 'Settings');
  await page.getByLabel('Display name').fill('Changed learner');
  await page.locator('input[type="file"]').setInputFiles(backupPath!);
  await expect(page.getByText(/Restore .*backup/)).toBeVisible();
  await page.getByRole('button', { name: 'Replace local lab' }).click();
  await expect(page.locator('.studio-page')).toBeVisible();
  await expect(page.locator('.project-identity strong')).toHaveText('Loaded voltage divider');
  await expect(page.getByText(/Restored 1 saved projects/)).toBeVisible();
  await nav(page, 'Settings');
  await expect(page.getByLabel('Display name')).toHaveValue('Backup learner');
  await nav(page, 'Library');
  await expect(page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first().getByRole('button', { name: 'Saved copy' })).toBeVisible();
  await expectNoBrowserErrors(errors);
});
