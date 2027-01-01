import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

/**
 * The physical bench supply in the running workshop: its panel (keyboard and touch controls), its 3D body (knobs, output
 * switch, cables), and the electrical consequences on the LED card. Software tests in headless Chromium with SwiftShader
 * WebGL 2. They are not GPU, hardware, calibration or manufacturer-conformance validation.
 *
 * Analytic expected values (LED card, R1 = 330 Ω, LED knee 2 V with 15 Ω, bench leads 0.05 Ω each):
 *   - Constant voltage at V_set: the source holds V_set, so OUT V reads V_set. The current is the LED branch plus the
 *     two 0.05 Ω leads: I = (V_set − 2) / (330 + 15 + 0.1) A. At 5.80 V: I = 3.80 / 345.1 = 11.011 mA.
 *   - Constant current at limit 10.00 mA with V_set = 10.00 V: the source drops to V_pad + 0.1 Ω · I, where
 *     V_pad = 2 + 345 · 0.010 = 5.45 V, so OUT V = 5.451 V and OUT I = 10.0 mA.
 *   - Output off: OUT V reads 0.00 V and no current flows.
 */

const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), ...WEBGL_ARGS],
  },
});

type Point = { x: number; y: number };

async function openPcb(page: Page) {
  await openLab(page);
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.locator('.pcb-workspace')).toBeVisible();
  await expect(page.getByTestId('bench-supply')).toBeVisible();
}

async function openBench(page: Page) {
  await openPcb(page);
  await page.getByRole('button', { name: '3D bench (preview)' }).click();
  await expect(page.getByTestId('pcb-bench3d')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as (HTMLCanvasElement & { eml3dHandles?: unknown }) | null;
    return canvas?.eml3dHandles ? 'ready' : 'waiting';
  })).toBe('ready');
}

/** A handle point on the canvas (supply or meter), in page coordinates. */
async function handle(page: Page, name: string): Promise<Point> {
  // A panel button press can scroll the page; bring the canvas back into view before reading its position.
  await page.locator('[data-testid="pcb-bench3d"] canvas').scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate((key) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as (HTMLCanvasElement & { eml3dHandles?: Record<string, unknown> }) | null;
    return canvas?.eml3dHandles?.[key] ? 'ready' : 'waiting';
  }, name)).toBe('ready');
  return page.evaluate((key) => {
    const canvas = document.querySelector('[data-testid="pcb-bench3d"] canvas') as HTMLCanvasElement & { eml3dHandles: Record<string, Point> };
    const rect = canvas.getBoundingClientRect();
    const point = canvas.eml3dHandles[key];
    return { x: rect.left + point.x, y: rect.top + point.y };
  }, name);
}

/** A pad's pick point on the canvas, in page coordinates. */
async function padPoint(page: Page, elementId: string): Promise<Point> {
  await page.locator('[data-testid="pcb-bench3d"] canvas').scrollIntoViewIfNeeded();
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

/** A press, a stepped move and a release, as a person would do with a mouse or a finger. */
async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 14 });
  await page.mouse.up();
}

async function benchAttr(page: Page, name: string): Promise<string> {
  return (await page.getByTestId('pcb-bench3d').getAttribute(name)) ?? '';
}

function rowValue(page: Page, label: string) {
  return page.getByTestId('bench-supply-display').locator('div').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd');
}

/** Parses a formatted reading such as "5.299 V" or "9.56 mA" into base units. */
function parseReading(text: string): number {
  const match = /^(-?[\d.]+)\s*(mV|V|mA|A)$/.exec(text.trim());
  if (!match) throw new Error(`Unexpected reading text: ${text}`);
  const value = Number(match[1]);
  return match[2] === 'mV' || match[2] === 'mA' ? value / 1000 : value;
}

