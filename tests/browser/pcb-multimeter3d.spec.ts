import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

/**
 * Physical multimeter in the 3D bench: dial, body, rotate ring, probe tips, lead plugs, and the reading that comes from
 * the board. These are software tests in headless Chromium with SwiftShader WebGL 2. They are not GPU, hardware or
 * calibration validation. Expected values are analytic (see comments), not copied from solver output.
 *
 * LED card analytic values: TP1:1 (VCC) is 5 V above J1:2 (GND). The LED node TP2:1 is the knee model at
 * I = (5 − 2) / (330 + 15) A, so V = 2 + 15 · I ≈ 2.1304 V. R1 is 330 Ω. With the supply off, R1 is the only path between
 * its pads, so resistance across R1 is 330 Ω.
 */

const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), ...WEBGL_ARGS],
  },
});

type Point = { x: number; y: number };

async function openBench(page: Page) {
  await openLab(page);
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
  await page.getByRole('button', { name: '3D bench (preview)' }).click();
  await expect(page.getByTestId('pcb-bench3d')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as (HTMLCanvasElement & { eml3dHandles?: unknown }) | null;
    return canvas?.eml3dHandles ? 'ready' : 'waiting';
  })).toBe('ready');
}

async function handle(page: Page, name: 'tip-a' | 'tip-b' | 'plug-a' | 'plug-b' | 'body' | 'dial'): Promise<Point> {
  return page.evaluate((key) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as HTMLCanvasElement & { eml3dHandles: Record<string, Point> };
    const rect = canvas.getBoundingClientRect();
    const point = canvas.eml3dHandles[key];
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, name);
}

async function padPoint(page: Page, elementId: string): Promise<Point> {
  await expect.poll(() => page.evaluate((id) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as (HTMLCanvasElement & { eml3dPickPoints?: Record<string, unknown> }) | null;
    return canvas?.eml3dPickPoints?.[id] ? 'ready' : 'waiting';
  }, elementId)).toBe('ready');
  return page.evaluate((id) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as HTMLCanvasElement & { eml3dPickPoints: Record<string, Point> };
    const rect = canvas.getBoundingClientRect();
    const point = canvas.eml3dPickPoints[id];
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, elementId);
}

/**
 * Moves the camera to the meter's focus view, where the dial is large enough to turn with a pointer. The workbench overview
 * draws the 6 mm dial about 0.7 px per mm, so a 30-degree turn is only a couple of pixels there. Turning the dial is a
 * working-view task, so these tests focus the meter first, as a student would.
 */
async function focusMeter(page: Page) {
  await page.getByRole('button', { name: 'Focus meter' }).click();
  await expect.poll(async () => page.evaluate(() => {
    const c = document.querySelector('[data-testid="pcb-bench3d"] canvas') as any;
    return c.eml3dCamera.preset === 'meter' && c.eml3dCamera.tweening === false;
  }), { timeout: 20000 }).toBe(true);
}

async function dialPoint(page: Page, degrees: number): Promise<Point> {
  return page.evaluate((deg) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as HTMLCanvasElement & { eml3dDialScreen: (d: number) => Point };
    const rect = canvas.getBoundingClientRect();
    const point = canvas.eml3dDialScreen(deg);
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, degrees);
}

async function ringPoint(page: Page, degrees: number): Promise<Point> {
  return page.evaluate((deg) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as HTMLCanvasElement & { eml3dRingScreen: (d: number) => Point };
    const rect = canvas.getBoundingClientRect();
    const point = canvas.eml3dRingScreen(deg);
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, degrees);
}

/** A press, a stepped move and a release, as a person would do with a mouse or a finger. */
async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 14 });
  await page.mouse.up();
}

async function meterAttr(page: Page, name: string): Promise<string> {
  return (await page.getByTestId('pcb-bench3d').getAttribute(name)) ?? '';
}

async function displayValue(page: Page): Promise<string> {
  return (await page.getByTestId('meter-display').locator('strong').textContent()) ?? '';
}

