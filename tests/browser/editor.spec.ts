import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('circuit editor places parts, draws wires, edits values, and solves', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  for (const name of ['Resistor', 'DC source', 'Ground']) {
    await page.locator('.palette-item').filter({ hasText: name }).first().click();
  }
  await expect(page.locator('[data-component]')).toHaveCount(3);
  const connections: Array<[string, string]> = [
    ['R1 terminal 1', 'V1 terminal +'],
    ['R1 terminal 2', 'GND1 terminal GND'],
    ['V1 terminal -', 'GND1 terminal GND'],
  ];
  for (const [from, to] of connections) {
    await page.getByRole('button', { name: from, exact: true }).click();
    await page.getByRole('button', { name: to, exact: true }).click();
  }
  await expect(page.locator('.wire')).toHaveCount(3);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('group', { name: /Select V1 DC source/ }).click();
  await page.getByLabel('Voltage', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await nav(page, 'Instruments');
  await expect(page.locator('.meter-reading strong').first()).toHaveText(/10\.00/);
  await expectNoBrowserErrors(errors);
});

test('keyboard placement, movement, wiring, and Escape cancellation work', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  for (const name of ['DC source', 'Resistor', 'Ground']) {
    const part = page.locator('.palette-item').filter({ hasText: name }).first();
    await part.focus();
    await part.press('Enter');
  }
  await expect(page.locator('[data-component]')).toHaveCount(3);
  const first = page.locator('[data-component]').first();
  const before = await first.getAttribute('transform');
  await first.focus();
  await first.press('ArrowRight');
  await expect(first).not.toHaveAttribute('transform', before ?? '');
  const firstTerminal = page.getByRole('button', { name: 'R1 terminal 1', exact: true });
  await firstTerminal.focus();
  await firstTerminal.press('Enter');
  const sourceTerminal = page.getByRole('button', { name: 'V1 terminal +', exact: true });
  await sourceTerminal.focus();
  await sourceTerminal.press('Enter');
  await expect(page.locator('.wires-layer path.wire')).toHaveCount(1);
  const secondTerminal = page.getByRole('button', { name: 'R1 terminal 2', exact: true });
  await secondTerminal.focus();
  await secondTerminal.press('Enter');
  await secondTerminal.press('Escape');
  await expect(page.locator('.canvas-hint')).toHaveText(/click or keyboard-activate/);
  await expect(page.locator('.wires-layer path.wire')).toHaveCount(1);
  await expectNoBrowserErrors(errors);
});
