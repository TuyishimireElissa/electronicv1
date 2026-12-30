import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openProfessionalLab(page: Page): Promise<void> {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await expect(page.locator('.professional-lab-page')).toBeVisible();
}

test('board profiles enforce supported pins and persist the selected behavioral map', async ({ page }) => {
  const errors = watchErrors(page);
  await openProfessionalLab(page);
  await page.locator('.professional-tabs button').filter({ hasText: 'Firmware & sensors' }).click();
  await page.getByLabel('Controller board profile').selectOption('esp32');
  await expect(page.locator('.lab-section-heading h2')).toHaveText('ESP32 development board workbench');
  await page.getByRole('textbox', { name: 'Firmware code' }).fill('void setup() { pinMode(18, OUTPUT); analogWrite(18, 100); Serial.println("ESP32 PWM"); } void loop() {}');
  await page.getByRole('button', { name: 'Run firmware', exact: true }).click();
  await expect(page.locator('.serial-monitor')).toContainText('ESP32 PWM');
  await expect(page.locator('.inline-error')).toHaveCount(0);
  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Firmware & sensors' }).click();
  await expect(page.getByLabel('Controller board profile')).toHaveValue('esp32');
  await page.getByLabel('Controller board profile').selectOption('wemos');
  await expect(page.getByLabel(/Distance/)).toBeVisible();
  await expect(page.getByLabel(/Temperature/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'DHT11-style environmental readout' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'PWM and timer' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Firmware code' }).fill('void setup() { Serial.println(analogRead(A1)); } void loop() {}');
  await page.getByRole('button', { name: 'Run firmware', exact: true }).click();
  await expect(page.locator('[role="alert"]')).toContainText('not supported');
  await page.getByRole('textbox', { name: 'Firmware code' }).fill('void setup( {');
  await page.getByLabel('Controller board profile').selectOption('esp32');
  await expect(page.locator('.inline-error')).toContainText('Expected');
  await expect(page.getByLabel('Controller board profile')).toHaveValue('esp32');
  await expectNoBrowserErrors(errors);
});

test('peripheral, motor, converter, PC, and RJ45 drills change real state', async ({ page }) => {
  const errors = watchErrors(page);
  await openProfessionalLab(page);
  await page.locator('.professional-tabs button').filter({ hasText: 'Component drills' }).click();
  await page.getByLabel('Peripheral model').selectOption('ds3231-rtc');
  await page.getByLabel('RTC seconds').fill('3661');
  await expect(page.locator('.drill-readout')).toContainText('01:01:01');
  await page.getByLabel('Peripheral model').selectOption('micro-sd-module');
  await page.getByLabel('Filename').fill('new log.txt');
  await page.getByRole('button', { name: 'Write filename locally' }).click();
  await expect(page.locator('.drill-readout')).toContainText('new_log.txt');
  await page.getByLabel('Peripheral model').selectOption('keypad-4x5');
  await page.getByLabel('Keypad key').selectOption('H');
  await expect(page.locator('.drill-readout')).toContainText('ROW 4, COLUMN 5');
  await page.getByLabel('Peripheral model').selectOption('hc-sr501');
  await page.locator('.drill-check input').check();
  await expect(page.locator('.drill-readout')).toContainText('HIGH · MOTION');
  await page.getByLabel('Peripheral model').selectOption('i2c-lcd-16x2');
  await page.getByLabel('Display text').fill('TEMP 25.0 C\nHUM 50 %');
  await expect(page.locator('.drill-readout')).toContainText('TEMP 25.0 C');
  await expect(page.locator('.drill-readout')).toContainText('HUM 50 %');
  await page.getByLabel('Peripheral model').selectOption('oled-1-3');
  await page.getByLabel('Display text').fill('HELLO\nWORLD');
  await expect(page.locator('.drill-readout')).toContainText('HELLO');
  await expect(page.locator('.drill-readout')).toContainText('WORLD');
  await page.getByLabel('Peripheral model').selectOption('tm1637-display');
  await page.getByLabel('Display text').fill('31.5');
  await expect(page.locator('.drill-readout')).toContainText('31.5');
  await page.getByLabel('Peripheral model').selectOption('rfid-1356');
  await page.getByLabel('Tag ID').fill('TAG-42');
  await expect(page.locator('.drill-readout')).toContainText('SIMULATED TAG');
  await expect(page.locator('.drill-readout')).toContainText('no RF');
  await page.getByLabel('Peripheral model').selectOption('sim800l-gsm');
  await expect(page.locator('.drill-readout')).toContainText('SIMULATED NETWORK');
  await page.getByLabel('Peripheral model').selectOption('load-cell-hx711');
  await page.getByLabel('Load kilograms').fill('0.5');
  await expect(page.locator('.drill-readout')).toContainText('2.500 V');

  await page.locator('.drill-nav button').filter({ hasText: 'DC motor & driver' }).click();
  await expect(page.locator('.motor-readout')).toContainText('0.4167 A');
  await expect(page.locator('.motor-readout')).toContainText('2.083 W');
  await page.getByLabel('Motor PWM').focus();
  await page.getByLabel('Motor PWM').press('Home');
  await expect(page.locator('.motor-readout')).toContainText('0.0000 A');

  await page.locator('.drill-nav button').filter({ hasText: 'Power converters' }).click();
  await page.getByLabel('Power model').selectOption('buck');
  await page.getByLabel('Converter input voltage').fill('12');
  await expect(page.locator('.motor-readout')).toContainText('6.000 V');
  await expect(page.locator('.motor-readout')).toContainText('0.3333 A');

  await page.locator('.drill-nav button').filter({ hasText: 'PC compatibility bench' }).click();
  await expect(page.locator('.post-result')).toContainText('SIMULATED POST PASS');
  await page.getByLabel('PC ram').selectOption('ddr5-generic');
  await expect(page.locator('.post-result')).toContainText('SIMULATED POST BLOCKED');
  await page.getByLabel('PC ram').selectOption('ddr4-generic');
  await expect(page.locator('.post-result')).toContainText('SIMULATED POST PASS');

  await page.locator('.drill-nav button').filter({ hasText: 'RJ45 continuity repair' }).click();
  await expect(page.locator('.drill-heading')).toContainText('FAULTS FOUND');
  await page.getByRole('button', { name: 'Repair all detected faults' }).click();
  await expect(page.locator('.drill-actions')).toContainText('PASS · all eight destinations and continuity checks pass');
  await expect(page.getByLabel('Wire 7 open')).not.toBeChecked();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
