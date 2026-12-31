import { chromium } from '/home/user/electronicv1/node_modules/playwright/index.mjs';
import path from 'node:path';
const browser = await chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const which of ['three', 'react3']) {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await page.goto('file://' + path.resolve('offline-' + which, 'index.html'));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `/tmp/poc/shot-${which}.png` });
  await page.close();
}
await browser.close();
console.log('shots ok');
