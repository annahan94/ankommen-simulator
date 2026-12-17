import { test, expect } from '@playwright/test';

test.describe('welcome flow', () => {
  test('welcome-01: shows app name and language/city dropdowns', async ({ page }) => {
    await page.goto('/welcome');
    await page.waitForSelector('text=Ankommen Simulator', { timeout: 15000 });

    await expect(page.getByText('Ankommen Simulator')).toBeVisible();
    await expect(page.getByText('Practise everyday conversations with AI locals in your neighbourhood.')).toBeVisible();

    // Language and city dropdowns present with correct defaults shown
    const langSelect = page.getByTestId('learning-language-select');
    await expect(langSelect).toBeVisible();
    await expect(langSelect).toContainText('German');

    const citySelect = page.getByTestId('city-select');
    await expect(citySelect).toBeVisible();
    await expect(citySelect).toContainText('Berlin');
  });

  test('welcome-01: Continue navigates to welcome-02', async ({ page }) => {
    await page.goto('/welcome');
    await page.waitForSelector('text=Continue', { timeout: 15000 });

    await page.getByText('Continue').click();
    await page.waitForSelector('text=Translation language', { timeout: 10000 });
    await expect(page.getByText('Translation language')).toBeVisible();
  });

  test('welcome-02: shows translation dropdown and name field', async ({ page }) => {
    await page.goto('/welcome/profile');
    await page.waitForSelector('text=Ankommen Simulator', { timeout: 15000 });

    await expect(page.getByText('Ankommen Simulator')).toBeVisible();

    const langSelect = page.getByTestId('translation-language-select');
    await expect(langSelect).toBeVisible();
    await expect(langSelect).toContainText('English');

    await expect(page.getByTestId('first-name-input')).toBeVisible();
  });

  test("welcome-02: Let's go navigates to welcome-03", async ({ page }) => {
    await page.goto('/welcome/profile');
    await page.waitForSelector("text=Let's go", { timeout: 15000 });

    await page.getByText("Let's go").click();
    await page.waitForSelector('text=Before we talk', { timeout: 10000 });
    await expect(page.getByText('Before we talk')).toBeVisible();
  });

  test('welcome-03: shows mic permission screen', async ({ page }) => {
    await page.goto('/welcome/mic');
    await page.waitForSelector('text=Before we talk', { timeout: 15000 });

    await expect(page.getByText('Before we talk')).toBeVisible();
    await expect(page.getByText('Agree and start')).toBeVisible();
    await expect(page.getByText('Not now')).toBeVisible();
  });
});

test.describe('welcome saving', () => {
  test.use({ storageState: { cookies: [], origins: [] }, permissions: ['microphone'] });

  test('first name never appears in the address; Not now finishes welcome without agreeing', async ({ page }) => {
    const urls: string[] = [];
    page.on('framenavigated', f => { if (f === page.mainFrame()) urls.push(f.url()); });

    await page.goto('/welcome');
    await page.waitForSelector('text=Continue', { timeout: 15000 });
    await page.getByText('Continue').click();
    await page.getByTestId('first-name-input').fill('Testname');
    await page.getByText("Let's go").click();
    await page.waitForSelector('text=Before we talk', { timeout: 10000 });
    expect(page.url()).not.toContain('Testname');
    expect(urls.join(' ')).not.toContain('Testname');

    await page.getByText('Not now').click();
    await expect(page).not.toHaveURL(/welcome/, { timeout: 10000 });
    await expect.poll(() => page.evaluate(() => localStorage.getItem('welcomeComplete'))).toBe('true');
    expect(await page.evaluate(() => localStorage.getItem('termsAgreed'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('learnerProfile'))).toContain('Testname');
    expect(await page.evaluate(() => localStorage.getItem('appSettings'))).toContain('berlin');

    // Reload: welcome does not come back.
    await page.reload();
    await page.waitForTimeout(2000);
    expect(page.url()).not.toContain('/welcome');
  });

  test('city list comes from the Cities data: later cities say coming soon', async ({ page }) => {
    await page.goto('/welcome');
    await page.waitForSelector('text=Continue', { timeout: 15000 });
    await page.getByTestId('city-select').click();
    await expect(page.getByText(/🍻  Munich.*coming soon/)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/⚓️  Hamburg.*coming soon/)).toBeVisible();
  });
  test('translation list offers Polish as coming soon, not Spanish', async ({ page }) => {
    await page.goto('/welcome');
    await page.getByText('Continue').click({ timeout: 15000 });
    await page.getByTestId('translation-language-select').click({ timeout: 15000 });
    await expect(page.getByRole('option', { name: /🇵🇱 Polish.*coming soon/ })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/Spanish/)).toHaveCount(0);
  });
  test('coming-soon options do not highlight on hover; selectable ones do', async ({ page }) => {
    await page.goto('/welcome');
    await page.getByTestId('city-select').click({ timeout: 15000 });
    const hoverBg = async (name: RegExp) => {
      const option = page.getByRole('option', { name });
      await option.hover({ force: true });
      await page.waitForTimeout(200);
      return option.evaluate(e => ({ bg: getComputedStyle(e).backgroundColor, cursor: getComputedStyle(e).cursor }));
    };
    const munich = await hoverBg(/Munich/);
    expect(munich.bg).toBe('rgba(0, 0, 0, 0)');
    expect(munich.cursor).toBe('not-allowed');
    const berlin = await hoverBg(/Berlin/);
    expect(berlin.bg).not.toBe('rgba(0, 0, 0, 0)');
  });
});
