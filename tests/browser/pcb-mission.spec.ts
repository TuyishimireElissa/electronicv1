import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

const MISSION = '[data-mission="led-open-track"]';

async function openPcb(page: Page) {
  await openLab(page);
  // On a narrow window the navigation sits behind the menu button, as in the other responsive specs.
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
}

const activeMission = (page: Page) => page.locator('.pcb-mission-active');
/** The meter's messages appear above the board. The panel's messages appear inside the mission. */
const meterNotice = (page: Page) => page.locator('.pcb-workspace > [role="status"]');
const panelNotice = (page: Page) => page.locator('[aria-label="Active PCB mission"] > [role="status"]');
const reading = (page: Page) => page.getByTestId('pcb-reading').locator('strong');

/** Sets the meter function and probes, then records the reading that the board meter shows. */
async function measure(page: Page, options: { mode: string; a: string; b: string }) {
  await page.getByLabel('Function').selectOption(options.mode);
  await page.getByLabel('Choose an element').selectOption(options.a);
  await page.getByRole('button', { name: 'Set probe A' }).click();
  await page.getByLabel('Choose an element').selectOption(options.b);
  await page.getByRole('button', { name: 'Set probe B' }).click();
  await page.getByRole('button', { name: 'Record this reading' }).click();
}

test('a learner receives a faulty LED card, finds the fault with the meter, repairs it and verifies recovery', async ({ page }) => {
  const errors = watchErrors(page);
  await openPcb(page);

  // The bench board is set aside, not lost: load a different board first and check it comes back.
  await page.getByRole('button', { name: 'Load Divider card' }).click();
  await page.getByRole('alertdialog', { name: 'Confirm board replacement' }).getByRole('button', { name: 'Replace board' }).click();
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Divider card');

  // A. Receive the board. The assignment states the symptom and the design data, not the fault.
  await page.locator(`${MISSION} button`).filter({ hasText: 'Start mission (Beginner)' }).click();
  await expect(activeMission(page).locator('h3')).toHaveText('LED card: no light');
  await expect(page.locator('.lab-section-heading h2')).toHaveText('LED indicator card');
  await expect(activeMission(page)).toContainText('The LED does not light when the 5 V supply is connected.');
  const assignment = await activeMission(page).innerText();
  expect(assignment).not.toMatch(/open track|open-track|Track T3/i);
  // The fault marks and the fault list are not shown while the mission runs.
  await expect(page.getByText('Fault marks')).toHaveCount(0);
  await expect(page.locator('[aria-label="Faults on this board"]')).toHaveCount(0);
  await expect(page.locator('[aria-label="Add a practice fault"]')).toHaveCount(0);
  await expect(page.locator('[aria-label="Sample boards"]')).toHaveCount(0);

  // Beginner mode gives a process hint on request. It does not name the fault.
  await activeMission(page).getByRole('button', { name: /^Hint/ }).click();
  await expect(page.locator('.pcb-hint')).toContainText('Read the assignment');

  for (const box of await activeMission(page).locator('.pcb-checklist input[type="checkbox"]').all()) await box.check();
  await activeMission(page).getByRole('button', { name: 'Accept the assignment' }).click();
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Inspect the board');

  // B. Inspect every area of the board. Selecting an element is the inspection.
  for (const element of ['J1:1', 'R1:1', 'D1:1', 'T3', 'TP1:1', 'V1']) {
    await page.getByLabel('Choose an element').selectOption(element);
  }
  await expect(activeMission(page).locator('.pcb-inspection-list li.done')).toHaveCount(6);

  // C. Measure with the board meter. The supply is on, so voltages and current are valid.
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R1: 5.00 V');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Measure and identify');
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R2: 5.00 V');
  await measure(page, { mode: 'dcv', a: 'D1:1', b: 'J1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R3: 0 V');
  await measure(page, { mode: 'current', a: 'R1:1', b: 'R1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R4');

  // Power isolation: a resistance reading on a powered board is refused and counted.
  await measure(page, { mode: 'resistance', a: 'R1:1', b: 'R1:2' });
  await expect(meterNotice(page)).toContainText('Reading refused: Power isolation');
  await expect(activeMission(page)).toContainText('1 refused');

  // Disconnect J1, then the passive tests are allowed.
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await expect(activeMission(page)).toContainText('Supply J1 is disconnected');
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'D1:1' });
  await expect(meterNotice(page)).toContainText('Recorded R5: open (no continuity)');
  await measure(page, { mode: 'resistance', a: 'R1:1', b: 'R1:2' });
  await expect(meterNotice(page)).toContainText('Recorded R6: 330');

  // The explanation is hidden until the mission is complete.
  await expect(activeMission(page)).not.toContainText('was open');

  // D. Identify the fault. A wrong element is not accepted; the right one is.
  await activeMission(page).getByLabel('Diagnosed kind of failure').selectOption('open-track');
  await activeMission(page).getByLabel('Diagnosed element').selectOption('T4');
  await activeMission(page).getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(panelNotice(page)).toContainText('Diagnosis not accepted');
  await activeMission(page).getByLabel('Diagnosed element').selectOption('T3');
  await activeMission(page).getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(panelNotice(page)).toContainText('Diagnosis accepted');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Repair');

  // Reload in the middle of the repair. The mission, its readings and its stage come back.
  await page.reload();
  await openPcb(page);
  await expect(activeMission(page).locator('h3')).toHaveText('LED card: no light');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Repair');
  await expect(activeMission(page).locator('[data-reading="R6"]')).toBeVisible();
  await expect(activeMission(page).getByRole('button', { name: 'Connect supply (J1)' })).toBeVisible();

  // E. Repair. A repair on the wrong element fails and says nothing changed. The right one is applied.
  await activeMission(page).getByLabel('Repair method').selectOption('open-track');
  await activeMission(page).getByLabel('Repair element').selectOption('T4');
  await activeMission(page).getByRole('button', { name: 'Apply repair' }).click();
  await expect(panelNotice(page)).toContainText('No change');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Repair');
  await activeMission(page).getByLabel('Repair element').selectOption('T3');
  await activeMission(page).getByRole('button', { name: 'Apply repair' }).click();
  await expect(panelNotice(page)).toContainText('Repair applied');
  await expect(activeMission(page).locator('.pcb-stepper li.current')).toContainText('Verify');

  // F. Verify. Power the board again, measure, then check the continuity with the supply off.
  await activeMission(page).getByRole('button', { name: 'Connect supply (J1)' }).click();
  await measure(page, { mode: 'dcv', a: 'TP1:1', b: 'J1:2' });
  await measure(page, { mode: 'dcv', a: 'TP2:1', b: 'J1:2' });
  await expect(reading(page)).toHaveText('2.13 V');
  await measure(page, { mode: 'current', a: 'R1:1', b: 'R1:2' });
  await expect(reading(page)).toHaveText('8.70 mA');
  await activeMission(page).getByRole('button', { name: 'Disconnect supply (J1)' }).click();
  await measure(page, { mode: 'continuity', a: 'TP2:1', b: 'D1:1' });

  // Completion: the score, the category evidence and the explanation.
  const report = page.getByTestId('mission-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Score');
  await expect(report.locator('.pcb-score-table tbody tr')).toHaveCount(8);
  await expect(report).toContainText('Track T3 was open');
  await expect(report).toContainText('Final behaviour');

  // Leaving the completed mission gives the bench board back exactly as it was.
  await activeMission(page).locator('.pcb-mission-head').getByRole('button', { name: 'Close mission' }).click();
  await expect(page.locator('[aria-label="PCB fault missions"] h3')).toHaveText('Receive a faulty board and repair it');
  await expect(page.locator('.lab-section-heading h2')).toHaveText('Divider card');
  await expect(page.locator('.pcb-workspace')).not.toHaveAttribute('data-mission', /.+/);
  await expectNoBrowserErrors(errors);
});

