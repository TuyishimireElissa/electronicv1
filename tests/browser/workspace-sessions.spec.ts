import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function dismissOnboarding(page: Page) {
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
}

async function openRepairs(page: Page) {
  await openLab(page);
  await dismissOnboarding(page);
  await nav(page, 'Repair missions');
  await expect(page.locator('.workspace-panel')).toBeVisible();
}

async function openCases(page: Page) {
  await openRepairs(page);
  await page.locator('.track-switch button').filter({ hasText: 'Diagnostic cases' }).click();
  await expect(page.locator('.case-track')).toBeVisible();
}

async function paidCredits(page: Page): Promise<number> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('eml:profile') ?? '{}').credits ?? 0);
}

/** Find the sharp focus setting the way a learner would: read the hint and bisect. */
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

/** Evidence and a passing diagnosis for case 1, without repairing the board. */
async function evidenceAndDiagnosisForCaseOne(page: Page) {
  await page.locator('.evidence-item').nth(0).getByRole('button', { name: 'Log reading' }).click();
  await expect(page.locator('.evidence-item').nth(0)).toContainText('Confirmed');
  await page.locator('.evidence-item').nth(1).getByRole('button', { name: 'Open microscope' }).click();
  await page.locator('.case-site-list button').filter({ hasText: 'W2 joint' }).click();
  await page.getByRole('button', { name: 'Pan to site' }).click();
  await page.locator('.case-scope-controls input[type="range"]').nth(0).fill('4');
  await page.locator('.case-scope-controls select').selectOption('raking');
  await page.locator('.case-scope-controls input[type="range"]').nth(2).fill('60');
  await focusUntilRevealed(page);
  await page.locator('.evidence-item').nth(2).getByRole('button', { name: 'Open solver' }).click();
  await page.getByPlaceholder('Predicted value').first().fill('5');
  await page.getByRole('button', { name: 'Check prediction' }).click();
  await expect(page.locator('.case-prediction').first()).toContainText('within');
  await page.locator('.case-check').filter({ hasText: 'W2 ·' }).locator('input').check();
  await page.getByLabel('Hypothesis').fill('The output reads 0 V although the supply is 10 V, so the W2 joint between the two divider resistors is open.');
  await page.getByRole('button', { name: 'Submit diagnosis' }).click();
  await expect(page.locator('.case-feedback')).toContainText('Passed');
}

/** Reflow the open joint on the live board and leave the station without verifying. */
async function reflowCaseOneJointAndLeave(page: Page) {
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await page.locator('.missing-joints').getByRole('button', { name: 'Reflow joint' }).click();
  await page.getByRole('button', { name: 'Back to diagnostics' }).click();
}

