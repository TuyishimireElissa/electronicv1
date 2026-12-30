import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('reusable subcircuits expand, remain editable, and survive reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  await page.locator('.palette-item').filter({ hasText: 'Resistor' }).first().click();
  await page.locator('.palette-item').filter({ hasText: 'Capacitor' }).first().click();
  await page.getByRole('group', { name: /Select R1/ }).click();
  const capacitor = page.getByRole('group', { name: /Select C1/ });
  await capacitor.focus();
  await page.keyboard.press('Shift+Enter');
  await expect(page.locator('.component.selected')).toHaveCount(2);

  await page.locator('.subcircuit-manager > summary').click();
  await page.getByLabel('Subcircuit name').fill('RC pair');
  await page.getByRole('button', { name: 'Save selection as subcircuit', exact: true }).click();
  await page.getByRole('button', { name: 'Insert RC pair', exact: true }).click();
  await expect(page.locator('[data-component]')).toHaveCount(4);
  await expect(page.locator('[data-subcircuit-group]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Insert RC pair', exact: true }).click();
  await expect(page.locator('[data-component]')).toHaveCount(6);
  await expect(page.locator('[data-subcircuit-group]')).toHaveCount(3);
  await expect(page.getByRole('group', { name: /Select R1_S1/ })).toBeVisible();
  await expect(page.getByRole('group', { name: /Select R1_S2/ })).toBeVisible();

  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await page.reload();
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Circuit studio');
  await expect(page.locator('[data-component]')).toHaveCount(6);
  await page.locator('.subcircuit-manager > summary').click();
  await expect(page.getByRole('button', { name: 'Insert RC pair', exact: true })).toBeVisible();
  await expectNoBrowserErrors(errors);
});