test.describe('3D multimeter: dial', () => {
  test('dragging the dial turns it through the detents, and each detent is the mode the instrument will read', async ({ page }) => {
    const errors = watchErrors(page);
    await openBench(page);
    await focusMeter(page);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'dcv');

    // DC volts sits at the left stop (−135°). Turning to 0° is the centre detent: continuity.
    await drag(page, await dialPoint(page, -135), await dialPoint(page, 0));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'continuity');
    await expect(page.getByLabel('Function')).toHaveValue('continuity');

    // 30° is between the continuity (0°) and diode (67.5°) detents and is nearer to continuity: it snaps there.
    await drag(page, await dialPoint(page, 0), await dialPoint(page, 30));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'continuity');
    // 40° is nearer to 67.5° than to 0°: it snaps to diode.
    // The dial rests at its 0-degree detent after the last turn, so the grab is at 0 degrees (where the dial is).
    await drag(page, await dialPoint(page, 0), await dialPoint(page, 40));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'diode');
    await expect(page.getByRole('button', { name: 'Set multimeter to Diode' })).toHaveAttribute('aria-pressed', 'true');
    expectNoBrowserErrors(errors);
  });

  test('clicking the dial steps to the next function, and the 2D selector follows', async ({ page }) => {
    await openBench(page);
    await page.mouse.click((await dialPoint(page, -135)).x, (await dialPoint(page, -135)).y);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'resistance');
    await expect(page.getByLabel('Function')).toHaveValue('resistance');
  });
});

test.describe('3D multimeter: probes', () => {
  test('a probe tip dragged onto a test point connects to it, and the reading is the voltage at that point', async ({ page }) => {
    const errors = watchErrors(page);
    await openBench(page);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', '');
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP1:1');
    await expect(page.getByLabel('Function')).toHaveValue('dcv');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'contact');

    // Black probe to ground (J1:2): VCC to GND is 5 V.
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'J1:2'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-b', 'J1:2');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'reading');
    await expect.poll(() => displayValue(page)).toMatch(/^(4\.9\d|5\.0\d|5)(\.\d+)? V$/);
    expectNoBrowserErrors(errors);
  });

  test('moving the red probe to another node changes the reading to that node’s value', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'J1:2'));
    await expect.poll(() => displayValue(page)).toMatch(/ V$/);
    const fiveVolts = await displayValue(page);

    // Red to the LED node: the knee model gives 2 + 15·(3/345) ≈ 2.1304 V above GND (tolerance 0.01 V).
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP2:1'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP2:1');
    await expect.poll(() => displayValue(page)).not.toBe(fiveVolts);
    const value = parseFloat(await displayValue(page));
    expect(Math.abs(value - 2.1304)).toBeLessThan(0.01);
  });

  test('dropping a probe in the air breaks contact: the probe is not attached, and the meter says there is no contact', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP1:1');
    // A point on the bench, well away from the board and every pad.
    const canvasRect = await page.getByTestId('pcb-bench3d').locator('canvas').boundingBox();
    const air = { x: (canvasRect?.x ?? 0) + (canvasRect?.width ?? 0) * 0.92, y: (canvasRect?.y ?? 0) + (canvasRect?.height ?? 0) * 0.12 };
    await drag(page, await handle(page, 'tip-a'), air);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', '');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'contact');
    await expect(page.getByTestId('meter-display')).toContainText('not touching');
  });

  test('lift probe A puts the tip back at rest, off the pad it was on', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP1:1');
    await page.getByRole('button', { name: 'Lift probe A off the board' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', '');
    const tip = await handle(page, 'tip-a');
    const pad = await padPoint(page, 'TP1:1');
    expect(Math.hypot(tip.x - pad.x, tip.y - pad.y)).toBeGreaterThan(20);
  });

  test('a click on a pad still sets the active probe, so mouse picks keep working', async ({ page }) => {
    await openBench(page);
    await page.getByRole('button', { name: 'Probe B', exact: true }).click();
    const pad = await padPoint(page, 'J1:2');
    await page.mouse.click(pad.x, pad.y);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-b', 'J1:2');
  });
});

