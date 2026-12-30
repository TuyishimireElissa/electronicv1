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

test('hierarchical instance views support internal wiring, editing, and persistence', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  for (const name of ['Resistor', 'Resistor', 'Ground']) await page.locator('.palette-item').filter({ hasText: name }).first().click();
  for (const [from, to] of [
    ['R1 terminal 2', 'R2 terminal 1'],
    ['R2 terminal 2', 'GND1 terminal GND'],
  ]) {
    await page.getByRole('button', { name: from, exact: true }).click();
    await page.getByRole('button', { name: to, exact: true }).click();
  }
  const first = page.getByRole('group', { name: /Select R1 Resistor/ });
  await first.focus();
  await page.keyboard.press('Enter');
  const second = page.getByRole('group', { name: /Select R2 Resistor/ });
  await second.focus();
  await page.keyboard.press('Shift+Enter');
  await expect(page.locator('.component.selected')).toHaveCount(2);

  await page.locator('.subcircuit-manager > summary').click();
  await page.getByLabel('Subcircuit name').fill('Pair');
  await page.getByRole('button', { name: 'Save selection as subcircuit', exact: true }).click();
  await page.getByRole('button', { name: 'Insert Pair', exact: true }).click();
  await expect(page.locator('[data-component]')).toHaveCount(5);
  await expect(page.locator('[data-wire]')).toHaveCount(3);

  await page.getByRole('button', { name: 'Open Pair · instance 1 hierarchy view', exact: true }).click();
  await expect(page.locator('.circuit-svg')).not.toHaveAttribute('data-hierarchy-view', 'root');
  await expect(page.locator('[data-component]')).toHaveCount(2);
  await expect(page.locator('[data-wire]')).toHaveCount(1);
  await expect(page.locator('.canvas-hint')).toContainText('0 external connections');
  await expect(page.getByRole('group', { name: /Select R1_S1/ })).toBeVisible();
  await expect(page.getByRole('group', { name: /Select R1 Resistor/ })).toHaveCount(0);

  const internalWire = page.locator('[data-wire]').first();
  await internalWire.focus();
  await internalWire.press('Delete');
  await expect(page.locator('[data-wire]')).toHaveCount(0);
  await page.getByRole('button', { name: 'R1_S1 terminal 1', exact: true }).click();
  await page.getByRole('button', { name: 'R2_S1 terminal 2', exact: true }).click();
  await expect(page.locator('[data-wire]')).toHaveCount(1);

  const copiedResistor = page.getByRole('group', { name: /Select R1_S1/ });
  await copiedResistor.focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Resistance', { exact: true }).fill('2200');
  await expect.poll(async () => page.evaluate(() => {
    const current = JSON.parse(localStorage.getItem('eml:current') ?? '{}');
    return current.components?.find((component: { refdes: string }) => component.refdes === 'R1_S1')?.params.resistance;
  })).toBe('2200');

  await page.locator('.hierarchy-back').click();
  await expect(page.locator('[data-component]')).toHaveCount(5);
  await expect(page.locator('[data-wire]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await page.reload();
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Circuit studio');
  await expect(page.locator('[data-component]')).toHaveCount(5);
  await page.locator('.subcircuit-manager > summary').click();
  await page.getByRole('button', { name: 'Open Pair · instance 1 hierarchy view', exact: true }).click();
  await expect(page.locator('[data-component]')).toHaveCount(2);
  await expect(page.locator('[data-wire]')).toHaveCount(1);
  await expect.poll(async () => page.evaluate(() => {
    const current = JSON.parse(localStorage.getItem('eml:current') ?? '{}');
    return current.components?.find((component: { refdes: string }) => component.refdes === 'R1_S1')?.params.resistance;
  })).toBe('2200');
  await expectNoBrowserErrors(errors);
});
