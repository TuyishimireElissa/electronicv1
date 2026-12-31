import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('the instrument bench measures the breadboard board or the studio schematic, and says which', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Breadboard workbench' }).click();
  await expect(page.locator('.breadboard-workspace')).toBeVisible();

  // The breadboard toolbar carries the same measurement switch as the dock.
  await expect(page.locator('.breadboard-workspace .bench-source-switch')).toBeVisible();

  // Clear the board on the workbench. The bench reading must follow it, not keep stale terminals.
  await page.locator('.breadboard-workspace').getByRole('button', { name: 'Clear board' }).click();

  await nav(page, 'Instruments');
  const dock = page.locator('.instrument-dock');
  await expect(dock.locator('.bench-source-switch [role="radio"][aria-checked="true"]')).toHaveText('Studio schematic');
  await expect(dock.locator('.bench-source-note')).toContainText('Measuring: Studio schematic.');
  const studioTerminals = await dock.getByLabel('Probe A').locator('option').count();
  expect(studioTerminals).toBeGreaterThan(1);

  await dock.getByRole('radio', { name: 'Breadboard board' }).click();
  await expect(dock.locator('.bench-source-note')).toContainText('Measuring: Breadboard board.');
  await expect(dock.getByLabel('Probe A').locator('option')).toHaveCount(1);

  // The choice survives a reload and the cleared board stays cleared.
  await page.reload();
  await expect(page.locator('.route-content main')).toBeVisible();
  await nav(page, 'Instruments');
  await expect(page.locator('.instrument-dock .bench-source-switch [role="radio"][aria-checked="true"]')).toHaveText('Breadboard board');
  await expect(page.locator('.instrument-dock').getByLabel('Probe A').locator('option')).toHaveCount(1);

  // Going back to the studio restores the schematic terminals, and the breadboard board is untouched.
  await page.locator('.instrument-dock').getByRole('radio', { name: 'Studio schematic' }).click();
  await expect(page.locator('.instrument-dock').getByLabel('Probe A').locator('option')).toHaveCount(studioTerminals);
  await expectNoBrowserErrors(errors);
});

test('non-bench instruments say they measure the studio schematic', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip [role="tab"]').filter({ hasText: 'Bode plot' }).click();
  await expect(page.locator('.instrument-active > .bench-source-note')).toContainText('Measures the Studio schematic.');
  await expect(page.locator('.instrument-dock .bench-source-switch')).toHaveCount(0);
  await expectNoBrowserErrors(errors);
});
