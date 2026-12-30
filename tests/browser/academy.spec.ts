import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('guided lesson completes through simulation, measurement, and quiz', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Academy');
  await page.getByRole('button', { name: 'Load & run demo' }).click();
  await expect(page.locator('.studio-page')).toBeVisible();
  await nav(page, 'Academy');
  await page.getByRole('button', { name: 'Run experiment', exact: true }).click();
  await expect(page.locator('.experiment-result')).toBeVisible();
  await page.getByLabel('Your reading (Ω)').fill('1000');
  await page.getByRole('button', { name: 'Check reading' }).click();
  await expect(page.locator('.measurement-section .feedback.success')).toBeVisible();
  await page.getByRole('button', { name: /4,700 Ω/ }).click();
  await expect(page.getByText(/LESSON COMPLETE · \+100 XP/)).toBeVisible();
  await expectNoBrowserErrors(errors);
});

test('advanced delay and tolerance courses report solver-backed results', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Academy');
  await page.locator('.lesson-list-item').filter({ hasText: 'Digital timing and propagation delay' }).click();
  await page.getByRole('button', { name: 'Run experiment', exact: true }).click();
  await expect(page.locator('.experiment-result')).toContainText(/2\.00000e-4 s/);
  await expect(page.locator('.experiment-result')).toContainText('not a vendor propagation-delay specification');
  await page.getByLabel('Your reading (s)').fill('0.0002');
  await page.getByRole('button', { name: 'Check reading' }).click();
  await expect(page.locator('.measurement-section .feedback.success')).toBeVisible();

  await page.locator('.lesson-list-item').filter({ hasText: 'Component tolerances' }).click();
  await page.getByRole('button', { name: 'Run experiment', exact: true }).click();
  await expect(page.locator('.experiment-result')).toContainText(/4\.75–5\.25 V/);
  await expect(page.locator('.experiment-result')).toContainText('four simulated DC corners');
  await expectNoBrowserErrors(errors);
});

test('assessment and timed challenge preserve scoring workflows', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Academy');
  await page.getByRole('button', { name: 'Skill check', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Electronics skill check' });
  const answers = ['C 4,700 Ω', 'B Potential difference between two probes', 'C It becomes zero', 'C 3 kΩ', 'A 3 mA'];
  for (const answer of answers) {
    await dialog.getByRole('button', { name: new RegExp(`^${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click();
  }
  await dialog.getByRole('button', { name: 'Submit skill check' }).click();
  await expect(page.getByText('Score: 5/5 · 100%')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Timed challenge', exact: true }).click();
  await page.getByPlaceholder('Reading (V)').fill('5');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText(/Correct — 5 V\. \+75 XP/)).toBeVisible();
  await expectNoBrowserErrors(errors);
});
