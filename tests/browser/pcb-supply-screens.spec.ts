import { expect, test, type Page } from '@playwright/test';

/**
 * Screenshots of the bench supply in the running workshop, at 1440 px and 390 px, for visual review. The test also asserts
 * the state shown in each image. Images go to test-results/bench-supply/ (git-ignored). Software tests in headless
 * Chromium with SwiftShader WebGL 2; not GPU or hardware validation.
 */

const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), ...WEBGL_ARGS],
  },
});

type Point = { x: number; y: number };
const OUT = 'test-results/bench-supply';

async function openPcb(page: Page) {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  if (await page.locator('.mobile-menu-button').isVisible()) await page.locator('.mobile-menu-button').click();
  await page.locator('nav button, nav a').filter({ hasText: 'Virtual lab' }).first().click();
  await page.locator('.professional-tabs button').filter({ hasText: 'PCB board' }).click();
  await expect(page.getByTestId('bench-supply')).toBeVisible();
}

async function pt(page: Page, name: string, kind: 'h' | 'p'): Promise<Point> {
  await expect.poll(() => page.evaluate(([n, k]) => {
    const c = document.querySelector('[data-testid="pcb-bench3d"] canvas') as any;
    return c && (k === 'h' ? c.eml3dHandles?.[n] : c.eml3dPickPoints?.[n]) ? 'ready' : 'waiting';
  }, [name, kind] as const)).toBe('ready');
  return page.evaluate(([n, k]) => {
    const c = document.querySelector('[data-testid="pcb-bench3d"] canvas') as any;
    const r = c.getBoundingClientRect();
    const p = k === 'h' ? c.eml3dHandles[n] : c.eml3dPickPoints[n];
    return { x: r.left + p.x, y: r.top + p.y };
  }, [name, kind] as const);
}

async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 14 });
  await page.mouse.up();
}

/** The workshop state under test: 5.80 V constant voltage, both cables on J1, output on. */
async function setUpCvState(page: Page) {
  await page.getByRole('button', { name: '3D bench (preview)' }).click();
  await expect(page.getByTestId('pcb-bench3d')).toBeVisible();
  const knob = await pt(page, 'sup-volts', 'h');
  await drag(page, knob, { x: knob.x + 8, y: knob.y });
  await expect(page.getByTestId('supply-set-volts')).toHaveText('SET 5.80 V');
  await drag(page, await pt(page, 'sup-plus', 'h'), await pt(page, 'J1:1', 'p'));
  await drag(page, await pt(page, 'sup-minus', 'h'), await pt(page, 'J1:2', 'p'));
  await page.getByRole('button', { name: 'Turn supply output on' }).click();
  await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
}

test('desktop 1440: the bench supply in the 3D workshop and in the 2D view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openPcb(page);
  await setUpCvState(page);
  await expect.poll(() => page.evaluate(() => {
    const c = document.querySelector('[data-testid="pcb-bench3d"] canvas') as any;
    return c?.eml3dHandles ? 'ready' : 'waiting';
  })).toBe('ready');
  await page.getByTestId('pcb-bench3d').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/desktop-1440-3d-cv.png`, fullPage: false });
  await page.getByTestId('bench-supply').scrollIntoViewIfNeeded();
  await page.getByTestId('bench-supply').screenshot({ path: `${OUT}/desktop-1440-panel-cv.png` });
  await page.getByRole('button', { name: '2D board' }).click();
  await expect(page.getByTestId('bench-supply')).toHaveAttribute('data-mode', 'CV');
  await page.screenshot({ path: `${OUT}/desktop-1440-2d-cv.png`, fullPage: false });
});

test('phone 390: the bench supply in the 3D workshop fits the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPcb(page);
  await setUpCvState(page);
  await page.getByTestId('pcb-bench3d').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/phone-390-3d-cv.png`, fullPage: false });
  await page.getByTestId('bench-supply').scrollIntoViewIfNeeded();
  await page.getByTestId('bench-supply').screenshot({ path: `${OUT}/phone-390-panel-cv.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