test.describe('3D multimeter: leads and plugs', () => {
  test('unplugging the red lead gives a lead message and no reading; plugging it back restores the reading', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'J1:2'));
    await expect.poll(() => displayValue(page)).toMatch(/ V$/);

    await page.getByRole('button', { name: 'Unplug red lead' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'free');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'lead');
    await expect(page.getByTestId('meter-display')).toContainText('unplugged');
    await expect(page.getByTestId('pcb-reading')).toContainText('unplugged');

    await page.getByRole('button', { name: 'Plug red lead into VΩ' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'vOhm');
    await expect.poll(() => displayValue(page)).toMatch(/^(4\.9\d|5\.0\d|5)(\.\d+)? V$/);
  });

  test('the red lead in COM is an invalid connection, and the message says which socket to use', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'J1:2'));
    await page.getByRole('button', { name: 'Plug red lead into COM' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'com');
    // Plugging the red lead into COM moves the black lead out of COM, so the board reads no valid pair.
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'lead');
    await expect(page.getByTestId('meter-display')).toContainText('Move it to VΩ');
  });

  test('a plug dragged off its socket is unplugged; dropped on a socket it plugs in, and a socket holds one plug', async ({ page }) => {
    await openBench(page);
    // Black lead off COM and dropped in free space: unplugged.
    const plugB = await handle(page, 'plug-b');
    await drag(page, plugB, { x: plugB.x + 15, y: plugB.y + 70 });
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-b', 'free');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'lead');

    // Dropped back onto the COM socket: plugged in again, and the reading is available again.
    await drag(page, await handle(page, 'plug-b'), await handle(page, 'socket-com'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-b', 'com');

    // Black lead dropped onto the VΩ socket, where the red lead is: the red lead is moved out, not left in both.
    await drag(page, await handle(page, 'plug-b'), await handle(page, 'socket-vOhm'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-b', 'vOhm');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'free');
  });

  test('the cable ends follow the plug and the tip: after a move, the cable starts at the plug and ends at the tip', async ({ page }) => {
    await openBench(page);
    const bench = page.getByTestId('pcb-bench3d');
    const check = async (lead: 'a' | 'b') => {
      const cableStart = await bench.getAttribute(`data-cable-${lead}-start`);
      const cableEnd = await bench.getAttribute(`data-cable-${lead}-end`);
      expect(cableStart).toBe(await bench.getAttribute(`data-plug-${lead}-pos`));
      expect(cableEnd).toBe(await bench.getAttribute(`data-tip-${lead}-pos`));
    };
    await check('a');
    await check('b');
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP2:1'));
    await expect(bench).toHaveAttribute('data-probe-a', 'TP2:1');
    await check('a');
    // The tip handle is on the pad too, within a few pixels: the same anchor drives the cable, the contact and the reading.
    const tip = await handle(page, 'tip-a');
    const pad = await padPoint(page, 'TP2:1');
    expect(Math.hypot(tip.x - pad.x, tip.y - pad.y)).toBeLessThan(3);
    // Moving the meter moves the plugs with the sockets, so the cable still starts at the plug.
    const body = await handle(page, 'body');
    await drag(page, body, { x: body.x + 60, y: body.y });
    await expect.poll(async () => Number(await bench.getAttribute('data-meter-x'))).toBeGreaterThan(76);
    await check('a');
    await check('b');
  });
});

test.describe('3D multimeter: body and ring', () => {
  test('dragging the body moves the meter on the bench, and its plugs stay in their sockets', async ({ page }) => {
    await openBench(page);
    const before = Number(await meterAttr(page, 'data-meter-x'));
    const body = await handle(page, 'body');
    await drag(page, body, { x: body.x + 70, y: body.y });
    await expect.poll(async () => Number(await meterAttr(page, 'data-meter-x'))).toBeGreaterThan(before + 2);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'vOhm');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-b', 'com');
  });

  test('the meter cannot be dragged onto the board: its footprint stays clear of the board outline', async ({ page }) => {
    await openBench(page);
    const body = await handle(page, 'body');
    const onBoard = await padPoint(page, 'R1:1');
    await drag(page, body, onBoard);
    await page.waitForTimeout(150);
    // LED card is 40 mm × 24 mm; the keep-out margin is 2 mm; the body is 60 × 30 mm, centred at (x, z) with rotation.
    const x = Number(await meterAttr(page, 'data-meter-x'));
    const z = Number(await meterAttr(page, 'data-meter-z'));
    const rot = Number(await meterAttr(page, 'data-meter-rot'));
    expect(Math.abs(rot % 90)).toBeLessThan(0.05);
    const clearRight = x - 30 >= 40 + 2 - 0.01;
    const clearBelow = z + 15 <= -2 + 0.01;
    const clearAbove = z - 15 >= 24 + 2 - 0.01;
    expect(clearRight || clearBelow || clearAbove).toBe(true);
  });

  test('the grey ring turns the meter about its centre', async ({ page }) => {
    await openBench(page);
    await drag(page, await ringPoint(page, 0), await ringPoint(page, 45));
    await expect.poll(async () => Number(await meterAttr(page, 'data-meter-rot'))).toBeGreaterThan(40);
    const rot = Number(await meterAttr(page, 'data-meter-rot'));
    expect(Math.abs(rot - 45)).toBeLessThan(3);
  });
});

test.describe('3D multimeter: keyboard and buttons', () => {
  test('the Move and Turn buttons move and turn the meter without a pointer', async ({ page }) => {
    await openBench(page);
    const x0 = Number(await meterAttr(page, 'data-meter-x'));
    await page.getByRole('button', { name: 'Move meter right' }).click();
    await expect.poll(async () => Number(await meterAttr(page, 'data-meter-x'))).toBeCloseTo(x0 + 5, 1);
    await page.getByRole('button', { name: 'Turn meter clockwise' }).click();
    await expect.poll(async () => Number(await meterAttr(page, 'data-meter-rot'))).toBeCloseTo(15, 1);
  });

  test('Reset instrument returns the meter, the leads and the probes to a known state, and the board is unchanged', async ({ page }) => {
    await openBench(page);
    const rest = await meterAttr(page, 'data-meter-x');
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await page.getByRole('button', { name: 'Unplug red lead' }).click();
    await page.getByRole('button', { name: 'Move meter right' }).click();
    await page.getByRole('button', { name: 'Set multimeter to Resistance' }).click();
    await page.getByRole('button', { name: 'Reset instrument' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'dcv');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'vOhm');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', '');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-x', rest);
    await expect(page.locator('.pcb-workspace h2')).toContainText('LED');
  });
});

