import { test, expect } from '@playwright/test';

test.describe('mission brief — cafe-order-coffee', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/mission/cafe-order-coffee');
    // wait for the client-side router to render the route
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });
  });

  test('shows mission title', async ({ page }) => {
    await expect(page.getByText('Order coffee')).toBeVisible();
  });

  test('shows all three tasks', async ({ page }) => {
    await expect(page.getByText('Order a coffee to have here')).toBeVisible();
    await expect(page.getByText('Ask what sizes there are for your drink')).toBeVisible();
    await expect(page.getByText('Ask which milks they have')).toBeVisible();
  });

  test('vocab sheet shows first word', async ({ page }) => {
    await page.getByRole('button', { name: 'Vocabulary' }).click();
    await expect(page.getByText('der Cappuccino')).toBeVisible({ timeout: 5000 });
  });
});
