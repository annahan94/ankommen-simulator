import { test, expect } from '@playwright/test';

test.describe('privacy policy, fresh browser', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('opens by its address without the welcome redirect; back leads to welcome', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Who runs this app' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/privacy');

    await page.getByLabel('Back').click();
    await expect(page).toHaveURL(/\/welcome$/, { timeout: 10000 });
  });

  test('welcome-03: the link opens the policy and back returns to the microphone screen', async ({ page }) => {
    await page.goto('/welcome');
    await page.getByText('Continue').click({ timeout: 15000 });
    await page.getByText("Let's go").click();
    await page.getByText('Read the privacy policy').click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();

    await page.getByLabel('Back').click();
    await expect(page).toHaveURL(/\/welcome\/mic$/);
    await expect(page.getByText('Agree and start')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('termsAgreed'))).toBeNull();
  });
});

test.describe('privacy policy, before a conversation', () => {
  // Welcome finished with "Not now": the microphone screen shows again before connecting.
  test.use({
    storageState: {
      cookies: [],
      origins: [{ origin: 'http://localhost:8081', localStorage: [{ name: 'welcomeComplete', value: 'true' }] }],
    },
  });

  test('back returns to the microphone screen', async ({ page }) => {
    await page.goto('/conversation/cafe-order-coffee');
    await page.getByText('Read the privacy policy').click({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();

    await page.getByLabel('Back').click();
    await expect(page).toHaveURL(/\/conversation\//);
    await expect(page.getByText('Agree and start')).toBeVisible();
  });
});