test('an unfinished case survives a switch to a mission board and a reload, then pays exactly once', async ({ page }) => {
  const errors = watchErrors(page);
  await openCases(page);
  await evidenceAndDiagnosisForCaseOne(page);
  const before = await paidCredits(page);
  await reflowCaseOneJointAndLeave(page);

  // Switch to the mission board: the case is saved, not replaced.
  await page.locator('.track-switch button').filter({ hasText: 'Mission board' }).click();
  await expect(page.locator('.workspace-card').filter({ hasText: 'Output tap reads zero' })).toContainText('repair in progress');
  await expect(page.locator('.workspace-card').filter({ hasText: 'Output tap reads zero' })).toContainText('evidence logged');

  // Resume the case from the workspace list: the case track opens with its evidence and repair intact.
  await page.getByRole('button', { name: 'Resume Output tap reads zero' }).click();
  await expect(page.locator('.case-track')).toBeVisible();
  await expect(page.locator('.case-header h2')).toHaveText('Output tap reads zero');
  await expect(page.locator('.evidence-item').nth(0)).toContainText('Confirmed');
  await expect(page.locator('.case-feedback')).toContainText('Passed');
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await expect(page.locator('.missing-joints')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to diagnostics' }).click();

  // A reload keeps the same workspace active and the same unverified repair.
  await page.reload();
  await nav(page, 'Repair missions');
  await expect(page.locator('.case-track')).toBeVisible();
  await expect(page.locator('.case-header h2')).toHaveText('Output tap reads zero');
  await expect(page.locator('.evidence-item').nth(0)).toContainText('Confirmed');
  expect(await paidCredits(page)).toBe(before);

  // Verifying the saved repair pays once. The paid case cannot be paid again, even after another reload.
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await expect(page.locator('.missing-joints')).toHaveCount(0);
  await page.getByRole('button', { name: 'Test repaired circuit' }).click();
  await expect(page.locator('.case-repair .payment-confirmation')).toContainText('Case paid once');
  expect(await paidCredits(page)).toBe(before + 60);
  await expect(page.getByRole('button', { name: 'Verify repair' })).toBeDisabled();
  await page.reload();
  await nav(page, 'Repair missions');
  await expect(page.locator('.workspace-card').filter({ hasText: 'Output tap reads zero' })).toContainText('Paid once');
  await expect(page.getByRole('button', { name: 'Verify repair' })).toBeDisabled();
  expect(await paidCredits(page)).toBe(before + 60);
  await expectNoBrowserErrors(errors);
});

test('reloading a faulty board asks first, and the edited board is kept as a recovered copy that can be loaded back', async ({ page }) => {
  const errors = watchErrors(page);
  await openCases(page);
  await page.locator('.evidence-item').nth(0).getByRole('button', { name: 'Log reading' }).click();
  await reflowCaseOneJointAndLeave(page);

  // The first click only asks. Keeping the repair cancels without losing anything.
  await page.getByRole('button', { name: 'Reload faulty board' }).click();
  await expect(page.locator('.case-reset-confirm')).toContainText('Reload the faulty board?');
  await page.getByRole('button', { name: 'Keep my repair' }).click();
  await expect(page.locator('.case-reset-confirm')).toHaveCount(0);
  await expect(page.locator('.evidence-item').nth(0)).toContainText('Confirmed');

  // Confirming clears the case evidence but keeps the edited board in Workspaces.
  await page.getByRole('button', { name: 'Reload faulty board' }).click();
  await page.getByRole('button', { name: 'Reload and clear evidence' }).click();
  await expect(page.locator('.evidence-item').nth(0)).not.toContainText('Confirmed');
  const recovered = page.locator('.workspace-card.workspace-archive').filter({ hasText: 'edits before reload' });
  await expect(recovered).toHaveCount(1);

  // Loading the recovered copy puts it on the bench and keeps the previous bench as its own copy.
  await page.getByRole('button', { name: /Load .*edits before reload.* to the bench/ }).click();
  await expect(page.locator('.workspace-current')).toContainText('Workbench');
  await expect(page.locator('.workspace-card').filter({ hasText: 'Earlier bench' })).toHaveCount(1);
  await expectNoBrowserErrors(errors);
});

test('the bench is never replaced silently: a blank circuit keeps the previous bench as a recovered copy', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await dismissOnboarding(page);
  await nav(page, 'Circuit studio');
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('eml:current') ?? '{}').components.length as number);
  expect(before).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  await nav(page, 'Repair missions');
  const earlier = page.locator('.workspace-card').filter({ hasText: 'Earlier bench' });
  await expect(earlier).toHaveCount(1);
  await page.getByRole('button', { name: 'Load Earlier bench to the bench' }).click();
  await expect(page.locator('.workspace-current')).toContainText('Workbench');
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('eml:current') ?? '{}').components.length as number);
  expect(after).toBe(before);

  // A recovered copy can be discarded, but only after a confirmation. The active bench is never discarded.
  const copies = page.locator('.workspace-card.workspace-archive');
  const copyCount = await copies.count();
  expect(copyCount).toBeGreaterThan(0);
  const target = copies.first();
  const discardButton = target.getByRole('button', { name: /^Discard / });
  await discardButton.click();
  await expect(page.getByRole('group', { name: /^Confirm discard/ })).toBeVisible();
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(copies).toHaveCount(copyCount);
  await copies.first().getByRole('button', { name: /^Discard / }).click();
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(copies).toHaveCount(copyCount - 1);
  await expect(page.locator('.workspace-card.active')).toContainText('Workbench');
  await expectNoBrowserErrors(errors);
});

