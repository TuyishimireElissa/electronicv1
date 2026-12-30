import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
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

test('logic analyzer initializes eight selectable channels and exports thresholded CSV', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Logic analyzer"]').click();
  const analyzer = page.locator('.logic-analyzer');
  await expect(analyzer).toHaveAttribute('data-logic-channels', '8');
  const channelChecks = analyzer.locator('.logic-controls input[type="checkbox"]');
  await expect(channelChecks).toHaveCount(8);
  const enabled = await channelChecks.evaluateAll((inputs) => inputs.filter((input) => (input as HTMLInputElement).checked).length);
  expect(enabled).toBeGreaterThan(4);
  const downloadPromise = page.waitForEvent('download');
  await analyzer.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('logic-analyzer.csv');
  const path = await download.path();
  expect(path).not.toBeNull();
  const csv = await readFile(path!, 'utf8');
  const lines = csv.trim().split('\n');
  expect(lines[0].startsWith('time_s,')).toBe(true);
  expect(lines[0].split(',').length).toBeGreaterThan(2);
  expect(lines.length).toBeGreaterThan(2);
  for (const row of lines.slice(1)) {
    for (const value of row.split(',').slice(1)) expect(['0', '1', '']).toContain(value);
  }
  await expectNoBrowserErrors(errors);
});

test('bench supply current limiting changes the solved source state', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Bench power"]').click();
  await page.getByLabel('Current limit').fill('0.001');
  await page.getByRole('button', { name: 'Run supply', exact: true }).click();
  await expect(page.locator('.bench-power')).toContainText('CURRENT LIMIT');
  const deliveredText = await page.locator('.supply-display > div').nth(1).locator('strong').textContent();
  const delivered = Number(deliveredText?.replace(/[^0-9.-]/g, ''));
  expect(delivered).toBeGreaterThan(0);
  expect(delivered).toBeLessThanOrEqual(0.0011);
  await expectNoBrowserErrors(errors);
});

test('function generator edits the netlist and component tester runs a copied-circuit measurement', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip button[title="Function generator"]').click();
  await page.getByLabel('Waveform').selectOption('square');
  await page.getByLabel('Frequency (Hz)').fill('2000');
  await page.getByRole('button', { name: 'Apply & run', exact: true }).click();
  await page.waitForFunction(() => {
    const saved = JSON.parse(localStorage.getItem('eml:current') ?? 'null');
    const source = saved?.components?.find((component: { id: string }) => component.id === 'V2');
    return source?.params?.waveform === 'square' && Number(source?.params?.frequency) === 2000;
  });
  await page.locator('.instrument-tab-strip button[title="Component tester"]').click();
  await page.getByLabel('Component under test').selectOption('R1');
  await page.getByRole('button', { name: 'Run component test', exact: true }).click();
  await expect(page.locator('.test-result')).toContainText('R1 continuity test');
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