test.describe('bench supply: panel, keyboard and reset (2D and 3D share the panel)', () => {
  test('starts at its safe settings, with the output off and no cables', async ({ page }) => {
    await openPcb(page);
    const supply = page.getByTestId('bench-supply');
    await expect(supply).toHaveAttribute('data-mode', 'OFF');
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.00 V');
    await expect(page.getByTestId('supply-set-limit')).toHaveText('LIMIT 0.100 A');
    await expect(rowValue(page, 'SET V')).toHaveText('5.00 V');
    // With the output off the readback shows 0.00 V, as the front panel does.
    await expect(rowValue(page, 'OUT V')).toHaveText('0.00 V');
    await expect(page.getByRole('button', { name: 'Turn supply output on' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('keyboard buttons set voltage, current limit and output; the same values are shown on the display', async ({ page }) => {
    const errors = watchErrors(page);
    await openPcb(page);
    const up = page.getByRole('button', { name: 'Voltage up 0.1 V' });
    await up.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    // 5.00 V + 3 × 0.10 V = 5.30 V exactly.
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.30 V');
    await expect(rowValue(page, 'SET V')).toHaveText('5.30 V');

    const limitDown = page.getByRole('button', { name: 'Current limit down 10 mA' });
    await limitDown.focus();
    await page.keyboard.press('Enter');
    // 0.100 A − 0.010 A = 0.090 A.
    await expect(page.getByTestId('supply-set-limit')).toHaveText('LIMIT 0.090 A');

    await page.getByRole('button', { name: 'Turn supply output on' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Turn supply output off' })).toHaveAttribute('aria-pressed', 'true');
    // Output on with nothing connected: the display says the output is open, not that it is delivering current.
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'OPEN');
    await expect(page.getByTestId('bench-supply-message')).toContainText('no cable is connected');
    await expectNoBrowserErrors(errors);
  });

  test('Reset supply returns output, settings and cables to the start values', async ({ page }) => {
    await openPcb(page);
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await page.getByRole('button', { name: 'Voltage up 0.1 V' }).click();
    await page.getByRole('button', { name: 'Reset supply' }).click();
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.00 V');
    await expect(page.getByTestId('supply-set-limit')).toHaveText('LIMIT 0.100 A');
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'OFF');
  });
});

test.describe('bench supply: 3D body, cables and electrical consequences', () => {
  test('dragging the voltage knob changes the set voltage the panel and the 3D host both show', async ({ page }) => {
    await openBench(page);
    // 30 V over 300 px: 0.1 V per pixel. 5.00 V + 20 px × 0.1 = 7.00 V.
    const knob = await handle(page, 'sup-volts');
    await drag(page, knob, { x: knob.x + 20, y: knob.y });
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 7.00 V');
    await expect.poll(() => benchAttr(page, 'data-supply-volts')).toBe('7.00');
  });

  test('a supply cable dragged to J1 pads plugs in, and the cable and the panel show the connection', async ({ page }) => {
    await openBench(page);
    const plus = await handle(page, 'sup-plus');
    await drag(page, plus, await padPoint(page, 'J1:1'));
    await expect.poll(() => benchAttr(page, 'data-supply-plus-plug')).toBe('J1:1');
    const minus = await handle(page, 'sup-minus');
    await drag(page, minus, await padPoint(page, 'J1:2'));
    await expect.poll(() => benchAttr(page, 'data-supply-minus-plug')).toBe('J1:2');
    await expect(page.locator('.pcb-notice')).toContainText('Black (−) cable connected to J1:2');
  });

  test('a cable on a refused pad stays unplugged and says why', async ({ page }) => {
    await openBench(page);
    const plus = await handle(page, 'sup-plus');
    await drag(page, plus, await padPoint(page, 'R1:1'));
    await expect.poll(() => benchAttr(page, 'data-supply-plus-plug')).toBe('free');
    await expect(page.getByRole('status').filter({ hasText: 'supply cable can only go to a supply header pad' })).toBeVisible();
  });

  test('constant voltage: output on with both cables on J1 sets the board and the measured current', async ({ page }) => {
    const errors = watchErrors(page);
    await openBench(page);
    // Set 5.80 V by the volt knob: 8 px × 0.1 V/px from 5.00 V (the drag dead zone is 4 px). Then connect and turn on.
    const knob = await handle(page, 'sup-volts');
    await drag(page, knob, { x: knob.x + 8, y: knob.y });
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.80 V');
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:2'));
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-locked', 'no');

    // OUT V is the set voltage in constant voltage: 5.80 V.
    expect(Math.abs(parseReading(await rowValue(page, 'OUT V').innerText()) - 5.8)).toBeLessThan(0.005);
    // OUT I: (5.80 − 2) / (330 + 15 + 0.1) = 11.011 mA through R1, the LED knee and the leads.
    const expectedA = 3.8 / 345.1;
    expect(Math.abs(parseReading(await rowValue(page, 'OUT I').innerText()) - expectedA)).toBeLessThan(0.0001);
    // The 3D host and the panel agree on the mode.
    await expect.poll(() => benchAttr(page, 'data-supply-mode')).toBe('CV');
    await expectNoBrowserErrors(errors);
  });

  test('constant current: a 10 mA limit at 10 V holds the output at the limit', async ({ page }) => {
    await openBench(page);
    // Voltage 10.00 V by dragging the knob: 5.00 V + 50 px × 0.1 V/px. Then connect and turn on.
    const knob = await handle(page, 'sup-volts');
    await drag(page, knob, { x: knob.x + 50, y: knob.y });
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 10.00 V');
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:2'));
    // Limit 0.100 A → 0.010 A with nine keyboard steps of 10 mA.
    const limitDown = page.getByRole('button', { name: 'Current limit down 10 mA' });
    for (let i = 0; i < 9; i += 1) await limitDown.click();
    await expect(page.getByTestId('supply-set-limit')).toHaveText('LIMIT 0.010 A');
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CC');
    // Held at the limit: 10.0 mA. The voltage falls to 2 + 345 × 0.010 + 0.1 × 0.010 = 5.451 V.
    expect(Math.abs(parseReading(await rowValue(page, 'OUT I').innerText()) - 0.01)).toBeLessThan(0.0005);
    expect(Math.abs(parseReading(await rowValue(page, 'OUT V').innerText()) - 5.451)).toBeLessThan(0.01);
  });

  test('reversed polarity is shown as REV, not as normal operation', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:2'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:1'));
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'REV');
    await expect(page.getByTestId('bench-supply-display')).toHaveAttribute('data-tone', 'danger');
  });

  test('a test point is a valid supply terminal: + on TP1 and − on J1 give the same constant-voltage circuit', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'TP1:1'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:2'));
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
    expect(Math.abs(parseReading(await rowValue(page, 'OUT V').innerText()) - 5)).toBeLessThan(0.005);
  });

  test('output off removes the source: the display says OFF and the readback is 0.00 V', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:2'));
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
    await page.getByRole('button', { name: 'Turn supply output off' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'OFF');
    await expect(rowValue(page, 'OUT V')).toHaveText('0.00 V');
  });

  test('unplugging a cable from the panel disconnects it and the board is no longer fed', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:2'));
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
    await page.getByRole('button', { name: 'Unplug red (+) cable' }).click();
    await expect.poll(() => benchAttr(page, 'data-supply-plus-plug')).toBe('free');
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'OPEN');
  });

  test('with bench cables on the board, the J1 header switch is disabled and explains why', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await expect.poll(() => benchAttr(page, 'data-supply-plus-plug')).toBe('J1:1');
    // The J1 switch is on by default; with a bench cable plugged the button shows the switch, is disabled, and says why.
    await expect(page.getByRole('button', { name: 'J1 switch on (bench owns the supply)' })).toBeDisabled();
    await expect(page.getByText('The bench supply has cables on the board')).toBeVisible();
  });

  test('a reload returns the bench supply to its start state (session state, not saved)', async ({ page }) => {
    await openBench(page);
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await page.reload();
    await openBench(page);
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'OFF');
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.00 V');
    await expect.poll(() => benchAttr(page, 'data-supply-plus-plug')).toBe('free');
  });
});

