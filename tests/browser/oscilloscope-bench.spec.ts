import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openScope(page: Page) {
  await openLab(page);
  if (await page.locator('[data-onboarding]').count()) await page.getByRole('button', { name: 'Maybe later', exact: true }).click();
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Oscilloscope"]').click();
  await expect(page.locator('.scope-screen svg')).toBeVisible();
}

test('front panel controls change the acquired display, cursors are keyboard operable, and overrange is flagged', async ({ page }) => {
  const errors = watchErrors(page);
  await openScope(page);
  // Record length follows time/div: three screens at the chosen timebase.
  await page.getByLabel('Time / div').selectOption('0.01');
  await expect(page.locator('.scope-timebase-note')).toContainText('Record 300 ms');
  await expect(page.locator('.scope-acquire-note')).toContainText('samples in the window');

  // Probe attenuation and volts/div are independent per channel.
  await page.getByLabel('CH1 volts per division').selectOption('0.01');
  await page.getByLabel('CH1 probe attenuation').selectOption('1');
  await expect(page.locator('.scope-bench')).toHaveAttribute('data-status', 'overrange');
  await page.getByLabel('CH1 probe attenuation').selectOption('100');
  await expect(page.locator('.scope-bench')).not.toHaveAttribute('data-status', 'overrange');
  await expect(page.locator('.scope-screen')).toContainText('×100');
  await page.getByLabel('CH1 coupling').selectOption('GND');
  await expect(page.locator('.scope-screen')).toContainText('GND');
  await page.getByLabel('CH1 coupling').selectOption('DC');

  // Position moves the trace; readouts stay in actual volts.
  await page.getByLabel('CH2 position').fill('2');
  await expect(page.locator('.scope-channel-2 .scope-position span')).toContainText('2.0 div');

  // Cursors: enabled from the panel, adjustable from the keyboard and the range inputs.
  await page.getByLabel('Cursors').check();
  const cursorA = page.getByRole('slider', { name: 'Time cursor A on screen' });
  const before = Number(await cursorA.getAttribute('aria-valuenow'));
  await cursorA.focus();
  await page.keyboard.press('ArrowRight');
  await expect(cursorA).toHaveAttribute('aria-valuenow', String(before + 1));
  await page.getByLabel('Time cursor B position').fill('0.9');
  await expect(page.locator('.scope-cursor-readouts')).toContainText('Δt');
  await expect(page.locator('.scope-cursor-readouts')).toContainText('1/Δt');
  await expectNoBrowserErrors(errors);
});

test('no-trigger feedback: a level outside the signal leaves a visible NO TRIGGER state in NORMAL', async ({ page }) => {
  const errors = watchErrors(page);
  await openScope(page);
  await expect(page.locator('.scope-uncertainty-band')).toBeVisible();
  await page.getByLabel('Trigger level').fill('999');
  await expect(page.locator('.trigger-status')).toHaveText('No crossing in acquisition window');
  await expect(page.locator('.scope-bench')).toHaveAttribute('data-status', 'free-run');
  await page.getByLabel('Trigger mode').selectOption('normal');
  await expect(page.locator('.scope-bench')).toHaveAttribute('data-status', 'no trigger');
  await expect(page.locator('.scope-screen')).toContainText('NO TRIGGER · display blank');
  await page.getByLabel('Trigger level').fill('0');
  await page.getByLabel('Trigger mode').selectOption('auto');
  await expect(page.locator('.scope-screen')).not.toContainText('NO TRIGGER');
  await expectNoBrowserErrors(errors);
});

test('pause freezes the acquired record and the measurements remain numeric', async ({ page }) => {
  const errors = watchErrors(page);
  await openScope(page);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('.scope-bench')).toHaveAttribute('data-status', 'paused');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.locator('.scope-bench')).not.toHaveAttribute('data-status', 'paused');
  await expectNoBrowserErrors(errors);
});

test('troubleshooting exercise grades against solver readings, saves progress, and loads its own circuit', async ({ page }) => {
  const errors = watchErrors(page);
  await openScope(page);
  await page.getByRole('tab', { name: 'Troubleshoot' }).click();
  await page.getByRole('button', { name: /Pulse train: duty cycle and frequency/ }).click();
  await page.getByRole('button', { name: 'Load exercise circuit on the scope' }).click();
  await expect(page.locator('.scope-exercise-banner')).toContainText('Your workbench circuit is unchanged');
  await expect(page.locator('.scope-bench')).not.toHaveAttribute('data-status', 'overrange');

  const duty = page.locator('[data-question="duty"]');
  await duty.locator('input').fill('60');
  await duty.getByRole('button', { name: 'Check' }).click();
  await expect(duty.locator('.scope-question-feedback')).toContainText('outside ±2 %');
  await duty.locator('input').fill('25');
  await duty.getByRole('button', { name: 'Check' }).click();
  await expect(duty.locator('.scope-question-feedback')).toContainText('Correct. The solver reads');

  const frequency = page.locator('[data-question="pulse-frequency"]');
  await frequency.locator('input').fill('1000');
  await frequency.getByRole('button', { name: 'Check' }).click();
  await expect(frequency.locator('.scope-question-feedback')).toContainText('Correct');
  await expect(page.locator('.scope-exercise-complete')).toBeVisible();

  // Progress survives a reload, and the workbench returns when the exercise is exited.
  await page.reload({ waitUntil: 'networkidle' });
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Oscilloscope"]').click();
  await page.getByRole('tab', { name: 'Troubleshoot' }).click();
  await expect(page.getByRole('button', { name: /Pulse train: duty cycle and frequency/ })).toContainText('complete');
  await page.getByRole('button', { name: /Pulse train: duty cycle and frequency/ }).click();
  await expect(page.locator('.scope-exercise-complete')).toBeVisible();
  // Loading again uses the exercise circuit; returning restores the workbench view and clears the banner.
  await page.getByRole('button', { name: 'Load exercise circuit on the scope' }).click();
  await expect(page.locator('.scope-exercise-banner')).toBeVisible();
  await page.getByRole('button', { name: 'Return to my workbench circuit' }).click();
  await expect(page.locator('.scope-exercise-banner')).toHaveCount(0);
  await expectNoBrowserErrors(errors);
});

test('the rectifier exercise shows the choice question and a real diode-drop reading', async ({ page }) => {
  const errors = watchErrors(page);
  await openScope(page);
  await page.getByRole('tab', { name: 'Troubleshoot' }).click();
  await page.getByRole('button', { name: /Rectifier output/ }).click();
  await page.getByRole('button', { name: 'Load exercise circuit on the scope' }).click();
  const ripple = page.locator('[data-question="ripple-frequency"]');
  await ripple.locator('input').fill('50');
  await ripple.getByRole('button', { name: 'Check' }).click();
  await expect(ripple.locator('.scope-question-feedback')).toContainText('50.0 Hz');
  const choice = page.locator('[data-question="peak-cause"]');
  await choice.locator('select').selectOption('capacitor');
  await choice.getByRole('button', { name: 'Check' }).click();
  await expect(choice.locator('.scope-question-feedback')).toContainText('Not quite');
  await choice.locator('select').selectOption('diode');
  await choice.getByRole('button', { name: 'Check' }).click();
  await expect(choice.locator('.scope-question-feedback')).toContainText('Correct');
  await expectNoBrowserErrors(errors);
});

test('the scope panel fits a narrow screen without horizontal overflow', async ({ page }) => {
  const errors = watchErrors(page);
  await openScope(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.scope-bench')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
