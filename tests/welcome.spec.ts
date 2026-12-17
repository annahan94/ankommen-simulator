import { test, expect } from '@playwright/test';

test.describe('welcome flow', () => {
  test('welcome-01: shows app name and correct language/city options', async ({ page }) => {
    await page.goto('/welcome');
    await page.waitForSelector('text=Ankommen Simulator', { timeout: 15000 });

    await expect(page.getByText('Ankommen Simulator')).toBeVisible();
    await expect(page.getByText('Practise everyday conversations with AI locals in your neighbourhood.')).toBeVisible();

    // Learning language options (scoped to avoid partial-match collision with "Rest of Germany")
    const langSection = page.getByTestId('learning-language-options');
    await expect(langSection.getByText('German')).toBeVisible();
    await expect(langSection.getByText('Polish')).toBeVisible();
    await expect(langSection.getByText('Korean')).toBeVisible();
    await expect(langSection.getByText('Japanese')).toBeVisible();

    // City options
    const citySection = page.getByTestId('city-options');
    await expect(citySection.getByText('Berlin')).toBeVisible();
    await expect(citySection.getByText('Hamburg')).toBeVisible();
    await expect(citySection.getByText('Munich')).toBeVisible();
    await expect(citySection.getByText('Rest of Germany')).toBeVisible();

    // "coming soon" badges on unavailable options
    const comingSoonBadges = page.getByText('coming soon');
    await expect(comingSoonBadges).toHaveCount(6); // 3 languages + 3 cities
  });

  test('welcome-01: Continue navigates to welcome-02', async ({ page }) => {
    await page.goto('/welcome');
    await page.waitForSelector('text=Continue', { timeout: 15000 });

    await page.getByText('Continue').click();
    await page.waitForSelector('text=Translation language', { timeout: 10000 });
    await expect(page.getByText('Translation language')).toBeVisible();
  });

  test('welcome-02: shows app name and translation language options', async ({ page }) => {
    await page.goto('/welcome/name');
    await page.waitForSelector('text=Ankommen Simulator', { timeout: 15000 });

    await expect(page.getByText('Ankommen Simulator')).toBeVisible();
    await expect(page.getByText('English')).toBeVisible();
    await expect(page.getByText('Arabic')).toBeVisible();
    await expect(page.getByText('Russian')).toBeVisible();
    await expect(page.getByText('Turkish')).toBeVisible();

    // first name field present
    await expect(page.getByTestId('first-name-input')).toBeVisible();
  });

  test("welcome-02: Let's go navigates to welcome-03", async ({ page }) => {
    await page.goto('/welcome/name');
    await page.waitForSelector("text=Let's go", { timeout: 15000 });

    await page.getByText("Let's go").click();
    await page.waitForSelector('text=Before we talk.', { timeout: 10000 });
    await expect(page.getByText('Before we talk.')).toBeVisible();
  });

  test('welcome-03: shows mic permission screen', async ({ page }) => {
    await page.goto('/welcome/mic');
    await page.waitForSelector('text=Before we talk.', { timeout: 15000 });

    await expect(page.getByText('Before we talk.')).toBeVisible();
    await expect(page.getByText('Agree and start')).toBeVisible();
    await expect(page.getByText('Not now')).toBeVisible();
  });
});
