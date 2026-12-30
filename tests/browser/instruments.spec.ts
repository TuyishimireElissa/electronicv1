import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

const instrumentNames = ['Multimeter', 'Oscilloscope', 'Function generator', 'Bench power', 'Logic analyzer', 'LCR meter', 'Frequency counter', 'Thermal camera', 'Component tester', 'Bode plot'];

test('instrument panels and roving keyboard navigation are usable', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  for (const name of instrumentNames) {
    await page.locator(`.instrument-tab-strip button[title="${name}"]`).click();
    await expect(page.locator('.instrument-active .instrument')).toBeVisible();
    await expect(page.locator('.instrument-active h2')).toHaveCount(1);
  }
  await page.locator('.instrument-tab-strip button[title="Multimeter"]').click();
  const multimeterTab = page.locator('.instrument-tab-strip button[title="Multimeter"]');
  await multimeterTab.focus();
  await multimeterTab.press('ArrowRight');
  await expect(page.locator('.instrument-tab-strip button[title="Oscilloscope"]')).toHaveAttribute('aria-selected', 'true');
  await page.locator('.instrument-tab-strip button[title="Oscilloscope"]').press('End');
  await expect(page.locator('.instrument-tab-strip button[title="Bode plot"]')).toHaveAttribute('aria-selected', 'true');
  await page.locator('.instrument-tab-strip button[title="Bode plot"]').press('Home');
  await expect(multimeterTab).toHaveAttribute('aria-selected', 'true');
  await expectNoBrowserErrors(errors);
});

test('simulated instrument measurements and exports run', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Frequency counter"]').click();
  await page.getByLabel('Input signal').selectOption('source:V2');
  await page.getByLabel('Gate time (s)').fill('0.01');
  await page.getByRole('button', { name: 'Acquire gate' }).click();
  await expect(page.getByText('GATE ACQUIRED', { exact: true })).toBeVisible();
  const frequency = Number(await page.locator('.counter-display > strong').textContent());
  expect(Math.abs(frequency - 1000)).toBeLessThan(10);

  await page.locator('.instrument-tab-strip button[title="LCR meter"]').click();
  await page.getByRole('button', { name: 'Measure impedance' }).click();
  await expect(page.locator('.lcr-primary')).toBeVisible();

  await page.locator('.instrument-tab-strip button[title="Bode plot"]').click();
  await page.getByRole('button', { name: 'Run AC sweep' }).click();
  await expect(page.locator('.bode-plot').first()).toBeVisible();
  const bodeDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  expect((await bodeDownload).suggestedFilename()).toBe('bode-response.csv');

  await page.locator('.instrument-tab-strip button[title="Oscilloscope"]').click();
  await expect(page.locator('.oscilloscope')).toBeVisible();
  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV', exact: true }).click();
  expect((await csvDownload).suggestedFilename()).toBe('oscilloscope-waveform.csv');
  const svgDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'SVG', exact: true }).click();
  expect((await svgDownload).suggestedFilename()).toBe('oscilloscope-waveform.svg');
  await expectNoBrowserErrors(errors);
});
