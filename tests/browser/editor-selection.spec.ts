import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('snapped duplication and Shift-click multi-selection delete complete', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  await page.locator('.palette-item').filter({ hasText: 'Resistor' }).first().click();
  await page.locator('.palette-item').filter({ hasText: 'Capacitor' }).first().click();
  const resistor = page.getByRole('group', { name: /Select R1/ });
  await resistor.click();
  await page.getByRole('button', { name: 'Duplicate component' }).click();
  const duplicate = page.getByRole('group', { name: /Select R2/ });
  await expect(duplicate).toHaveAttribute('transform', /translate\(260 230\)/);
  await duplicate.click();
  await resistor.click({ modifiers: ['Shift'] });
  await expect(page.locator('.component.selected')).toHaveCount(2);
  await duplicate.focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-component]')).toHaveCount(1);
  await expect(page.getByRole('group', { name: /Select C1/ })).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('wires support keyboard selection and deletion', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  for (const name of ['DC source', 'Resistor', 'Ground']) {
    await page.locator('.palette-item').filter({ hasText: name }).first().click();
  }
  for (const [from, to] of [
    ['V1 terminal +', 'R1 terminal 1'],
    ['R1 terminal 2', 'GND1 terminal GND'],
    ['V1 terminal -', 'GND1 terminal GND'],
  ]) {
    await page.getByRole('button', { name: from, exact: true }).click();
    await page.getByRole('button', { name: to, exact: true }).click();
  }
  await expect(page.locator('[data-wire]')).toHaveCount(3);
  const wire = page.locator('[data-wire]').first();
  await wire.focus();
  await wire.press('Enter');
  await expect(wire).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.canvas-hint')).toContainText('Wire selected');
  await wire.press('Delete');
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  await expectNoBrowserErrors(errors);
});
