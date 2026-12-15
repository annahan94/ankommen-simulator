import { test, expect } from '@playwright/test';

test.describe('map-01 — neighbourhood map', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('[data-testid="map-location-unlocked"]', { timeout: 15000 });
  });

  test('shows 19 locations', async ({ page }) => {
    const unlocked = await page.locator('[data-testid="map-location-unlocked"]').count();
    const locked = await page.locator('[data-testid="map-location-locked"]').count();
    expect(unlocked + locked).toBe(19);
  });

  test('3 locations are unlocked', async ({ page }) => {
    const unlocked = await page.locator('[data-testid="map-location-unlocked"]').count();
    expect(unlocked).toBe(3);
  });

  test('locked location opens Under construction', async ({ page }) => {
    await page.locator('[data-testid="map-location-locked"]').first().click();
    await expect(page.getByText('Under construction')).toBeVisible({ timeout: 5000 });
  });
});
