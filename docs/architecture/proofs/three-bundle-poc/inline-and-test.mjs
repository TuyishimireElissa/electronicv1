// Mirrors scripts/package-windows.mjs: inline the built module script so the page works from file://.
// Then opens the page with Chromium over file:// and reports the __poc result object.
import { readFileSync, writeFileSync, readdirSync, copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '/home/user/electronicv1/node_modules/playwright/index.mjs';

const which = process.argv[2] ?? 'three';
const dist = path.resolve(`dist-${which}`);
let html = readFileSync(path.join(dist, `index-${which}.html`), 'utf8');
for (const match of [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/gi)]) {
  const js = readFileSync(path.join(dist, match[1]), 'utf8').replace(/<\/script/gi, '<\\/script');
  html = html.replace(match[0], () => `<script type="module">${js}</script>`);
}
for (const match of [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi)]) {
  html = html.replace(match[0], '');
}
// Also copy the GLB next to the page, for the relative-URL test.
const outDir = path.resolve(`offline-${which}`);
mkdirSync(outDir, { recursive: true });
const assetsDir = path.join(dist, 'assets');
for (const f of readdirSync(dist)) if (f.endsWith('.glb')) copyFileSync(path.join(dist, f), path.join(outDir, f));
copyFileSync(path.resolve('public/triangle.glb'), path.join(outDir, 'triangle.glb'));
const glbB64 = readFileSync(path.resolve('public/triangle.glb')).toString('base64');
html = html.replace('<head>', `<head><script>window.__GLB_BASE64__ = "${glbB64}";</script>`);
writeFileSync(path.join(outDir, 'index.html'), html);

const browser = await chromium.launch({
  executablePath: '/tmp/chromium',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto(`file://${path.join(outDir, 'index.html')}`);
await page.waitForFunction(() => window.__poc && window.__poc.fileUrlGlb && window.__poc.embeddedGlb, null, { timeout: 15000 }).catch(() => {});
const result = await page.evaluate(() => window.__poc ?? null);
console.log(JSON.stringify({ which, result, errors: errors.slice(0, 5) }, null, 2));
await browser.close();