test('switching between mission boards keeps each board repaired exactly as it was left', async ({ page }) => {
  const errors = watchErrors(page);
  await openRepairs(page);
  const ledBoard = page.locator('.mission-card').filter({ hasText: 'Indicator LED is dark' });
  const backlightBoard = page.locator('.mission-card').filter({ hasText: 'Backlight does not turn on' });
  const missing = page.locator('.missing-joints');
  await ledBoard.click();
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await expect(missing.getByRole('button', { name: 'Reflow joint' })).toHaveCount(1);
  await missing.getByRole('button', { name: 'Reflow joint' }).click();
  await page.getByRole('button', { name: 'Back to diagnostics' }).click();

  // The other board keeps its own, untouched fault; it is not made repaired by the first board's edit.
  await backlightBoard.click();
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await expect(missing).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to diagnostics' }).click();

  // The first board returns with its reflowed joint still in place.
  await ledBoard.click();
  await page.getByRole('button', { name: 'Open soldering station' }).click();
  await expect(missing).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to diagnostics' }).click();
  await expect(page.locator('.workspace-card').filter({ hasText: 'Edited, not verified' })).toHaveCount(1);
  await expectNoBrowserErrors(errors);
});

test('the full-lab backup carries the active workspace and the case evidence, and restores them', async ({ page }) => {
  const errors = watchErrors(page);
  await openCases(page);
  await page.locator('.evidence-item').nth(0).getByRole('button', { name: 'Log reading' }).click();
  await expect(page.locator('.evidence-item').nth(0)).toContainText('Confirmed');

  await nav(page, 'Settings');
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export full backup' }).click();
  const download = await pendingDownload;
  const backupPath = await download.path();
  const backup = JSON.parse(readFileSync(backupPath!, 'utf8')) as {
    state: { labProgress: { workspace: { active: string; sessions: Record<string, unknown> }; diagnosticCases: { records: Record<string, { evidence: unknown[] }> } } };
  };
  expect(backup.state.labProgress.workspace.active).toBe('mission:case-divider-open');
  expect(backup.state.labProgress.workspace.sessions).toHaveProperty('bench');
  expect(backup.state.labProgress.diagnosticCases.records['case-divider-open']!.evidence).toHaveLength(1);

  // Move away from the case, then restore the backup: the case, its evidence, and the active workspace come back.
  await nav(page, 'Circuit studio');
  await page.getByRole('button', { name: 'New blank circuit', exact: true }).click();
  await nav(page, 'Settings');
  await page.locator('input[type="file"]').setInputFiles(backupPath!);
  await expect(page.getByText(/Restore .*backup/)).toBeVisible();
  await page.getByRole('button', { name: 'Replace local lab' }).click();
  await expect(page.getByText(/Restored \d+ saved projects/)).toBeVisible();
  await nav(page, 'Repair missions');
  await expect(page.locator('.case-track')).toBeVisible();
  await expect(page.locator('.case-header h2')).toHaveText('Output tap reads zero');
  await expect(page.locator('.evidence-item').nth(0)).toContainText('Confirmed');
  await expectNoBrowserErrors(errors);
});

test('the workspace list and the case track fit a phone without horizontal scrolling', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openLab(page);
  await dismissOnboarding(page);
  await page.locator('.mobile-menu-button').click();
  await nav(page, 'Repair missions');
  await expect(page.locator('.workspace-panel')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator('.workspace-panel').getByRole('button', { name: /Return to bench|Resume/ }).first()).toBeVisible();
  await page.locator('.track-switch button').filter({ hasText: 'Diagnostic cases' }).click();
  await expect(page.locator('.case-track')).toBeVisible();
  const caseOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(caseOverflow).toBeLessThanOrEqual(1);
  await expectNoBrowserErrors(errors);
});
