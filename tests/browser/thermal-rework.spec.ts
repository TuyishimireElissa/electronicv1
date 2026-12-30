import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openThermal(page: Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Hot-air & microscope' }).click();
  await expect(page.locator('.thermal-workspace')).toBeVisible();
}

async function setRange(page: Page, label: string, value: number) {
  const input = page.getByLabel(label, { exact: true });
  await input.evaluate((element, nextValue) => {
    const inputElement = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(inputElement, String(nextValue));
    inputElement.dispatchEvent(new Event('input', { bubbles: true }));
    inputElement.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function startMission(page: Page, station: string, mission: string) {
  await page.getByLabel('Thermal station').selectOption(station);
  await page.getByLabel('Thermal repair mission').selectOption(mission);
  await page.getByRole('button', { name: 'Start thermal repair mission' }).click();
  await expect(page.locator('.thermal-scene')).toBeVisible();
}

async function prepareDiagnosis(page: Page) {
  await page.getByRole('button', { name: 'Run diagnostic measurement' }).click();
  await expect(page.locator('.thermal-evidence-panel')).toContainText('1/1 faults');
  await page.getByLabel('Isolate circuit power').check();
  await page.getByLabel('ESD mat', { exact: true }).check();
  await page.getByLabel('Wrist strap', { exact: true }).check();
  await page.getByRole('button', { name: 'Open mission board' }).click();
  for (const label of ['Fume extractor', 'Heat mat', 'Board clamp']) await page.getByLabel(label, { exact: true }).check();
  await page.getByRole('button', { name: 'Microscope', exact: true }).click();
  await setRange(page, 'Microscope zoom', 2);
  await setRange(page, 'Microscope focus', 50);
  await page.getByRole('button', { name: 'Inspect target' }).click();
  const inspection = await page.locator('.thermal-microscope-panel').textContent();
  const hypothesis = inspection?.includes('cold joint') ? 'Cold joint' : 'Open component';
  await page.getByRole('button', { name: hypothesis, exact: true }).click();
  await expect(page.locator('.thermal-evidence-list')).toContainText('Diagnosis ✓');
}

async function hotAirRemove(page: Page) {
  await page.getByRole('button', { name: 'Hot air', exact: true }).click();
  await page.getByRole('button', { name: 'Apply hot-air pulse' }).click();
  const scene = page.locator('.thermal-scene');
  expect(Number(await scene.getAttribute('data-joint-temp'))).toBeGreaterThanOrEqual(180);
  await expect(scene).toHaveAttribute('data-thermal-damage', 'false');
  await page.getByRole('button', { name: 'Desolder target' }).click();
  await expect(scene).toHaveAttribute('data-joint-state', 'desoldered');
  await page.getByRole('button', { name: 'Cool / rest' }).click();
  expect(Number(await scene.getAttribute('data-joint-temp'))).toBeLessThanOrEqual(80);
}

async function placeReplacement(page: Page) {
  await page.getByRole('button', { name: 'Tweezers', exact: true }).click();
  await page.getByRole('button', { name: 'Place replacement' }).click();
  await expect(page.locator('.thermal-scene')).toHaveAttribute('data-joint-state', 'replacement-open');
}

async function verify(page: Page) {
  await page.getByRole('button', { name: 'Cool / rest' }).click();
  await page.getByLabel('Isolate circuit power').uncheck();
  await page.getByRole('button', { name: 'Verify repair', exact: true }).click();
  await expect(page.locator('.thermal-workspace')).toContainText('MISSION VERIFIED');
  await expect(page.locator('.thermal-message')).toContainText('Repair verified');
}

test('KADA hot-air mission inspects, removes, reflows, cools, verifies, and restores progress', async ({ page }) => {
  const errors = watchErrors(page);
  await openThermal(page);
  await startMission(page, 'kada-878d', 'mouse-indicator');
  await prepareDiagnosis(page);
  await hotAirRemove(page);
  await placeReplacement(page);
  await page.getByRole('button', { name: 'Hot air', exact: true }).click();
  await page.getByRole('button', { name: 'Apply hot-air pulse' }).click();
  await page.getByRole('button', { name: 'Reflow with hot air' }).click();
  await expect(page.locator('.thermal-scene')).toHaveAttribute('data-joint-state', 'repaired');
  await verify(page);
  await expect(page.locator('.thermal-score-panel')).toContainText('100/100');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('eml:profile') ?? '{}').xp)).toBeGreaterThanOrEqual(200);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('eml:progress') ?? '{}').missions?.['mouse-indicator']?.solved)).toBe(true);

  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Hot-air & microscope' }).click();
  await expect(page.locator('.thermal-workspace')).toContainText('MISSION VERIFIED');
  await expect(page.locator('.thermal-score-panel')).toContainText('100/100');
  await expectNoBrowserErrors(errors);
});

test('8586 iron and solder-feed mission replaces the failed LED and verifies offline state', async ({ page }) => {
  const errors = watchErrors(page);
  await openThermal(page);
  await startMission(page, 'station-8586', 'led-lamp-failure');
  await prepareDiagnosis(page);
  await hotAirRemove(page);
  await placeReplacement(page);
  await page.getByRole('button', { name: 'Soldering iron', exact: true }).click();
  await page.getByLabel('0.8 mm solder wire', { exact: true }).check();
  await page.getByRole('button', { name: 'Apply iron pulse' }).click();
  await page.getByRole('button', { name: 'Solder with iron' }).click();
  await expect(page.locator('.thermal-scene')).toHaveAttribute('data-joint-state', 'repaired');
  await verify(page);
  await expect(page.locator('.thermal-evidence-panel')).toContainText('Fresh solve ✓');
  await expectNoBrowserErrors(errors);
});

test('thermal bench enforces safe handling and fits a narrow screen', async ({ page }) => {
  const errors = watchErrors(page);
  await openThermal(page);
  await startMission(page, 'kada-878d', 'mouse-indicator');
  await page.getByRole('button', { name: 'Desolder target' }).click();
  await expect(page.locator('.thermal-message')).toContainText('Open the mission board');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.thermal-workspace')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
