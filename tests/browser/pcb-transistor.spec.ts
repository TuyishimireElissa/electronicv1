import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

/**
 * The transistor switch mission on the second board, end to end. The same workshop tools and the same mission
 * rules as the LED card: the fault is hidden, diagnosis and repair are checked against the hidden fault, and
 * verification uses readings that the board produces.
 */

const MISSION = '[data-mission="transistor-open-base"]';

async function openPcb(page: Page) {
  await openLab(page);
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

test('transistor switch: receive, inspect, measure, diagnose, repair, verify and complete the mission', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);
  await page.locator(`${MISSION} button`).filter({ hasText: 'Start mission (Beginner)' }).click();
  await expect(activeMission(page).locator('h3')).toHaveText('Transistor switch: LED stays dark');
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Transistor switch card');
  await expect(activeMission(page)).toContainText('The LED stays dark whenever the 5 V supply is connected.');

  // The assignment and the inspection labels never name the fault or its track.
  const assignment = await activeMission(page).innerText();
  expect(assignment).not.toMatch(/open track|open-track|Track T8|T8/i);

  for (const box of await activeMission(page).locator('.pcb-checklist input[type="checkbox"]').all()) await box.check();
  await activeMission(page).getByRole('button', { name: 'Accept the assignment' }).click();

  // Inspect: one element in each of the eight areas. Selecting an element is the inspection.
  for (const element of ['J1:1', 'R2:1', 'Q1:2', 'D1:1', 'T8', 'T5', 'V1', 'TP1:1']) {
    await page.getByLabel('Choose an element').selectOption(element);
  }
  await expect(activeMission(page).locator('.pcb-inspection-list li.done')).toHaveCount(8);

  // Measure: the base drive reads the supply, so the base current is missing. The LED carries no current.
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R1: 5.00 V');
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R2: 5.00 V');
  await measure(page, { mode: 'current', a: 'D1:1', b: 'D1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R3');

  // Disconnect the supply, then the passive test is allowed.
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'Q1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R4: open (no continuity)');

  // Diagnose: a wrong element is not accepted, the right one is.
  await activeMission(page).getByLabel('Diagnosed kind of failure').selectOption('open-track');
  await activeMission(page).getByLabel('Diagnosed element').selectOption('T7');
  await activeMission(page).getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(panelNotice(page)).toContainText('Diagnosis not accepted');
  await activeMission(page).getByLabel('Diagnosed element').selectOption('T8');
  await activeMission(page).getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(panelNotice(page)).toContainText('Diagnosis accepted');

  // Repair: a repair on the wrong element changes nothing. The right one restores the base copper.
  await activeMission(page).getByLabel('Repair method').selectOption('open-track');
  await activeMission(page).getByLabel('Repair element').selectOption('T9');
  await activeMission(page).getByRole('button', { name: 'Apply repair' }).click();
  await expect(panelNotice(page)).toContainText('No change');
  await activeMission(page).getByLabel('Repair element').selectOption('T8');
  await activeMission(page).getByRole('button', { name: 'Apply repair' }).click();
  await expect(panelNotice(page)).toContainText('Repair applied');

  // Verify: power the board again. The base drive and the LED current now match the analytic design.
  await activeMission(page).getByRole('button', { name: 'Connect supply (J1)' }).click();
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText('5.00 V');
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText('612.6 mV');
  // The collector is about 39.1 mV (analytic 0.039 V); the last digit depends on the solver's rounding.
  await measure(page, { mode: 'dcv', a: 'TP3:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText(/^39\.1\d mV$/);
  await measure(page, { mode: 'current', a: 'D1:1', b: 'D1:2' });
  await expect(reading(page)).toHaveText('8.58 mA');
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'Q1:2' });

  const report = page.getByTestId('mission-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Score');
  await expect(report).toContainText('Track T8 was open');
  await expect(report).toContainText('Final behaviour');
  await expectNoBrowserErrors(errors);
});