test.describe('bench supply on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: false });

  test('the panel fits the phone width and its controls stay on screen', async ({ page }) => {
    await openPcb(page);
    const supply = page.getByTestId('bench-supply');
    await supply.scrollIntoViewIfNeeded();
    const box = await supply.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390 + 1);
    const overflow = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="bench-supply"]') as HTMLElement;
      const offenders = Array.from(panel.querySelectorAll('button')).filter((button) => {
        const r = button.getBoundingClientRect();
        return r.right > window.innerWidth + 1 || r.left < -1;
      });
      return offenders.length;
    });
    expect(overflow).toBe(0);
    await expect(page.getByRole('button', { name: 'Voltage up 0.1 V' })).toBeVisible();
  });
});

/**
 * The complete workshop walk. The steps follow the user-facing sequence: move and rotate the supply, set the voltage and
 * the current limit, connect the cables, enable the output, measure the board with the multimeter, change the voltage
 * and the limit, then switch off and disconnect.
 *
 * Analytic values (LED card, LED branch = R1 330 Ω + LED knee 2 V with 15 Ω, leads 0.05 Ω each, output on):
 *   - Constant voltage at V: I = (V − 2) / 345.1 A. The LED node TP2:1 (measured against J1:2, the supply's −) is
 *     V_LED = 2 + 15 · I.
 *   - Constant current at a 10 mA limit: V_LED = 2 + 15 · 0.010 = 2.150 V, and the supply output holds at 10 mA.
 *   - Output off, or the cables unplugged: the board has no source, so TP2:1 reads 0 V.
 */
