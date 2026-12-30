import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('broken-joint mission fails, reflows, and verifies', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Repair missions');
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Reflow joint' }).first().click();
  await page.getByRole('button', { name: 'Test repaired circuit' }).click();
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expect(page.locator('.verification-result.passed')).toContainText('REPAIR VERIFIED');
  await expectNoBrowserErrors(errors);
});

test('wrong-value mission removes and installs a numeric replacement', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Repair missions');
  await page.locator('.mission-card').filter({ hasText: 'No audio from the speaker' }).click();
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await page.getByRole('button', { name: 'Remove part', exact: true }).click();
  await page.getByRole('button', { name: 'Install replacement', exact: true }).click();
  await page.getByRole('button', { name: 'Test repaired circuit' }).click();
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('intermittent mission exposes RMS evidence and verifies replacement', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Repair missions');
  await page.locator('.mission-card').filter({ hasText: 'Backlight flickers' }).click();
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();
  const switchPoint = page.locator('.test-point-row > div').filter({ hasText: 'S1.1' }).first();
  await switchPoint.getByRole('button', { name: 'A', exact: true }).click();
  const sourcePoint = page.locator('.test-point-row > div').filter({ hasText: 'V1.+' }).first();
  await sourcePoint.getByRole('button', { name: 'B', exact: true }).click();
  await expect(page.locator('.diagnosis-evidence')).toContainText(/RMS/);
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await page.getByRole('button', { name: 'Remove part', exact: true }).click();
  await page.getByRole('button', { name: 'Install replacement', exact: true }).click();
  await page.getByRole('button', { name: 'Test repaired circuit' }).click();
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('dual-fault mission cannot pass while important faults remain', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Repair missions');
  await page.locator('.mission-card').filter({ hasText: 'Divider output is stuck low' }).click();
  await page.locator('.diagnosis-hint summary').click();
  await expect(page.locator('.diagnosis-hint')).toContainText('Change one suspect at a time');
  await page.getByRole('button', { name: 'Reveal faults (practice)' }).click();
  await expect(page.locator('.fault-reveal')).toContainText('Injected faults (2)');
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();
  await expect(page.locator('.verification-result.failed')).toContainText('Faults remaining 2/2');
  await expectNoBrowserErrors(errors);
});
