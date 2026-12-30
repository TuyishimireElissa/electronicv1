import { expect, test, type Page } from '@playwright/test';
import { expectNoBrowserErrors, nav, openLab, watchErrors } from './helpers';

async function openMicroscope(page: Page) {
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Inspection microscope' }).click();
  await expect(page.locator('.microscope-workspace')).toBeVisible();
}

async function setRange(page: Page, label: string, value: number) {
  const input = page.getByLabel(label, { exact: true });
  await input.evaluate((element, nextValue) => {
    const inputElement = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(inputElement, String(nextValue));
    inputElement.dispatchEvent(new Event('input', { bubbles: true }));
    inputElement.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function lightMode(page: Page, name: string) {
  await page.getByRole('group', { name: 'Light mode' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

test('standalone microscope survey labels every site, captures defect evidence, and survives reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openMicroscope(page);
  await setRange(page, 'Microscope zoom', 3);
  await lightMode(page, 'Raking');
  // Focus targets are the declared sharp windows of the joint-survey board.
  const sites: [string, number, 'defect' | 'clear'][] = [
    ['H1 pin 1', 41, 'clear'], ['H1 pin 2', 58, 'clear'], ['H1 pin 3', 33, 'clear'], ['H1 pin 4', 64, 'clear'],
    ['H1 pin 5', 47, 'clear'], ['H1 pin 6', 69, 'defect'], ['H1 pin 7', 38, 'clear'], ['H1 pin 8', 55, 'clear'],
  ];
  for (const [label, focus, kind] of sites) {
    await page.getByRole('button', { name: `Centre on ${label}` }).click();
    await setRange(page, 'Microscope focus', focus);
    if (kind === 'defect') {
      await page.getByRole('button', { name: `Capture evidence for ${label}` }).click();
      await expect(page.locator('.microscope-message')).toContainText('Evidence frame 1 captured');
      await page.getByLabel(`Finding for ${label}`, { exact: true }).selectOption({ label: 'Cold / dull joint' });
    } else {
      await page.getByRole('button', { name: `Examine ${label}` }).click();
      await expect(page.locator('.microscope-message')).toContainText('No optical defect');
      await page.getByLabel(`Finding for ${label}`, { exact: true }).selectOption({ label: 'No optical defect' });
    }
    await page.getByRole('button', { name: `Apply finding for ${label}` }).click();
  }
  await expect(page.locator('.microscope-message')).toContainText('Survey complete');
  await expect(page.locator('.microscope-summary')).toContainText('8/8');
  await expect(page.locator('.microscope-summary')).toContainText('score 100/100');
  await expect(page.locator('[data-evidence-site]')).toHaveCount(1);

  await page.reload();
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Inspection microscope' }).click();
  await expect(page.locator('.microscope-summary')).toContainText('score 100/100');
  await expect(page.locator('.microscope-frame')).toContainText('Frame 1');
  await expectNoBrowserErrors(errors);
});

test('wrong light keeps the cold joint hidden until raking light reveals it', async ({ page }) => {
  const errors = watchErrors(page);
  await openMicroscope(page);
  await setRange(page, 'Microscope zoom', 3);
  await setRange(page, 'Microscope focus', 69);
  await page.getByRole('button', { name: 'Centre on H1 pin 6' }).click();
  await page.getByRole('button', { name: 'Examine H1 pin 6' }).click();
  await expect(page.locator('.microscope-message')).toContainText('not resolved with ring light');
  await expect(page.locator('[data-site-id="joint-survey-6"]')).toHaveAttribute('data-revealed', 'false');
  await expect(page.locator('[data-defect="cold-joint"]')).toHaveCount(0);

  await lightMode(page, 'Raking');
  await expect(page.locator('[data-site-id="joint-survey-6"]')).toHaveAttribute('data-revealed', 'true');
  await expect(page.locator('[data-defect="cold-joint"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Examine H1 pin 6' }).click();
  await expect(page.locator('.microscope-message')).toContainText('grainy');
  await expectNoBrowserErrors(errors);
});

test('repair-mission board links from the hot-air bench and saves a survey shown back in the thermal step', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page);
  await nav(page, 'Virtual lab');
  await page.locator('.professional-tabs button').filter({ hasText: 'Hot-air & microscope' }).click();
  await page.getByLabel('Thermal repair mission').selectOption('mouse-indicator');
  await page.getByRole('button', { name: 'Start thermal repair mission' }).click();
  await expect(page.locator('.thermal-scene')).toBeVisible();
  await page.getByRole('button', { name: 'Survey board under microscope' }).click();

  await expect(page.locator('.microscope-workspace')).toBeVisible();
  await expect(page.getByLabel('Microscope exercise')).toHaveValue('mission:mouse-indicator');
  const row = page.locator('[data-site-row]').filter({ hasText: 'W2 joint' });
  const siteId = await row.getAttribute('data-site-row');
  expect(siteId).toBeTruthy();
  await setRange(page, 'Microscope zoom', 3);
  await lightMode(page, 'Raking');
  await row.getByRole('button', { name: /Centre on W2/ }).click();
  // Step focus to the sharp window; the scene reports blur level 0 once the joint is in focus.
  for (let focus = 0; focus <= 100; focus += 1) {
    await setRange(page, 'Microscope focus', focus);
    if ((await page.locator(`[data-site-id="${siteId}"]`).getAttribute('data-blur')) === '0') break;
  }
  await row.getByRole('button', { name: /Examine W2/ }).click();
  await expect(page.locator('.microscope-message')).toContainText('Visible detail');
  await row.getByLabel(/Finding for W2/).selectOption({ label: 'Cold / dull joint' });
  await row.getByRole('button', { name: /Apply finding for W2/ }).click();
  await expect(row).toContainText('Labelled: Cold / dull joint');
  await expect(page.locator('.microscope-summary')).toContainText('1/7');

  await page.locator('.professional-tabs button').filter({ hasText: 'Hot-air & microscope' }).click();
  await expect(page.locator('.thermal-evidence-panel')).toContainText('Bench survey 1/7 saved');
  await expectNoBrowserErrors(errors);
});

test('microscope bench keeps its controls inside a narrow screen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openLab(page);
  await page.locator('.mobile-menu-button').click();
  await page.locator('.main-nav button').filter({ hasText: 'Virtual lab' }).click();
  await page.locator('.professional-tabs button').filter({ hasText: 'Inspection microscope' }).click();
  await expect(page.locator('.microscope-scene')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
  await expectNoBrowserErrors(errors);
});
