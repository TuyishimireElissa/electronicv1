import { expect, test } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

test('the instrument bench measures the breadboard board or the studio schematic, and says which', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Breadboard workbench' }).click();
  await expect(page.locator('.breadboard-workspace')).toBeVisible();

  // The breadboard toolbar carries the same measurement switch as the dock.
  await expect(page.locator('.breadboard-workspace .bench-source-switch')).toBeVisible();

  // Clear the board on the workbench. The bench reading must follow it, not keep stale terminals.
  await page.locator('.breadboard-workspace').getByRole('button', { name: 'Clear board' }).click();

  await nav(page, 'Instruments');
  const dock = page.locator('.instrument-dock');
  await expect(dock.locator('.bench-source-switch [role="radio"][aria-checked="true"]')).toHaveText('Studio schematic');
  await expect(dock.locator('.bench-source-note')).toContainText('Measuring: Studio schematic.');
  const studioTerminals = await dock.getByLabel('Probe A').locator('option').count();
  expect(studioTerminals).toBeGreaterThan(1);

  await dock.getByRole('radio', { name: 'Breadboard board' }).click();
  await expect(dock.locator('.bench-source-note')).toContainText('Measuring: Breadboard board.');
  // On the breadboard bench the studio component pins are not offered; board probes are holes.
  await expect(dock.locator('.probe-row')).toHaveCount(0);

  // The choice survives a reload and the cleared board stays cleared.
  await page.reload();
  await expect(page.locator('.route-content main')).toBeVisible();
  await nav(page, 'Instruments');
  await expect(page.locator('.instrument-dock .bench-source-switch [role="radio"][aria-checked="true"]')).toHaveText('Breadboard board');
  await expect(page.locator('.instrument-dock .probe-row')).toHaveCount(0);

  // Going back to the studio restores the schematic terminals, and the breadboard board is untouched.
  await page.locator('.instrument-dock').getByRole('radio', { name: 'Studio schematic' }).click();
  await expect(page.locator('.instrument-dock').getByLabel('Probe A').locator('option')).toHaveCount(studioTerminals);
  await expectNoBrowserErrors(errors);
});

test('non-bench instruments say they measure the studio schematic', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  await page.locator('.instrument-tab-strip [role="tab"]').filter({ hasText: 'Bode plot' }).click();
  await expect(page.locator('.instrument-active > .bench-source-note')).toContainText('Measures the Studio schematic.');
  await expect(page.locator('.instrument-dock .bench-source-switch')).toHaveCount(0);
  await expectNoBrowserErrors(errors);
});

test('the dock multimeter reads the probe holes placed on the breadboard workbench', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Breadboard workbench' }).click();
  await expect(page.locator('.breadboard-workspace')).toBeVisible();

  // Place probe A on the 5 V rail and probe B on the 0 V rail, using the workbench probe tools.
  await page.locator('.breadboard-workspace .probe-buttons').getByRole('button', { name: 'Place probe A' }).click();
  await page.locator('.breadboard-workspace [data-hole-id="p-0-0"]').click({ force: true });
  await page.locator('.breadboard-workspace .probe-buttons').getByRole('button', { name: 'Place probe B' }).click();
  await page.locator('.breadboard-workspace [data-hole-id="p-2-0"]').click({ force: true });

  await nav(page, 'Instruments');
  const dock = page.locator('.instrument-dock');
  await dock.getByRole('radio', { name: 'Breadboard board' }).click();
  // The dock uses the board probes, not studio component pins.
  await expect(dock.locator('.board-probe-status')).toContainText('Board probes');
  await expect(dock.locator('.probe-row')).toHaveCount(0);
  await expect(dock.locator('.meter-reading strong')).toHaveText('5.000');

  // AC voltage is not modelled on the board: the dock says so instead of inventing a value.
  await dock.locator('.mode-grid button').filter({ hasText: 'AC V' }).click();
  await expect(dock.locator('.meter-reading strong')).toHaveText('—');
  await expect(dock.locator('.measurement-note')).toContainText('not modelled on the breadboard bench');

  // Back on the studio schematic the component-pin probes return.
  await dock.getByRole('radio', { name: 'Studio schematic' }).click();
  await expect(dock.locator('.probe-row')).toHaveCount(1);
  await expectNoBrowserErrors(errors);
});

test('the bench power supply reads the board source on the breadboard bench and cannot edit it from the dock', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Instruments');
  const dock = page.locator('.instrument-dock');
  await dock.getByRole('radio', { name: 'Breadboard board' }).click();
  await page.locator('.instrument-tab-strip [role="tab"]').filter({ hasText: 'Bench power' }).click();
  // The default LED board source is 5 V. The readout comes from the board solution.
  await expect(dock.locator('.bench-power .supply-display strong').first()).toContainText('5.000');
  // The dock cannot change the board: no voltage or current-limit inputs, and the note points to the inspector.
  await expect(dock.locator('.bench-power input')).toHaveCount(0);
  await expect(dock.locator('.bench-power')).toContainText('workbench inspector');
  await expectNoBrowserErrors(errors);
});
