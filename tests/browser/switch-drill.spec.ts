import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openSwitchDrill(page: Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await expect(page.locator('.professional-lab-page')).toBeVisible();
  await page.locator('.professional-tabs button').filter({ hasText: 'Component drills' }).click();
  await page.locator('.drill-nav button').filter({ hasText: 'Transistor & MOSFET switch' }).click();
  await expect(page.locator('.switch-drill')).toBeVisible();
}

test('the switching stage reads real solver regions, responds to the push button, and keeps challenge progress', async ({ page }) => {
  const errors = watchErrors(page);
  await openSwitchDrill(page);

  // Default: a 2N2222A-style preset with a 4.7 kΩ base resistor saturates a 100 Ω load.
  await expect(page.locator('.switch-schematic')).toHaveAttribute('data-region', 'saturated');
  await expect(page.locator('.switch-drill .drill-heading')).toContainText(/SATURATED/i);
  await expect(page.locator('.switch-readout')).toContainText('mA');
  await expect(page.locator('.switch-progress').first()).toContainText('not completed');

  // Releasing the push button: the pull-down holds the base low and the load is off.
  await page.getByLabel('Push button pressed').uncheck();
  await expect(page.locator('.switch-schematic')).toHaveAttribute('data-region', 'off');
  await expect(page.locator('.switch-hint')).toContainText('push button is released');
  await page.getByLabel('Push button pressed').check();
  await expect(page.locator('.switch-schematic')).toHaveAttribute('data-region', 'saturated');

  // A 1 kΩ base resistor saturates but draws more than 1 mA: the challenge is not passed.
  await page.getByLabel('Switch drive resistor').fill('1000');
  await expect(page.locator('.switch-schematic')).toHaveAttribute('data-region', 'saturated');
  await page.getByRole('button', { name: 'Check challenge' }).click();
  await expect(page.locator('.switch-progress').first()).toContainText('not completed · 1 attempt');

  // 4.7 kΩ passes: the saved best is recorded and survives a reload.
  await page.getByLabel('Switch drive resistor').fill('4700');
  await page.getByRole('button', { name: 'Check challenge' }).click();
  await expect(page.locator('.switch-progress').first()).toContainText('completed');
  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Component drills' }).click();
  await page.locator('.drill-nav button').filter({ hasText: 'Transistor & MOSFET switch' }).click();
  await expect(page.locator('.switch-progress').first()).toContainText('completed');

  // A MOSFET preset has no base current, so the challenge is not offered.
  await page.getByLabel('Switch device').selectOption('nmos-irf3710');
  await expect(page.getByRole('button', { name: 'Check challenge' })).toBeDisabled();
  await page.getByLabel('Switch drive voltage').fill('5');
  await page.getByLabel('Switch drive resistor').fill('1000');
  await expect(page.locator('.switch-schematic')).toHaveAttribute('data-region', 'ohmic');

  // Clearing the saved progress resets the record.
  await page.getByRole('button', { name: 'Clear saved progress' }).click();
  await expect(page.locator('.switch-progress').last()).toContainText('Saved challenge progress cleared');
  await expect(page.locator('.switch-progress').first()).toContainText('not completed');
  await expectNoBrowserErrors(errors);
});
