import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

const taskTitles = ['Resistance and ohmic behavior', 'Current and complete circuits', 'Amplifier fundamentals', 'AC phase and filter topology', 'Temperature sensor calibration'];

test('practical final assessment grades readings from fresh lesson simulations', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Academy');
  for (let index = 0; index < taskTitles.length; index += 1) {
    await page.getByRole('button', { name: 'Practical assessment', exact: true }).click();
    await page.locator('.practical-task').nth(index).getByRole('button', { name: 'Open lesson' }).click();
    await expect(page.locator('#lesson-detail h1')).toHaveText(taskTitles[index]);
    await page.getByRole('button', { name: 'Run experiment', exact: true }).click();
    const result = page.locator('.experiment-result-heading span');
    await expect(result).toBeVisible();
    const reading = (await result.textContent())?.match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/i)?.[0];
    expect(reading).toBeTruthy();
    await page.getByRole('button', { name: 'Practical assessment', exact: true }).click();
    await page.locator('.practical-task').nth(index).locator('input[type="number"]').fill(reading!);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Practical assessment', exact: true }).click();
  await page.getByRole('button', { name: 'Submit practical assessment' }).click();
  await expect(page.locator('.assessment-score')).toHaveText('Score: 5/5 · 100%');
  await expect(page.locator('.practical-task-feedback.success')).toHaveCount(5);
  await expectNoBrowserErrors(errors);
});
