import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';

async function setup(
  browser: Browser,
  opts: { grantMic?: boolean; blockToken?: boolean },
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    permissions: opts.grantMic ? ['microphone'] : [],
  });
  const page = await context.newPage();

  if (opts.blockToken) {
    await page.route('**/api/live-token', route => route.abort());
  } else {
    await page.route('**/api/live-token', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name: 'mock-token-test' }),
      }),
    );
  }

  return { page, context };
}

test.describe('conversation connecting — cafe-order-coffee', () => {
  test('normal flow: transitions to conversation screen with NPC identifier', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: true });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });

    await page.getByText('Start conversation').click();

    // Active state: NPC identifier row appears — English role is always "Barista"
    await expect(page.getByText('Barista').first()).toBeVisible({ timeout: 8000 });

    await context.close();
  });

  test('token blocked → connection failed screen', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: true, blockToken: true });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });

    await page.getByText('Start conversation').click();

    await expect(page.getByText('Connection failed')).toBeVisible({ timeout: 15000 });

    await context.close();
  });

  test('try again reconnects after failure', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: true, blockToken: true });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });

    await page.getByText('Start conversation').click();
    await expect(page.getByText('Connection failed')).toBeVisible({ timeout: 15000 });

    // Unblock the token endpoint
    await page.unroute('**/api/live-token');
    await page.route('**/api/live-token', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name: 'mock-token-retry' }),
      }),
    );

    await page.getByText('Try again').click();
    await expect(page.getByText('Barista').first()).toBeVisible({ timeout: 8000 });

    await context.close();
  });

  test('mic denied → permission screen → Not now → back to brief', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: false });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });

    await page.getByText('Start conversation').click();

    await expect(page.getByText('Before we talk.')).toBeVisible({ timeout: 8000 });
    await page.getByText('Not now').click();

    await expect(page.getByText('Order coffee')).toBeVisible({ timeout: 8000 });

    await context.close();
  });
});
