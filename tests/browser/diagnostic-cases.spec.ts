import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function dismissOnboarding(page: Page) {
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
}

async function openCases(page: Page) {
  await openLab(page);
  await dismissOnboarding(page);
  await nav(page, 'Repair missions');
  await page.locator('.track-switch button').filter({ hasText: 'Diagnostic cases' }).click();
  await expect(page.locator('.case-track')).toBeVisible();
}

async function paidCredits(page: Page): Promise<number> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('eml:profile') ?? '{}').credits ?? 0);
}

/** Find the sharp focus setting the way a learner would: read the "turn the focus up/down" hint and bisect. */
async function focusUntilRevealed(page: Page) {
  const focus = page.locator('.case-scope-controls input[type="range"]').nth(1);
  const evidence = page.locator('.evidence-item').nth(1);
  let low = 0;
  let high = 100;
  for (let step = 0; step < 12; step += 1) {
    if (await evidence.getByText('Confirmed', { exact: true }).count()) return;
    const middle = Math.round((low + high) / 2);
    await focus.fill(String(middle));
    await page.getByRole('button', { name: 'Examine site' }).click();
    const hint = await page.locator('.case-observation').innerText();
    if (/turn the focus up/i.test(hint)) low = middle;
    else if (/turn the focus down/i.test(hint)) high = middle;
    else if (!/Out of focus/i.test(hint)) break;
  }
  await expect(evidence.getByText('Confirmed', { exact: true })).toBeVisible();
}

test('diagnostic case: evidence from the instruments, a graded diagnosis, one repair, and a single payment that survives reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openCases(page);

  // Case order: the first case is open; later cases stay locked until it is paid.
  await expect(page.locator('.case-card')).toHaveCount(4);
  await expect(page.locator('.case-card').nth(0)).toContainText('Open');
  await expect(page.locator('.case-card').nth(1)).toBeDisabled();
  await expect(page.locator('.case-header h2')).toHaveText('Output tap reads zero');

  // Multimeter evidence is read from the faulty board. Logging it is accepted only because it matches the solver.
  const meterItem = page.locator('.evidence-item').nth(0);
  await meterItem.getByRole('button', { name: 'Log reading' }).click();
  await expect(meterItem).toContainText('Confirmed');

  // Microscope evidence: the W2 joint is only revealed at magnification, raking light, and sharp focus.
  await page.locator('.evidence-item').nth(1).getByRole('button', { name: 'Open microscope' }).click();
  await page.locator('.case-site-list button').filter({ hasText: 'W2 joint' }).click();
  await page.getByRole('button', { name: 'Pan to site' }).click();
  await page.locator('.case-scope-controls input[type="range"]').nth(0).fill('4');
  await page.locator('.case-scope-controls select').selectOption('raking');
  await page.locator('.case-scope-controls input[type="range"]').nth(2).fill('60');
  await focusUntilRevealed(page);

  // Solver evidence: a predicted known-good value is checked against the healthy board.
  await page.locator('.evidence-item').nth(2).getByRole('button', { name: 'Open solver' }).click();
  await page.getByPlaceholder('Predicted value').first().fill('5');
  await page.getByRole('button', { name: 'Check prediction' }).click();
  await expect(page.locator('.case-prediction').first()).toContainText('within');

  // Diagnosis: the wrong component is penalised; the open joint passes with measured evidence.
  await page.locator('.case-check').filter({ hasText: 'R2 · resistor' }).locator('input').check();
  await page.getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(page.locator('.case-feedback')).toContainText('Not yet');
  await page.locator('.case-check').filter({ hasText: 'R2 · resistor' }).locator('input').uncheck();
  await page.locator('.case-check').filter({ hasText: 'W2 ·' }).locator('input').check();
  await page.getByLabel('Hypothesis').fill('The output reads 0 V although the supply is 10 V, so the W2 joint between the two divider resistors is open.');
  await page.getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(page.locator('.case-feedback')).toContainText('Passed');

  // Repair is verified on the live board. Before the joint is reflowed the solver rejects it.
  await page.getByRole('button', { name: 'Verify repair' }).click();
  await expect(page.locator('.case-repair')).toContainText('remain');
  await expect(page.locator('.case-repair .payment-confirmation')).toHaveCount(0);

  const before = await paidCredits(page);
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await page.locator('.missing-joints').getByRole('button', { name: 'Reflow joint' }).click();
  await page.getByRole('button', { name: 'Test repaired circuit' }).click();
  await expect(page.locator('.case-repair .payment-confirmation')).toContainText('Case paid once');
  expect(await paidCredits(page)).toBe(before + 60);

  // The paid case cannot be paid again, and the record survives a reload.
  await expect(page.getByRole('button', { name: 'Verify repair' })).toBeDisabled();
  await page.reload();
  await nav(page, 'Repair missions');
  await page.locator('.track-switch button').filter({ hasText: 'Diagnostic cases' }).click();
  await expect(page.locator('.case-card').nth(0)).toContainText('Paid');
  await expect(page.locator('.case-card').nth(1)).toContainText('Open');
  await expect(page.getByRole('button', { name: 'Verify repair' })).toBeDisabled();
  expect(await paidCredits(page)).toBe(before + 60);
  await expectNoBrowserErrors(errors);
});

