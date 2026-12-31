import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

const mission = (id: string) => `[data-mission="${id}"]`;

async function openPcb(page: Page) {
  await openLab(page);
  // On a narrow window the navigation sits behind the menu button, as in the other responsive specs.
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
}

const activeMission = (page: Page) => page.locator('.pcb-mission-active');
const meterNotice = (page: Page) => page.locator('.pcb-workspace > [role="status"]');
const panelNotice = (page: Page) => page.locator('[aria-label="Active PCB mission"] > [role="status"]');
const reading = (page: Page) => page.getByTestId('pcb-reading').locator('strong');

async function measure(page: Page, options: { mode: string; a: string; b: string }) {
  await page.getByLabel('Function').selectOption(options.mode);
  await page.getByLabel('Choose an element').selectOption(options.a);
  await page.getByRole('button', { name: 'Set probe A' }).click();
  await page.getByLabel('Choose an element').selectOption(options.b);
  await page.getByRole('button', { name: 'Set probe B' }).click();
  await page.getByRole('button', { name: 'Record this reading' }).click();
}

async function startBeginner(page: Page, id: string, title: string) {
  await page.locator(`${mission(id)} button`).filter({ hasText: 'Start mission (Beginner)' }).click();
  await expect(activeMission(page).locator('h3')).toHaveText(title);
  for (const box of await activeMission(page).locator('.pcb-checklist input[type="checkbox"]').all()) await box.check();
  await activeMission(page).getByRole('button', { name: 'Accept the assignment' }).click();
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Inspect the board');
}

test('five LED scenarios are offered, and no assignment names its fault', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  const ids = ['led-open-track', 'led-copper-short', 'led-wrong-value', 'led-failed-led', 'led-cracked-track'];
  for (const id of ids) await expect(page.locator(mission(id))).toHaveCount(1);
  await expect(page.locator(mission('led-copper-short'))).toContainText('LED card: dark, low node');
  await expect(page.locator(mission('led-wrong-value'))).toContainText('LED card: dim glow');
  await expect(page.locator(mission('led-failed-led'))).toContainText('LED card: LED never lights');
  await expect(page.locator(mission('led-cracked-track'))).toContainText('LED card: weak glow');

  // Starting a scenario shows its assignment, not the fault.
  await startBeginner(page, 'led-copper-short', 'LED card: dark, low node');
  const text = await activeMission(page).innerText();
  expect(text.toLowerCase()).not.toContain('copper short');
  expect(text).not.toMatch(/TP2 pad 1|TP2:1 /);
  await expectNoBrowserErrors(errors);
});

test('copper short: inspect, measure with the supply on and off, diagnose, repair and verify', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await startBeginner(page, 'led-copper-short', 'LED card: dark, low node');

  // Inspect every area. Selecting an element is the inspection.
  for (const element of ['J1:1', 'R1:1', 'D1:1', 'TP1:1', 'V1', 'T1']) await page.getByLabel('Choose an element').selectOption(element);
  await expect(activeMission(page).locator('.pcb-inspection-list li.done')).toHaveCount(6);

  // Measure with the supply on. The node sits near 0 V and R1 carries about 15 mA.
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R1: 5.00 V');
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R2:');
  await expect(reading(page)).toHaveText(/0\.0\d+ V|\d+ mV/);
  await measure(page, { mode: 'current', a: 'R1:1', b: 'R1:2' });
  await expect(reading(page)).toHaveText(/15\.1\d* mA/);

  // Disconnect the supply. The passive tests now read the simulated board: TP2 beeps to the GND pin.
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await expect(activeMission(page)).toContainText('Supply J1 is disconnected');
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('beep, 1');

  // Diagnose: the copper short touches TP2 and the GND pin. Either element that it touches is accepted.
  await activeMission(page).getByLabel('Diagnosed kind of failure').selectOption('open-track');
  await activeMission(page).getByLabel('Diagnosed element').selectOption('TP2:1');
  await activeMission(page).getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(panelNotice(page)).toContainText('Diagnosis not accepted');
  await activeMission(page).getByLabel('Diagnosed kind of failure').selectOption('copper-short');
  await activeMission(page).getByLabel('Diagnosed element').selectOption('TP2:1');
  await activeMission(page).getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(panelNotice(page)).toContainText('Diagnosis accepted');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Repair');

  // Repair. Replacing a part is the wrong method for copper; cutting the copper is the right one.
  await activeMission(page).getByLabel('Repair method').selectOption('damaged-component');
  await activeMission(page).getByLabel('Repair element').selectOption('R1:1');
  await activeMission(page).getByRole('button', { name: 'Apply repair' }).click();
  await expect(panelNotice(page)).toContainText('No change');
  await activeMission(page).getByLabel('Repair method').selectOption('copper-short');
  await activeMission(page).getByLabel('Repair element').selectOption('TP2:1');
  await activeMission(page).getByRole('button', { name: 'Apply repair' }).click();
  await expect(panelNotice(page)).toContainText('Repair applied');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Verify');

  // Verify with the supply on, then the continuity with the supply off.
  await activeMission(page).getByRole('button', { name: 'Connect supply (J1)' }).click();
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText('5.00 V');
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText('2.13 V');
  await measure(page, { mode: 'current', a: 'R1:1', b: 'R1:2' });
  await expect(reading(page)).toHaveText('8.70 mA');
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'J1:2' });

  // Completion: the score table and the explanation. The two wrong attempts above cost points, and the score says so.
  await expect(meterNotice(page)).toContainText('Mission complete');
  const report = page.getByTestId('mission-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Score');
  await expect(report).not.toContainText('Score 100 / 100');
  await expect(report.locator('.pcb-score-table tbody tr')).toHaveCount(8);
  await expect(report).toContainText('stray copper strand');
  await expectNoBrowserErrors(errors);
});

test('failed LED: the diode test across D1 reads open, and the anode sits at the supply voltage', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await startBeginner(page, 'led-failed-led', 'LED card: LED never lights');
  for (const element of ['J1:1', 'R1:1', 'D1:1', 'TP1:1', 'V1', 'T1']) await page.getByLabel('Choose an element').selectOption(element);
  await measure(page, { mode: 'dcv', a: 'D1:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText('5.00 V');
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await measure(page, { mode: 'diode', a: 'D1:1', b: 'D1:2' });
  await expect(meterNotice(page)).toContainText('OL');
  await expectNoBrowserErrors(errors);
});
