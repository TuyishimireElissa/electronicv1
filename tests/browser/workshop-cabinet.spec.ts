import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openCabinet(page: import('@playwright/test').Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'ESD bench & cabinet' }).click();
  await expect(page.locator('.workshop-cabinet')).toBeVisible();
}

test('the ESD bench lists the cabinet, opens a real instrument, and refuses to open a planned tool', async ({ page }) => {
  const errors = watchErrors(page);
  await openCabinet(page);
  // 19 tools: 16 available and 3 planned, grouped in five drawers.
  await expect(page.locator('.tool-card')).toHaveCount(19);
  await expect(page.locator('.tool-card.available')).toHaveCount(16);
  await expect(page.locator('.esd-mat')).toContainText('Work on the mat');

  // An available instrument opens on the instrument rack with that tab active.
  await page.locator('.tool-card').filter({ hasText: 'Oscilloscope' }).click();
  await page.locator('.esd-mat').getByRole('button', { name: 'Open on the instrument rack' }).click();
  await expect(page.locator('#instrument-tab-oscilloscope')).toHaveAttribute('aria-selected', 'true');

  // Back on the cabinet, a lab tool opens its working view.
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'ESD bench & cabinet' }).click();
  await page.locator('.tool-card').filter({ hasText: 'Inspection microscope' }).click();
  await page.locator('.esd-mat').getByRole('button', { name: 'Open working view' }).click();
  await expect(page.locator('.professional-tabs button').filter({ hasText: 'Inspection microscope' })).toHaveAttribute('aria-selected', 'true');

  // The PCB inspection view opens the PCB board tab, the working view it was planned to point at.
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'ESD bench & cabinet' }).click();
  await page.locator('.tool-card').filter({ hasText: 'PCB inspection view' }).click();
  await page.locator('.esd-mat').getByRole('button', { name: 'Open working view' }).click();
  await expect(page.locator('.professional-tabs button').filter({ hasText: 'PCB board' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pcb-workspace')).toBeVisible();

  // A planned tool shows its limits and cannot be opened.
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'ESD bench & cabinet' }).click();
  await page.locator('.tool-card').filter({ hasText: 'ESD mat and wrist strap' }).click();
  const open = page.locator('.esd-mat').getByRole('button', { name: 'Not built yet' });
  await expect(open).toBeDisabled();
  await expect(page.locator('.esd-mat')).toContainText('not modelled');
  await expectNoBrowserErrors(errors);
});
