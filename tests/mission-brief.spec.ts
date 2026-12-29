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

  test('footer button stays visible and tappable while vocab sheet is open', async ({ page }) => {
    await page.getByRole('button', { name: 'Vocabulary' }).click();
    await expect(page.getByText('der Cappuccino')).toBeVisible({ timeout: 5000 });
    // The footer is outside the VocabSheet's container — it must not be obscured by the overlay
    const startBtn = page.getByText('Start conversation');
    await expect(startBtn).toBeVisible();
    await expect(startBtn).toBeEnabled();
  });

  test('tapping Vocabulary button again closes the sheet', async ({ page }) => {
    await page.getByRole('button', { name: 'Vocabulary' }).click();
    await expect(page.getByText('der Cappuccino')).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: 'Vocabulary' }).click();
    await expect(page.getByTestId('vocab-sheet-overlay')).not.toBeAttached({ timeout: 2000 });
  });

  test('tapping the dimmed area above the vocab sheet closes it', async ({ page }) => {
    await page.getByRole('button', { name: 'Vocabulary' }).click();
    await expect(page.getByText('der Cappuccino')).toBeVisible({ timeout: 5000 });
    // The overlay's centre is blocked by the sheet panel, so use force:true + a y position
    // that is clearly above the sheet (y=150 relative to the overlay top-left).
    // overlayTestId disappears when open becomes false, confirming the sheet closed.
    await page.getByTestId('vocab-sheet-overlay').click({ position: { x: 215, y: 150 }, force: true });
    await expect(page.getByTestId('vocab-sheet-overlay')).not.toBeAttached({ timeout: 2000 });
  });

  test('a vocab speaker says what the row shows: singular and plural', async ({ page }) => {
    const spoken: string[] = [];
    await page.route('**/api/gemini**', route => {
      spoken.push(route.request().postData() ?? '');
      return route.fulfill({ status: 500, json: {} });
    });
    await page.getByRole('button', { name: 'Vocabulary' }).click();
    await expect(page.getByText('der Cappuccino / die Cappuccinos')).toBeVisible({ timeout: 5000 });
    await page.getByLabel('Play pronunciation').first().click();
    await expect.poll(() => spoken.join()).toContain('der Cappuccino / die Cappuccinos');
  });
});
