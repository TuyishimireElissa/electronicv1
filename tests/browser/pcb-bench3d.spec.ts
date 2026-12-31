import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

/**
 * 3D bench preview. Headless Chromium needs SwiftShader for WebGL 2; a real Windows browser normally
 * provides WebGL 2 directly. These tests check that the 3D view sets the same probes as the 2D board,
 * that pointer picks and keyboard picks agree, and that the reading comes from the same store.
 * They are software tests of the browser, not GPU or hardware validation.
 */

const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), ...WEBGL_ARGS],
  },
});

async function openPcb3d(page: Page) {
  await openLab(page);
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
  await page.getByRole('button', { name: '3D bench (preview)' }).click();
  await expect(page.getByTestId('pcb-bench3d')).toBeVisible();
}

/** Canvas pixel coordinates (CSS px) of a pad, as projected by the 3D view. */
async function padScreenPoint(page: Page, elementId: string): Promise<{ x: number; y: number }> {
  await expect.poll(() => page.evaluate((id) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as (HTMLCanvasElement & { eml3dPickPoints?: Record<string, { x: number; y: number }> }) | null;
    return canvas?.eml3dPickPoints?.[id] ? 'ready' : 'waiting';
  }, elementId)).toBe('ready');
  return page.evaluate(async (id) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as HTMLCanvasElement & { eml3dPickPoints: Record<string, { x: number; y: number }> };
    const rect = canvas.getBoundingClientRect();
    const point = canvas.eml3dPickPoints[id];
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, elementId);
}

test.describe('3D PCB bench preview', () => {
  test('the 3D view renders a WebGL 2 canvas and keyboard picks set the same probes as the 2D board', async ({ page }) => {
    const errors = watchErrors(page);
    await openPcb3d(page);
    await expect(page.getByTestId('pcb-bench3d').locator('canvas')).toBeVisible();
    await expect(page.getByTestId('pcb-bench3d-unsupported')).toHaveCount(0);

    await page.locator('details').filter({ hasText: 'Pick targets without a pointer' }).locator('summary').click();
    await page.getByRole('button', { name: 'Set probe A to TP1:1, TP1 test point 1' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP1:1');
    // The 2D board's element panel reads the same store.
    await expect(page.getByText(/Probe A: /)).toContainText('TP1');

    await page.getByRole('button', { name: 'Probe B', exact: true }).click();
    await page.getByRole('button', { name: 'Set probe B to J1:2, J1 pad 2' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-b', 'J1:2');
    await expect(page.getByText(/Probe B: /)).toContainText('J1');
    expectNoBrowserErrors(errors);
  });

  test('a pointer click on a pad sets the active probe, and the reading uses it', async ({ page }) => {
    const errors = watchErrors(page);
    await openPcb3d(page);
    await page.getByRole('button', { name: 'Probe A', exact: true }).click();
    const pad = await padScreenPoint(page, 'TP1:1');
    await page.mouse.click(pad.x, pad.y);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP1:1');

    await page.getByRole('button', { name: 'Probe B', exact: true }).click();
    const ground = await padScreenPoint(page, 'J1:2');
    await page.mouse.click(ground.x, ground.y);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-b', 'J1:2');

    // DC volts from the supply pin to ground. The supply is 5 V; copper drop along the track is a few millivolts,
    // so a reading between 4.9 V and 5.1 V is the expected band (not a solver snapshot).
    await expect(page.getByTestId('pcb-reading')).toContainText('VCC to GND');
    const value = await page.getByTestId('pcb-reading').locator('strong').textContent();
    expect(value ?? '').toMatch(/^(4\.9\d|5\.0\d|5)(\.\d+)? V$/);
    expectNoBrowserErrors(errors);
  });

  test('the 2D board still works and shows the same probes after switching back', async ({ page }) => {
    await openPcb3d(page);
    await page.getByRole('button', { name: 'Probe A', exact: true }).click();
    await page.locator('details').filter({ hasText: 'Pick targets without a pointer' }).locator('summary').click();
    await page.getByRole('button', { name: 'Set probe A to R1:1, R1 pad 1' }).click();
    await page.getByRole('button', { name: '2D board', exact: true }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveCount(0);
    await expect(page.getByText(/Probe A: /)).toContainText('R1');
  });
});

test.describe('3D PCB bench on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the 3D view fits the phone width without page overflow', async ({ page }) => {
    await openPcb3d(page);
    const box = await page.getByTestId('pcb-bench3d').boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(390);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('3D multimeter', () => {
  test('the dial, the 3D buttons and the 2D Function selector share one mode, and the reading performs that mode', async ({ page }) => {
    const errors = watchErrors(page);
    await openPcb3d(page);
    const host = page.getByTestId('pcb-bench3d');
    await expect(host).toHaveAttribute('data-meter-mode', 'dcv');

    await page.locator('details').filter({ hasText: 'Pick targets without a pointer' }).locator('summary').click();
    await page.getByRole('button', { name: 'Set probe A to TP1:1, TP1 test point 1' }).click();
    await page.getByRole('button', { name: 'Probe B', exact: true }).click();
    await page.getByRole('button', { name: 'Set probe B to J1:2, J1 pad 2' }).click();

    // DC volts from the 5 V supply pin to ground (analytic: the supply is 5 V; track drop is millivolts).
    await expect(page.getByTestId('pcb-reading').locator('strong')).toHaveText(/^(4\.9\d|5\.0\d|5)(\.\d+)? V$/);

    // A 3D button changes the 2D selector and the dial together.
    await page.getByRole('button', { name: 'Set multimeter to Resistance' }).click();
    await expect(host).toHaveAttribute('data-meter-mode', 'resistance');
    await expect(page.getByLabel('Function')).toHaveValue('resistance');
    // The board is energised, so the resistance operation is refused from the board state, not performed on a copy.
    await expect(page.getByTestId('pcb-reading')).toContainText('Energised');

    // The 2D selector changes the dial.
    await page.getByLabel('Function').selectOption('continuity');
    await expect(host).toHaveAttribute('data-meter-mode', 'continuity');
    await expect(page.getByRole('button', { name: 'Set multimeter to Continuity' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Set multimeter to DC volts' }).click();
    await expect(page.getByLabel('Function')).toHaveValue('dcv');
    await expect(page.getByTestId('pcb-reading').locator('strong')).toHaveText(/ V$/);
    expectNoBrowserErrors(errors);
  });
});