test.describe('bench supply: the complete workshop walk', () => {
  test('a turn that would put the supply over the bench edge is refused, and the rotation stays unchanged', async ({ page }) => {
    const errors = watchErrors(page);
    await openBench(page);
    // A 30 px drag leaves the supply where a 15-degree turn would cross the bench edge (the rule in supplyPoseValid).
    const body = await handle(page, 'sup-body');
    await drag(page, body, { x: body.x - 30, y: body.y });
    await expect.poll(async () => Number(await benchAttr(page, 'data-supply-x'))).toBeLessThan(-100);
    const xBefore = await benchAttr(page, 'data-supply-x');
    await page.getByRole('button', { name: 'Turn supply clockwise' }).click();
    await page.waitForTimeout(400);
    expect(await benchAttr(page, 'data-supply-rot')).toBe('0.0');
    expect(await benchAttr(page, 'data-supply-x')).toBe(xBefore);
    expectNoBrowserErrors(errors);
  });

  test('move, rotate, set, connect, measure, limit, switch off and disconnect — the meter follows the same circuit', async ({ page }) => {
    // A long walk with many clicks and renders; each click waits for a software-rendered frame. The default limit is too short.
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openBench(page);

    // 1. Move the supply: drag its body 12 px to the left (the supply's x decreases, to about -98 mm). A 30 px drag goes
    // further, to about -108 mm, where a 15-degree turn would put the footprint over the bench edge: the rule refuses the
    // turn, and that is correct. The walk keeps the supply where it can turn, and a separate check covers the refusal.
    const xBefore = Number(await benchAttr(page, 'data-supply-x'));
    const body = await handle(page, 'sup-body');
    await drag(page, body, { x: body.x - 12, y: body.y });
    await expect.poll(async () => Number(await benchAttr(page, 'data-supply-x'))).toBeLessThan(xBefore);

    // 2. Rotate the supply: one clockwise step of 15 degrees.
    await page.getByRole('button', { name: 'Turn supply clockwise' }).click();
    await expect.poll(() => benchAttr(page, 'data-supply-rot')).toBe('15.0');

    // 3. Voltage: drag the volt knob 8 px: 5.00 V + 8 × 0.1 V = 5.80 V.
    const volts = await handle(page, 'sup-volts');
    await drag(page, volts, { x: volts.x + 8, y: volts.y });
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.80 V');

    // 4. Connect the output cables to the LED card's supply pads.
    await drag(page, await handle(page, 'sup-plus'), await padPoint(page, 'J1:1'));
    await drag(page, await handle(page, 'sup-minus'), await padPoint(page, 'J1:2'));
    await expect.poll(() => benchAttr(page, 'data-supply-minus-plug')).toBe('J1:2');

    // 5. Enable the output: the board becomes energised and the supply shows constant voltage.
    await page.getByRole('button', { name: 'Turn supply output on' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
    await expect(page.getByTestId('pcb-power-status')).toHaveAttribute('data-status', 'energised');

    // 6. The multimeter: DC volts, probe A on TP2:1 (the LED node), probe B on J1:2 (the supply's −).
    await page.getByText('Pick targets without a pointer').click();
    await page.getByRole('button', { name: 'Probe A', exact: true }).click();
    await page.getByRole('button', { name: /^Set probe A to TP2:1,/ }).click();
    await page.getByRole('button', { name: 'Probe B', exact: true }).click();
    await page.getByRole('button', { name: /^Set probe B to J1:2,/ }).click();
    // 2 + 15 × 3.8 / 345.1 = 2.1652 V.
    await expect.poll(async () => Math.abs(parseReading(await page.getByTestId('meter-display').locator('strong').innerText()) - (2 + 15 * 3.8 / 345.1))).toBeLessThan(0.005);
    const atFiveEight = parseReading(await page.getByTestId('meter-display').locator('strong').innerText());

    // 7. Change the voltage: the knob +10 px → 6.80 V. The meter follows: 2 + 15 × 4.8 / 345.1 = 2.2086 V.
    const volts2 = await handle(page, 'sup-volts');
    await drag(page, volts2, { x: volts2.x + 10, y: volts2.y });
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 6.80 V');
    await expect.poll(async () => Math.abs(parseReading(await page.getByTestId('meter-display').locator('strong').innerText()) - (2 + 15 * 4.8 / 345.1))).toBeLessThan(0.005);
    expect(parseReading(await page.getByTestId('meter-display').locator('strong').innerText())).toBeGreaterThan(atFiveEight);

    // 8. Current limit: voltage 10.00 V and a 10 mA limit. The supply changes to constant current (CC).
    const volts3 = await handle(page, 'sup-volts');
    await drag(page, volts3, { x: volts3.x + 32, y: volts3.y });
    await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 10.00 V');
    for (let i = 0; i < 9; i += 1) await page.getByRole('button', { name: 'Current limit down 10 mA' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CC');
    // The supply holds 10.0 mA, and the LED node is 2 + 15 × 0.010 = 2.150 V on the meter.
    expect(Math.abs(parseReading(await rowValue(page, 'OUT I').innerText()) - 0.01)).toBeLessThan(0.0005);
    await expect.poll(async () => Math.abs(parseReading(await page.getByTestId('meter-display').locator('strong').innerText()) - 2.15)).toBeLessThan(0.005);

    // 9. Switch the output off: no source, so the board reads 0 V at the LED node.
    await page.getByRole('button', { name: 'Turn supply output off' }).click();
    await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'OFF');
    await expect.poll(async () => Math.abs(parseReading(await page.getByTestId('meter-display').locator('strong').innerText()))).toBeLessThan(0.001);

    // 10. Disconnect the cables. With no bench cable the J1 switch (on by default) powers the board again, so it is energised.
    await page.getByRole('button', { name: 'Unplug red (+) cable' }).click();
    await page.getByRole('button', { name: 'Unplug black (−) cable' }).click();
    await expect(page.getByTestId('pcb-power-status')).toHaveAttribute('data-status', 'energised');
    // Switching J1 off isolates the board again.
    await page.getByRole('button', { name: 'Disconnect supply (J1)' }).click();
    await expect(page.getByTestId('pcb-power-status')).toHaveAttribute('data-status', 'isolated');
    await expect(page.getByRole('button', { name: 'Connect supply (J1)' })).toBeEnabled();
    await expectNoBrowserErrors(errors);
  });
});
