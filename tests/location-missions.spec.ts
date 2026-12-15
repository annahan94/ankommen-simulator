import { test, expect } from '@playwright/test';

test.describe('map-03 — location missions list', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/location/cafe');
    await page.waitForSelector('[data-testid="mission-list-item"]', { timeout: 15000 });
  });

  test('shows Choose a mission label', async ({ page }) => {
    await expect(page.getByText('Choose a mission')).toBeVisible();
  });

  test('Café shows 5 missions', async ({ page }) => {
    const items = await page.locator('[data-testid="mission-list-item"]').count();
    expect(items).toBe(5);
  });

  test('tapping a mission opens the mission brief', async ({ page }) => {
    await page.locator('[data-testid="mission-list-item"]').first().click();
    await expect(page.getByText('Your mission tasks')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('map-03 — location missions list (Bäckerei)', () => {
  test('Bäckerei shows 4 missions', async ({ page }) => {
    await page.goto('/location/bakery');
    await page.waitForSelector('[data-testid="mission-list-item"]', { timeout: 15000 });
    const items = await page.locator('[data-testid="mission-list-item"]').count();
    expect(items).toBe(4);
  });
});

test.describe('map-03 — location missions list (Späti)', () => {
  test('Späti shows 3 missions', async ({ page }) => {
    await page.goto('/location/spati');
    await page.waitForSelector('[data-testid="mission-list-item"]', { timeout: 15000 });
    const items = await page.locator('[data-testid="mission-list-item"]').count();
    expect(items).toBe(3);
  });
});
