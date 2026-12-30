import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { nav, watchErrors } from './helpers';

const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };
const offlineHtml = resolve(process.cwd(), 'release', `Electronics-Master-Lab-${packageJson.version}-windows`, 'index.html');

test('portable offline HTML starts and saves a project without a server', async ({ page }) => {
  const errors = watchErrors(page);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(offlineHtml).href);
  await expect(page.locator('.workshop-page')).toBeVisible();
  await nav(page, 'Virtual lab');
  await expect(page.locator('[data-hole-id]')).toHaveCount(830);
  await page.locator('.professional-tabs button').filter({ hasText: 'Firmware & sensors' }).click();
  await expect(page.getByRole('textbox', { name: 'Firmware code' })).toBeVisible();
  await page.locator('.professional-tabs button').filter({ hasText: 'Hot-air & microscope' }).click();
  await expect(page.locator('.thermal-workspace')).toBeVisible();
  await page.getByRole('button', { name: 'Start thermal repair mission' }).click();
  await expect(page.locator('.thermal-scene')).toBeVisible();
  await nav(page, 'Library');
  const projectCard = page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first();
  await projectCard.getByRole('button', { name: 'Open in studio' }).click();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText(/Saved “Loaded voltage divider” locally/)).toBeVisible();
  await page.reload();
  await nav(page, 'Library');
  await expect(page.locator('.project-card').filter({ hasText: 'Loaded voltage divider' }).first().getByRole('button', { name: 'Saved copy' })).toBeVisible();

  await nav(page, 'Settings');
  await page.getByLabel('Display name').fill('Offline learner');
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export full backup' }).click();
  const download = await pendingDownload;
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  const backup = JSON.parse(readFileSync(backupPath!, 'utf8')) as { format: string; state: { projects: unknown[] } };
  expect(backup.format).toBe('electronics-master-lab-full-backup');
  expect(backup.state.projects).toHaveLength(1);
  await page.getByLabel('Display name').fill('Changed offline learner');
  await page.locator('input[type="file"]').setInputFiles(backupPath!);
  await page.getByRole('button', { name: 'Replace local lab' }).click();
  await expect(page.locator('.studio-page')).toBeVisible();
  await nav(page, 'Settings');
  await expect(page.getByLabel('Display name')).toHaveValue('Offline learner');
  expect(errors).toEqual([]);
});