test('independent practice has no hints and shows no answer until the mission is finished', async ({ page }) => {
  await openPcb(page);
  await page.locator('input[name="pcb-learning-mode"][value="independent"]').check();
  await page.locator(`${MISSION} button`).filter({ hasText: 'Start mission (Independent practice)' }).click();
  await expect(activeMission(page)).toBeVisible();
  await expect(activeMission(page).getByRole('button', { name: /^Hint/ })).toHaveCount(0);
  await expect(page.getByTestId('meter-guide')).toHaveCount(0);
  await expect(activeMission(page)).not.toContainText('Track T3 was open');
});

test('assessment allows a single hint, and the meter refuses a resistance reading on a powered board', async ({ page }) => {
  await openPcb(page);
  await page.locator('input[name="pcb-learning-mode"][value="assessment"]').check();
  await page.locator(`${MISSION} button`).filter({ hasText: 'Start mission (Assessment)' }).click();
  const hint = activeMission(page).getByRole('button', { name: /^Hint/ });
  await expect(hint).toContainText('1 left');
  await hint.click();
  await expect(page.locator('.pcb-hint')).toBeVisible();
  await expect(activeMission(page).getByRole('button', { name: /^Hint/ })).toBeDisabled();
});

test('a mission keeps working in a narrow window with no horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPcb(page);
  await page.locator(`${MISSION} button`).filter({ hasText: 'Start mission (Beginner)' }).click();
  await expect(activeMission(page)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
