import { expect, type Page } from '@playwright/test';

export async function openLab(page: Page): Promise<void> {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.locator('.route-content main')).toBeVisible();
}

export async function nav(page: Page, label: string): Promise<void> {
  await page.locator('.main-nav button').filter({ hasText: label }).click();
  await expect(page.locator('.route-content main')).toBeVisible();
}

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

export async function expectNoBrowserErrors(errors: string[]): Promise<void> {
  expect(errors).toEqual([]);
}
