import { chromium } from '/home/user/electronicv1/node_modules/playwright/index.mjs';
import path from 'node:path';
const browser = await chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const which of ['r3f', 'react3']) {
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file://' + path.resolve('offline-' + which, 'index.html'));
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return { canvas: false };
    const gl = c.getContext('webgl2');
    const px = new Uint8Array(4);
    gl && gl.readPixels(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { canvas: true, width: c.width, height: c.height, centrePixel: Array.from(px) };
  });
  console.log(which, JSON.stringify(info), 'pageerrors=' + errs.length);
  await page.close();
}
await browser.close();
