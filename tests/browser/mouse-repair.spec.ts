import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function dismissGuide(page: Page) {
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
}

async function acceptMouseOrder(page: Page) {
  await openLab(page);
  await dismissGuide(page);
  await expect(page.locator('.mouse-bench')).toBeVisible();
  await page.getByRole('button', { name: 'Accept order & start repair' }).click();
  await expect(page.locator('.repair-page')).toBeVisible();
  await expect(page.locator('.mouse-bench')).toBeVisible();
}

async function pickTool(page: Page, label: string) {
  await page.locator('.scene-tool-rail button').filter({ hasText: label }).click();
}

async function focusedPadAndJoint(page: Page) {
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-case-open', 'true');
}

test('mouse teardown: inspect, probe, diagnose, reflow and verify the indicator repair', async ({ page }) => {
  const errors = watchErrors(page);
  await acceptMouseOrder(page);
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-led-lit', 'false');
  await expect(page.locator('[data-readout="led"]')).toContainText('Dark');

  // The enclosure must be opened before the board is reachable.
  await expect(page.locator('[data-pad="V1:+"]')).toHaveCount(0);
  await pickTool(page, 'Screwdriver');
  await focusedPadAndJoint(page);
  await expect(page.locator('[data-pad="V1:+"]')).toHaveCount(1);

  // Inspection at normal zoom does not reveal the crack.
  await page.locator('.mouse-joint[data-joint="W2"]').click();
  await expect(page.locator('[data-note]')).toContainText('bright');
  await expect(page.locator('.mouse-joint[data-joint="W2"]')).toHaveAttribute('data-crack', 'false');
  // Focusing the joint raises magnification and shows the hairline crack.
  await page.getByRole('button', { name: 'Focus joint W2' }).click();
  await expect(page.locator('.scene-zoom-label')).toContainText('160%');
  await page.locator('.mouse-joint[data-joint="W2"]').click();
  await expect(page.locator('[data-note]')).toContainText('hairline crack');
  await expect(page.locator('.mouse-joint[data-joint="W2"]')).toHaveAttribute('data-crack', 'true');
  await expect(page.locator('[data-check="inspect"]')).toHaveAttribute('data-done', 'true');

  // Probe A on battery + and probe B on ground, placed on the physical pads.
  await pickTool(page, 'Probe A');
  await page.locator('[data-pad="V1:+"]').click();
  await pickTool(page, 'Probe B');
  await page.locator('[data-pad="GND:GND"]').click();
  await expect(page.locator('[data-readout="probes"]')).toContainText('5.000');
  await expect(page.locator('[data-check="probe"]')).toHaveAttribute('data-done', 'true');

  // Diagnosis is scored with the same probe evidence the workbench shows.
  await page.locator('summary', { hasText: 'List suspect parts and joints' }).click();
  await page.locator('.diagnosis-candidates label', { hasText: 'Joint W2' }).locator('input').check();
  await page.getByPlaceholder('For example').fill('W2 is open, so no current can flow to the LED branch; the joint between R1 and D1 needs reflow.');
  await page.getByRole('button', { name: 'Score diagnosis' }).click();
  await expect(page.locator('.diagnosis-result.passed')).toBeVisible();
  await expect(page.locator('[data-check="diagnose"]')).toHaveAttribute('data-done', 'true');

  // A failed verification keeps the board unrepaired and reveals the open joint.
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-led-lit', 'false');

  // Virtual soldering: hold the iron on the open joint until it reflows.
  await pickTool(page, 'Soldering iron');
  await page.locator('.mouse-joint[data-joint="W2"]').click();
  await expect(page.locator('.mouse-joint[data-joint="W2"]')).toHaveAttribute('data-state', 'bonded', { timeout: 5000 });
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-led-lit', 'true');
  await expect(page.locator('[data-readout="led"]')).toContainText('Lit');
  await expect(page.locator('[data-check="repair"]')).toHaveAttribute('data-done', 'true');

  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expect(page.locator('.payment-confirmation')).toContainText('+80 fictional credits');
  await expect(page.locator('[data-check="verify"]')).toHaveAttribute('data-done', 'true');
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.payment-confirmation')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('eml:profile') ?? '{}').credits)).toBe(80);

  // Schematic view still opens from the bench and shows the same circuit.
  await page.locator('.scene-bottom-bar button', { hasText: 'Schematic view' }).click();
  await expect(page.getByRole('dialog', { name: 'Accessible schematic view' })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();

  // Reload keeps the repaired board and the paid order.
  await page.reload({ waitUntil: 'networkidle' });
  // The order board reloads the original faulty mission for the next customer; the paid career progress persists.
  await expect(page.locator('.game-career-strip')).toContainText('80 cr');
  await expect(page.locator('.game-career-strip')).toContainText('1 / 3 featured');
  await expectNoBrowserErrors(errors);
});

test('LED replacement: a reversed fit fails verification and the known-good fit passes', async ({ page }) => {
  const errors = watchErrors(page);
  await acceptMouseOrder(page);
  await pickTool(page, 'Screwdriver');
  await pickTool(page, 'Soldering iron');
  await page.locator('[data-part="D1"]').first().click();
  await expect(page.locator('.mouse-part-missing[data-part="D1"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Desolder D1' }).click();
  await expect(page.locator('.mouse-part-missing[data-part="D1"]')).toHaveCount(1);
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-led-lit', 'false');

  // Fit the LED reversed: no current flows and verification must fail.
  await page.locator('.mouse-part-missing[data-part="D1"]').click();
  await page.getByRole('button', { name: /Orientation: normal/ }).click();
  await page.getByRole('button', { name: 'Fit replacement D1' }).click();
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-led-lit', 'false');
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.failed')).toBeVisible();

  // Desolder again and fit the known-good orientation.
  await page.locator('[data-part="D1"]').first().click();
  await page.getByRole('button', { name: 'Desolder D1' }).click();
  await page.locator('.mouse-part-missing[data-part="D1"]').click();
  await page.getByRole('button', { name: 'Fit replacement D1' }).click();
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-led-lit', 'true');
  await page.getByRole('button', { name: 'Run repair verification' }).click();
  await expect(page.locator('.verification-result.passed')).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('order preview: the iron on a joint starts the career repair; the bench fits a narrow screen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openLab(page);
  await dismissGuide(page);
  await expect(page.locator('.mouse-bench')).toBeVisible();
  await pickTool(page, 'Screwdriver');
  await expect(page.locator('.mouse-bench')).toHaveAttribute('data-case-open', 'true');
  await expect(page.locator('.mouse-bench-dock')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await pickTool(page, 'Soldering iron');
  await page.locator('.mouse-joint[data-joint="W2"]').click();
  await expect(page.locator('.repair-page')).toBeVisible();
  await expectNoBrowserErrors(errors);
});
