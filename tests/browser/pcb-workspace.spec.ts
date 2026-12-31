import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openPcb(page: import('@playwright/test').Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
}

const reading = (page: import('@playwright/test').Page) => page.getByTestId('pcb-reading').locator('strong');

test('the PCB board is inspected, measured, faulted, traced, and restored through the simulated solver', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await expect(page.locator('.pcb-badges')).toContainText('Simulated · board solver');
  await expect(page.locator('.pcb-badges')).toContainText('Not hardware-validated');

  // Load the divider card. The current board is the LED card, so the learner must confirm the replacement.
  await page.getByRole('button', { name: 'Load Divider card' }).click();
  await expect(page.locator('.pcb-confirm')).toBeVisible();
  await page.locator('.pcb-confirm').getByRole('button', { name: 'Replace board' }).click();
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Divider card');

  // Probe the midpoint against ground. Two equal 1 kΩ resistors at 5 V give 2.50 V.
  await page.getByLabel('Choose an element').selectOption('TP1:1');
  await page.getByRole('button', { name: 'Set probe A' }).click();
  await page.getByLabel('Choose an element').selectOption('J1:2');
  await page.getByRole('button', { name: 'Set probe B' }).click();
  await expect(reading(page)).toHaveText('2.50 V');
  await expect(page.getByTestId('pcb-reading')).toContainText('Simulated · board solver');

  // The inspector gives the element's net, layer and physical facts.
  await page.getByLabel('Choose an element').selectOption('T2');
  await expect(page.getByTestId('element-info')).toContainText('Track T2');
  await expect(page.getByTestId('element-info')).toContainText('DC resistance (estimate)');

  // An open track in the midpoint separates R2 from the test point. The test point then sits at the supply.
  await page.getByLabel('Fault to add').selectOption('open:T2');
  await page.getByRole('button', { name: 'Add fault' }).click();
  await expect(page.locator('.pcb-fault-list')).toContainText('Open track');
  await expect(page.locator('.pcb-fault-list li').first().locator('.badge')).toHaveText('Active');
  await page.getByLabel('Choose an element').selectOption('TP1:1');
  await page.getByRole('button', { name: 'Set probe A' }).click();
  await expect(reading(page)).toHaveText('5.00 V');

  // Trace from the midpoint to the far side of the cut: it reports that the nets are separate.
  await page.getByLabel('Choose an element').selectOption('R2:1');
  await page.getByRole('button', { name: 'Set probe B' }).click();
  await expect(page.getByTestId('trace-result')).toContainText('separate nets');

  // Removing the fault restores the designed reading exactly.
  await page.locator('.pcb-fault-list').getByRole('button', { name: 'Remove fault' }).click();
  await expect(page.locator('.pcb-fault-list')).toHaveCount(0);
  await expect(page.locator('.pcb-workspace').getByText('No faults. The board is the designed circuit.')).toBeVisible();
  // Probe B moved to R2 for the trace. The meter reads A minus B, so put B back on ground first.
  await page.getByLabel('Choose an element').selectOption('J1:2');
  await page.getByRole('button', { name: 'Set probe B' }).click();
  await page.getByLabel('Choose an element').selectOption('TP1:1');
  await page.getByRole('button', { name: 'Set probe A' }).click();
  await expect(reading(page)).toHaveText('2.50 V');

  // Instruments that cannot read the board say why.
  await expect(page.locator('[data-instrument="oscilloscope"]')).toContainText('Not supported here');
  await expect(page.locator('[data-instrument="multimeter"]')).toContainText('Reads this board');
  await expectNoBrowserErrors(errors);
});

test('a practice fault and the loaded board survive a reload, and the design can be restored', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await page.getByRole('button', { name: 'Load Divider card' }).click();
  await page.locator('.pcb-confirm').getByRole('button', { name: 'Replace board' }).click();
  await page.getByLabel('Fault to add').selectOption('missing:R2');
  await page.getByRole('button', { name: 'Add fault' }).click();
  await expect(page.locator('.pcb-fault-list li')).toHaveCount(1);

  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Divider card');
  await expect(page.locator('.pcb-fault-list li')).toHaveCount(1);
  await expect(page.locator('.pcb-fault-list li').first()).toContainText('R2');

  // Fitting the correct part clears the fault on that part. Restoring the design clears everything else.
  await page.locator('.pcb-fault-list').getByRole('button', { name: 'Fit correct part' }).click();
  await expect(page.locator('.pcb-fault-list')).toHaveCount(0);
  await expectNoBrowserErrors(errors);
});

test('a sample board cannot replace the current board without confirmation', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await page.getByRole('button', { name: 'Load Divider card' }).click();
  await page.locator('.pcb-confirm').getByRole('button', { name: 'Replace board' }).click();
  await page.getByLabel('Fault to add').selectOption('open:T1');
  await page.getByRole('button', { name: 'Add fault' }).click();
  await page.getByRole('button', { name: 'Load LED indicator card' }).click();
  await expect(page.locator('.pcb-confirm')).toBeVisible();
  await page.locator('.pcb-confirm').getByRole('button', { name: 'Keep current board' }).click();
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Divider card');
  await expect(page.locator('.pcb-fault-list li')).toHaveCount(1);
  await expectNoBrowserErrors(errors);
});
