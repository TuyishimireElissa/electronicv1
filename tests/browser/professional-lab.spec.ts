import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openProfessionalLab(page: Page): Promise<void> {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await expect(page.locator('.professional-lab-page')).toBeVisible();
}

async function readSavedProjects(page: Page): Promise<{ id: string; name: string; circuit: { id: string } }[]> {
  return page.evaluate(() => new Promise<{ id: string; name: string; circuit: { id: string } }>((resolve, reject) => {
    const request = indexedDB.open('electronics-master-lab', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const getAll = database.transaction('projects', 'readonly').objectStore('projects').getAll();
      getAll.onerror = () => reject(getAll.error);
      getAll.onsuccess = () => resolve(getAll.result.map((project: { id: string; name: string; circuit: { id: string } }) => ({ id: project.id, name: project.name, circuit: { id: project.circuit.id } })));
    };
  }));
}

test('breadboard holes, solver measurements, repair verification, and local restore work', async ({ page }) => {
  const errors = watchErrors(page);
  await openProfessionalLab(page);
  await expect(page.locator('[data-hole-id]')).toHaveCount(830);
  await page.getByRole('button', { name: 'Load LED example' }).click();
  await page.getByRole('button', { name: 'Place probe A', exact: true }).click();
  await page.locator('[data-hole-id="p-0-0"]').click();
  await page.getByRole('button', { name: 'Place probe B', exact: true }).click();
  await page.locator('[data-hole-id="p-2-0"]').click();
  await expect(page.locator('[data-meter-reading]')).toContainText('5');
  await expect(page.locator('[data-meter-reading]')).toContainText('V');

  await page.getByRole('button', { name: 'Start broken-device mission' }).click();
  await page.getByRole('button', { name: 'Test LED with multimeter' }).click();
  await expect(page.locator('.repair-evidence')).toContainText('No LED current');
  // Verification must fail while the required open fault remains.
  await page.getByRole('button', { name: 'Solder & verify repair' }).click();
  await expect(page.locator('.repair-failure')).toBeVisible();
  await page.getByRole('button', { name: 'Replace LED with tweezers' }).click();
  await page.getByRole('button', { name: 'Solder & verify repair' }).click();
  await expect(page.locator('.repair-success')).toBeVisible();
  await expect(page.locator('.repair-evidence')).not.toContainText('No LED current');

  await page.reload();
  await nav(page, 'Virtual lab');
  await expect(page.locator('[data-placement-id]')).toHaveCount(8);
  await expect(page.locator('[data-hole-id]')).toHaveCount(830);
  await expectNoBrowserErrors(errors);
});

test('schematic handoff preserves an existing saved project', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await page.locator('.save-top').click();
  await expect(page.getByText(/Saved .*locally/)).toBeVisible();
  const before = await readSavedProjects(page);
  expect(before).toHaveLength(1);

  await nav(page, 'Virtual lab');
  await page.getByRole('button', { name: 'Open in schematic studio' }).click();
  await expect(page.locator('.studio-page')).toBeVisible();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText(/Saved .*Virtual lab.*locally/)).toBeVisible();
  const after = await readSavedProjects(page);
  expect(after).toHaveLength(2);
  expect(after.some((project) => project.id === before[0].id && project.circuit.id === before[0].circuit.id)).toBe(true);
  expect(after.some((project) => project.name.includes('breadboard'))).toBe(true);
  await expectNoBrowserErrors(errors);
});

test('behavioral firmware responds to environmental controls and interrupts', async ({ page }) => {
  const errors = watchErrors(page);
  await openProfessionalLab(page);
  await page.locator('.professional-tabs button').filter({ hasText: 'Firmware & sensors' }).click();
  await page.getByRole('button', { name: 'DHT11-style environmental readout' }).click();
  await page.getByRole('button', { name: 'Run firmware', exact: true }).click();
  await page.locator('.environment-control').filter({ hasText: 'Temperature' }).locator('input').fill('35');
  await page.waitForTimeout(250);
  const environmentCard = page.locator('.exercise-list > div').filter({ hasText: 'Read the environment' });
  await environmentCard.getByRole('button', { name: 'Check' }).click();
  await expect(environmentCard).toContainText('PASS');

  await page.getByRole('button', { name: 'HC-SR04-style distance' }).click();
  await page.getByRole('button', { name: 'Run firmware', exact: true }).click();
  await page.locator('.environment-control').filter({ hasText: 'Distance' }).locator('input').fill('75');
  await page.waitForTimeout(250);
  const distanceCard = page.locator('.exercise-list > div').filter({ hasText: 'Read distance' });
  await distanceCard.getByRole('button', { name: 'Check' }).click();
  await expect(distanceCard).toContainText('PASS');

  await page.getByRole('button', { name: 'Motion interrupt', exact: true }).click();
  await page.getByRole('button', { name: 'Run firmware', exact: true }).click();
  await page.locator('.motion-control input').check();
  const interruptCard = page.locator('.exercise-list > div').filter({ hasText: 'Handle motion' });
  await interruptCard.getByRole('button', { name: 'Check' }).click();
  await expect(interruptCard).toContainText('PASS');

  const draft = 'void setup() { Serial.begin(9600); } void loop() { delay(10); }';
  await page.getByRole('textbox', { name: 'Firmware code' }).fill(draft);
  await page.waitForTimeout(100);
  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Firmware & sensors' }).click();
  await expect(page.getByRole('textbox', { name: 'Firmware code' })).toHaveValue(draft);
  await expectNoBrowserErrors(errors);
});

test('catalogue search exposes honest status and the lab fits a narrow screen', async ({ page }) => {
  const errors = watchErrors(page);
  await openProfessionalLab(page);
  await page.locator('.professional-tabs button').filter({ hasText: 'Catalogue & academy' }).click();
  await expect(page.locator('.catalogue-entry').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Search catalogue' }).fill('DHT11');
  await expect(page.locator('.catalogue-entry')).toHaveCount(1);
  await page.locator('[data-catalogue-id="dht11"] summary').click();
  await expect(page.locator('[data-catalogue-id="dht11"]')).toContainText('Behavioral environmental model');
  await page.getByRole('textbox', { name: 'Search catalogue' }).fill('ESP32 development');
  await page.locator('[data-catalogue-id="esp32-devkit"] summary').click();
  await expect(page.locator('[data-catalogue-id="esp32-devkit"]')).toContainText('BEHAVIORAL');
  await expect(page.locator('[data-catalogue-id="esp32-devkit"]')).toContainText('No ESP32 binary');
  await page.locator('.pathway-card').filter({ hasText: 'Soldering and desoldering' }).getByRole('button', { name: 'Open related lab' }).click();
  await expect(page.locator('.professional-tabs button').filter({ hasText: 'Hot-air & microscope' })).toHaveAttribute('aria-selected', 'true');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mobile-menu-button').click();
  await page.locator('.main-nav button').filter({ hasText: 'Virtual lab' }).click();
  await expect(page.locator('.professional-lab-page')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
