import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openTester(page: Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Component drills' }).click();
  await page.locator('.drill-nav button').filter({ hasText: 'Network cable tester' }).click();
  await expect(page.locator('.cable-tester')).toBeVisible();
}

async function classify(page: Page, verdicts: Record<number, string>) {
  for (let wire = 1; wire <= 8; wire += 1) {
    await page.getByLabel(`Verdict for wire ${wire}`).selectOption(verdicts[wire] ?? 'pass');
  }
}

test('cable A open wire is found from continuity and the report is verified across reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openTester(page);
  await page.getByRole('button', { name: 'Run continuity & map test' }).click();
  await expect(page.locator('[data-wire-row="3"]')).toContainText('OL');
  await classify(page, { 3: 'open' });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.locator('.cable-message')).toContainText('Report verified');
  await expect(page.locator('.cable-score-line')).toContainText('Report verified');

  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Component drills' }).click();
  await page.locator('.drill-nav button').filter({ hasText: 'Network cable tester' }).click();
  await expect(page.locator('.cable-score-line')).toContainText('Report verified');
  await expectNoBrowserErrors(errors);
});

test('cable B crossed pair is classified from the far-end map and cable C needs a crimp inspection', async ({ page }) => {
  const errors = watchErrors(page);
  await openTester(page);
  await page.getByLabel('Cable under test').selectOption('cable-b');
  await page.getByRole('button', { name: 'Run continuity & map test' }).click();
  await expect(page.locator('[data-wire-row="3"]')).toContainText('≠ 3');
  await classify(page, { 3: 'miswired', 4: 'miswired' });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.locator('.cable-message')).toContainText('Report verified');

  await page.getByLabel('Cable under test').selectOption('cable-c');
  await page.getByRole('button', { name: 'Run continuity & map test' }).click();
  await classify(page, { 6: 'open', 8: 'open' });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.locator('.cable-message')).toContainText('Recheck wire 6');
  await page.getByRole('button', { name: 'Inspect crimp of wire 6' }).click();
  await expect(page.locator('[data-wire-row="6"]')).toContainText('Not gripped');
  await classify(page, { 6: 'uncrimped', 8: 'open' });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.locator('.cable-message')).toContainText('Report verified');
  await expectNoBrowserErrors(errors);
});