test.describe('3D multimeter: isolation and the end-to-end workflow', () => {
  test('resistance is refused on the energised board and is performed once the supply is off', async ({ page }) => {
    const errors = watchErrors(page);
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'R1:1'));
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'R1:2'));
    await drag(page, await dialPoint(page, -135), await dialPoint(page, -67.5));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'resistance');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'refused');
    await expect(page.getByTestId('meter-display')).toContainText('Energised');

    await page.getByRole('button', { name: 'Disconnect supply (J1)' }).click();
    // The displayed board is now isolated, so the resistance reading is the 330 Ω resistor R1 (analytic, from the part value).
    await expect.poll(() => displayValue(page)).toMatch(/^330\.0 Ω$/);
    expectNoBrowserErrors(errors);
  });

  test('the end-to-end workflow: dial to voltage, leads, probes on two points, a changed reading, resistance refused, supported measurement, return to rest', async ({ page }) => {
    // A long workflow on a software renderer: its camera transitions need more time than the default test limit.
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openBench(page);
    const restX = await meterAttr(page, 'data-meter-x');

    // 1–3. The workshop is open, the meter is on the bench, and the dial is turned to DC volts (it starts there).
    await expect(page.getByTestId('meter-display')).toBeVisible();
    await focusMeter(page);
    await drag(page, await dialPoint(page, -135), await dialPoint(page, -67.5));
    await drag(page, await dialPoint(page, -67.5), await dialPoint(page, -135));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'dcv');

    // 4. Leads are in their sockets: red in VΩ, black in COM.
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'vOhm');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-b', 'com');

    // 5–7. Red on VCC (TP1:1), black on GND (J1:2): the simulated supply voltage.
    // The probes are placed from the workbench view: the meter focus view does not show the test points.
    await page.getByRole('button', { name: 'Workbench view' }).click();
    await expect.poll(async () => page.evaluate(() => {
      const c = document.querySelector('[data-testid="pcb-bench3d"] canvas') as any;
      return c.eml3dCamera.preset === 'workbench' && c.eml3dCamera.tweening === false;
    }), { timeout: 20000 }).toBe(true);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'J1:2'));
    await expect.poll(() => displayValue(page)).toMatch(/^(4\.9\d|5\.0\d|5)(\.\d+)? V$/);
    const first = await displayValue(page);

    // 8–9. Red moved to the LED node: a different, changed reading (analytic 2.1304 V within 0.01 V).
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP2:1'));
    await expect.poll(() => displayValue(page)).not.toBe(first);
    expect(Math.abs(parseFloat(await displayValue(page)) - 2.1304)).toBeLessThan(0.01);

    // 10–11. Resistance: the energised board refuses it, and the display says why.
    await focusMeter(page);
    await drag(page, await dialPoint(page, -135), await dialPoint(page, -67.5));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'resistance');
    await expect(page.getByTestId('meter-display')).toHaveAttribute('data-status', 'refused');
    await expect(page.getByTestId('meter-display')).toContainText('Energised');

    // 12. Supply off, probes on R1, a supported resistance measurement: 330 Ω from the part value.
    await page.getByRole('button', { name: 'Disconnect supply (J1)' }).click();
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'R1:1'));
    await drag(page, await handle(page, 'tip-b'), await padPoint(page, 'R1:2'));
    await expect.poll(() => displayValue(page)).toMatch(/^330\.0 Ω$/);

    // 13. Return the meter to rest: its position, leads and probes are back to the known state.
    await page.getByRole('button', { name: 'Reset instrument' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-x', restX);
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'dcv');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', '');
    expectNoBrowserErrors(errors);
  });
});

test.describe('3D multimeter: saving and reloading', () => {
  test('a reload keeps the board and clears the instrument arrangement, which is session state like the probes', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'tip-a'), await padPoint(page, 'TP1:1'));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', 'TP1:1');
    await page.reload();
    await nav(page, 'Virtual lab');
    await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
    await page.getByRole('button', { name: '3D bench (preview)' }).click();
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-probe-a', '');
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-plug-a', 'vOhm');
    await expect(page.locator('.pcb-workspace h2')).toContainText('LED');
  });
});

test.describe('3D multimeter on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the display, the dial and the lead controls fit the phone width, and a dial turn works with a pointer', async ({ page }) => {
    const errors = watchErrors(page);
    await openBench(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const display = await page.getByTestId('meter-display').boundingBox();
    expect(display?.width ?? 999).toBeLessThanOrEqual(390);
    await expect(page.getByRole('button', { name: 'Unplug red lead' })).toBeVisible();
    await focusMeter(page);
    await drag(page, await dialPoint(page, -135), await dialPoint(page, 0));
    await expect(page.getByTestId('pcb-bench3d')).toHaveAttribute('data-meter-mode', 'continuity');
    expectNoBrowserErrors(errors);
  });
});
