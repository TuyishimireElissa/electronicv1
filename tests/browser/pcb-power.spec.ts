import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

/**
 * Bench power state. The bench and the missions share one rule: resistance, continuity and diode readings
 * are refused while the board is energised, and allowed when it is isolated. These tests drive the bench UI.
 */

async function openPcb(page: Page) {
  await openLab(page);
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
}

const powerStatus = (page: Page) => page.getByTestId('pcb-power-status');
const reading = (page: Page) => page.getByTestId('pcb-reading');

async function measure(page: Page, options: { mode: string; a: string; b: string }) {
  await page.getByLabel('Function').selectOption(options.mode);
  await page.getByLabel('Choose an element').selectOption(options.a);
  await page.getByRole('button', { name: 'Set probe A' }).click();
  await page.getByLabel('Choose an element').selectOption(options.b);
  await page.getByRole('button', { name: 'Set probe B' }).click();
}

test('bench: a passive reading is refused while energised, allowed when isolated, and refused again when reconnected', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);

  await expect(powerStatus(page)).toHaveAttribute('data-status', 'energised');
  await expect(powerStatus(page)).toContainText('Energised · supply connected');

  await measure(page, { mode: 'resistance', a: 'R1:1', b: 'R1:2' });
  await expect(reading(page)).toContainText('Energised: disconnect the 5 V supply');
  await expect(reading(page).locator('strong')).toHaveText('—');

  await page.getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await expect(powerStatus(page)).toHaveAttribute('data-status', 'isolated');
  await expect(powerStatus(page)).toContainText('Isolated · de-energised, discharged');
  await measure(page, { mode: 'resistance', a: 'R1:1', b: 'R1:2' });
  await expect(reading(page).locator('strong')).toHaveText('330.0 Ω');
  await expect(reading(page)).not.toContainText('refused');

  await page.getByRole('button', { name: 'Connect supply (J1)' }).click();
  await expect(powerStatus(page)).toHaveAttribute('data-status', 'energised');
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'D1:1' });
  await expect(reading(page)).toContainText('Energised: disconnect the 5 V supply');
  await expectNoBrowserErrors(errors);
});

test('bench: voltage is allowed while energised and reads zero when the supply is disconnected', async ({ page }) => {
  await openPcb(page);
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(reading(page).locator('strong')).toHaveText('5.00 V');
  await page.getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(reading(page).locator('strong')).toHaveText('0 V');
});

test('transistor switch card loads on the bench and reads its base drive with the analytic value', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await page.getByRole('button', { name: 'Load Transistor switch card' }).click();
  await page.getByRole('alertdialog', { name: 'Confirm board replacement' }).getByRole('button', { name: 'Replace board' }).click();
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Transistor switch card');
  // Energised: the base sits at the diode-equation V_BE, about 0.61 V.
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(reading(page).locator('strong')).toHaveText('612.6 mV');
  await expectNoBrowserErrors(errors);
});
