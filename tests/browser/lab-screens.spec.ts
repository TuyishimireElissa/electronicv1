import { expect, test, type Page } from '@playwright/test';

/**
 * The laboratory 3D workstation in the running app: camera framing at four sizes, preset focus, reset, resize, keyboard
 * navigation, and an instrument drag after a camera move. Screenshots go to test-results/lab/ (git-ignored) for review.
 * Software tests in headless Chromium with SwiftShader WebGL 2. They are not GPU or hardware validation.
 */

const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), ...WEBGL_ARGS],
  },
});

const OUT = 'test-results/lab';
const SIZES = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
];

type Screen = { minX: number; maxX: number; minY: number; maxY: number };
type CameraReport = { preset: string | null; tweening: boolean; width: number; height: number; distance: number; screen: Screen };

async function openBench(page: Page) {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await page.locator('nav button, nav a').filter({ hasText: 'Virtual lab' }).first().click();
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await page.getByRole('button', { name: '3D bench (preview)' }).click();
  await expect(page.getByTestId('pcb-bench3d')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((document.querySelector('[data-testid="pcb-bench3d"] canvas') as any)?.eml3dCamera))).toBe(true);
}

async function camera(page: Page): Promise<CameraReport> {
  return page.evaluate(() => (document.querySelector('[data-testid="pcb-bench3d"] canvas') as any).eml3dCamera);
}

async function handle(page: Page, name: string): Promise<{ x: number; y: number }> {
  return page.evaluate((n) => {
    const c = document.querySelector('[data-testid="pcb-bench3d"] canvas') as any;
    const r = c.getBoundingClientRect();
    const p = c.eml3dHandles[n];
    return { x: r.left + p.x, y: r.top + p.y };
  }, name);
}

/** Waits until the camera report stops changing (a transition has finished). Software renderers are slow, so no fixed sleep. */
async function settle(page: Page) {
  await expect.poll(async () => (await camera(page)).tweening, { timeout: 20000, intervals: [250] }).toBe(false);
  // A frame has been drawn since the transition ended: the report and the handles are from the final camera.
  await expect.poll(async () => page.evaluate(() => (document.querySelector('[data-testid="pcb-bench3d"] canvas') as any).eml3dCamera.tweening === false), { timeout: 20000 }).toBe(true);
}

/** A handle's on-canvas position (CSS px) must sit inside the canvas with a 2% border. */
async function expectHandleVisible(page: Page, name: string) {
  const box = await page.locator('[data-testid="pcb-bench3d"] canvas').boundingBox();
  const p = await handle(page, name);
  expect(p.x).toBeGreaterThan(box!.x + box!.width * 0.02);
  expect(p.x).toBeLessThan(box!.x + box!.width * 0.98);
  expect(p.y).toBeGreaterThan(box!.y + box!.height * 0.02);
  expect(p.y).toBeLessThan(box!.y + box!.height * 0.98);
}

/** Every essential point must sit inside the canvas with a 2% border (the framing margin is 0.85-0.9 of the half view). */
function expectInside(report: CameraReport) {
  const border = 0.02;
  expect(report.screen.minX).toBeGreaterThan(report.width * border);
  expect(report.screen.maxX).toBeLessThan(report.width * (1 - border));
  expect(report.screen.minY).toBeGreaterThan(report.height * border);
  expect(report.screen.maxY).toBeLessThan(report.height * (1 - border));
}

for (const size of SIZES) {
  test(`workbench is framed inside the canvas at ${size.name} px`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setViewportSize({ width: size.width, height: size.height });
    await openBench(page);
    await settle(page);

    const host = await page.locator('[data-testid="pcb-bench3d"] canvas').boundingBox();
    const report = await camera(page);
    expect(report.preset).toBe('workbench');
    expect(Math.round(report.width)).toBe(Math.round(host!.width));
    expect(Math.round(report.height)).toBe(Math.round(host!.height));
    expectInside(report);

    await page.locator('[data-testid="pcb-bench3d"]').screenshot({ path: `${OUT}/bench-${size.name}.png` });
    await page.getByRole('button', { name: 'Wide lab' }).click();
    await expect.poll(async () => (await camera(page)).preset).toBe('wide');
    await settle(page);
    await page.locator('[data-testid="pcb-bench3d"]').screenshot({ path: `${OUT}/wide-${size.name}.png` });
    expect(errors).toEqual([]);
  });
}

test('focus, reset and keyboard presets move the camera and return to the workbench', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBench(page);
  const start = await camera(page);

  await page.getByRole('button', { name: 'Focus meter' }).click();
  await expect.poll(async () => (await camera(page)).preset).toBe('meter');
  await settle(page);
  const meter = await camera(page);
  expect(meter.distance).toBeLessThan(start.distance);
  // The meter preset frames the meter, not the whole workbench: its body and its dial must be on the canvas.
  await expectHandleVisible(page, 'body');
  await expectHandleVisible(page, 'dial');
  await page.locator('[data-testid="pcb-bench3d"]').screenshot({ path: `${OUT}/focus-meter-1440.png` });

  await page.getByRole('button', { name: 'Focus supply' }).click();
  await expect.poll(async () => (await camera(page)).preset).toBe('supply');
  await settle(page);
  await expectHandleVisible(page, 'sup-volts');
  await expectHandleVisible(page, 'sup-out');
  await page.locator('[data-testid="pcb-bench3d"]').screenshot({ path: `${OUT}/focus-supply-1440.png` });

  await page.getByRole('button', { name: 'PCB close-up' }).click();
  await expect.poll(async () => (await camera(page)).preset).toBe('pcb');
  await settle(page);
  const pcb = await camera(page);
  expect(pcb.distance).toBeLessThan(start.distance);
  await page.locator('[data-testid="pcb-bench3d"]').screenshot({ path: `${OUT}/focus-pcb-1440.png` });

  await page.getByRole('button', { name: 'Workbench view' }).click();
  await expect.poll(async () => (await camera(page)).preset).toBe('workbench');
  await settle(page);
  const reset = await camera(page);
  expect(reset.distance).toBeCloseTo(start.distance, 0);
  expect(reset.screen.minX).toBeCloseTo(start.screen.minX, 0);
  expect(reset.screen.maxX).toBeCloseTo(start.screen.maxX, 0);

  // Keyboard: focus the canvas, then '0' returns to the workbench, 'm' focuses the meter.
  await page.locator('[data-testid="pcb-bench3d"] canvas').focus();
  await page.keyboard.press('m');
  await expect.poll(async () => (await camera(page)).preset).toBe('meter');
  await page.keyboard.press('0');
  await expect.poll(async () => (await camera(page)).preset).toBe('workbench');
});

test('a resize re-frames the workbench and keeps essential objects inside the canvas', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBench(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await camera(page)).width).toBeLessThan(400);
  await settle(page);
  const phone = await camera(page);
  expect(phone.preset).toBe('workbench');
  expectInside(phone);
});

test('an instrument can be dragged after the camera has moved to the meter', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBench(page);
  await page.getByRole('button', { name: 'Focus meter' }).click();
  await settle(page);
  const before = await handle(page, 'body');
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x + 30, before.y + 10, { steps: 12 });
  await page.mouse.up();
  await settle(page);
  const after = await handle(page, 'body');
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(5);
});

test('the camera toolbar and canvas keep accessible names', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBench(page);
  await expect(page.getByRole('group', { name: 'Camera views' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeVisible();
  await expect(page.locator('[data-testid="pcb-bench3d"] canvas')).toHaveAttribute('role', 'application');
});