test('case progression: a locked case cannot be opened, and a diagnosis without evidence or repair is never paid', async ({ page }) => {
  const errors = watchErrors(page);
  await openCases(page);
  await expect(page.locator('.case-card').nth(1)).toBeDisabled();
  const before = await paidCredits(page);
  // The first case has no evidence yet: a wrong diagnosis is scored, not passed, and the repair cannot be verified.
  await page.locator('.case-check').filter({ hasText: 'R2 · resistor' }).locator('input').check();
  await page.getByLabel('Hypothesis').fill('A guess without any readings from the instruments yet.');
  await page.getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(page.locator('.case-feedback')).toContainText('Not yet');
  await page.getByRole('button', { name: 'Verify repair' }).click();
  await expect(page.locator('.case-repair .payment-confirmation')).toHaveCount(0);
  expect(await paidCredits(page)).toBe(before);
  await expectNoBrowserErrors(errors);
});

test('the case track is usable on a phone: stacked layout, no horizontal overflow, and every stage reachable', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openLab(page);
  await dismissOnboarding(page);
  await page.locator('.mobile-menu-button').click();
  await nav(page, 'Repair missions');
  await page.locator('.track-switch button').filter({ hasText: 'Diagnostic cases' }).click();
  await expect(page.locator('.case-track')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // Stacked: the bench sits above the instruments, the evidence above the diagnosis.
  const order = await page.evaluate(() => {
    const top = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
    return [top('.case-bench'), top('.case-instruments'), top('.case-evidence'), top('.case-diagnosis'), top('.case-repair')];
  });
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(page.locator('.case-tabs')).toBeVisible();
  await page.getByRole('tab', { name: 'Microscope' }).click();
  await expect(page.locator('.case-site-list')).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('the Shortcuts control sits in the top bar and no longer covers scope exercise controls', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await dismissOnboarding(page);
  await expect(page.locator('.topbar .shortcuts-button')).toBeVisible();
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Oscilloscope"]').click();
  await page.getByRole('tab', { name: 'Troubleshoot' }).click();
  await page.getByRole('button', { name: 'Load exercise circuit on the scope' }).click();
  await page.getByRole('button', { name: /Pulse train: duty cycle and frequency/ }).click();
  const check = page.locator('.scope-question').first().getByRole('button', { name: 'Check' });
  await expect(check).toBeVisible();
  // Nothing else is painted on top of the Check button at its centre.
  const hit = await check.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(target && (target === element || element.contains(target)));
  });
  expect(hit).toBe(true);
  await page.locator('.topbar .shortcuts-button').click();
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
  await expectNoBrowserErrors(errors);
});
