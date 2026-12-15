import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';

const DEBRIEF_PARAMS = {
  learningLanguageName: 'German',
  translationLanguageName: 'British English',
  locationEn: 'café',
  city: 'Berlin',
  npcRoleEn: 'Barista',
  addressForm: 'the informal "du"',
  missionTitle: 'Order coffee',
  transcript: 'N: Guten Tag!\nL: Einen Kaffee bitte.',
  vocab: 'der Kaffee = the coffee',
  challengeOrNone: 'none',
};

const MOCK_DEBRIEF_RESULT = {
  tips: [
    {
      youSaid: 'Einen Kaffee bitte.',
      suggestion: 'Ein Kaffee, bitte.',
      why: 'More natural phrasing.',
      recastByNpc: 'Ein Kaffee, bitte.',
    },
  ],
  compliment: {
    youSaid: 'Einen Kaffee bitte.',
    why: 'Clear and polite.',
  },
  challenge: null,
  wordsPractised: [{ learning: 'der Kaffee', translation: 'the coffee' }],
};

async function setupPage(browser: Browser): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { page, context };
}

test.describe('debrief screen — loading and errors', () => {
  test('shows loading state then debrief screen on success', async ({ browser }) => {
    const { page, context } = await setupPage(browser);

    // Inject debrief params into sessionStorage before the debrief page loads.
    await page.goto('/');
    await page.evaluate((params) => {
      sessionStorage.setItem('debrief-params', JSON.stringify(params));
    }, DEBRIEF_PARAMS);

    // Stub /api/gemini to return a successful debrief result.
    await page.route('**/api/gemini**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ok', result: MOCK_DEBRIEF_RESULT }),
      }),
    );

    await page.goto('/debrief/cafe-order-coffee');

    // Loading state should be visible immediately.
    await expect(page.getByText('Leaving…')).toBeVisible({ timeout: 5000 });

    // After the stub resolves, the debrief screen should appear.
    await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Leaving…')).not.toBeVisible();

    await context.close();
  });

  test('shows Try again button on debrief refusal (warning 14)', async ({ browser }) => {
    const { page, context } = await setupPage(browser);

    await page.goto('/');
    await page.evaluate((params) => {
      sessionStorage.setItem('debrief-params', JSON.stringify(params));
    }, DEBRIEF_PARAMS);

    // Stub /api/gemini to return a refused status (HTTP 503).
    await page.route('**/api/gemini**', route =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'refused' }),
      }),
    );

    await page.goto('/debrief/cafe-order-coffee');

    // Loading state appears first.
    await expect(page.getByText('Leaving…')).toBeVisible({ timeout: 5000 });

    // Then the error state with Try again button.
    await expect(page.getByTestId('debrief-retry')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Try again')).toBeVisible();

    await context.close();
  });

  test('Try again button retries and succeeds', async ({ browser }) => {
    const { page, context } = await setupPage(browser);

    await page.goto('/');
    await page.evaluate((params) => {
      sessionStorage.setItem('debrief-params', JSON.stringify(params));
    }, DEBRIEF_PARAMS);

    let callCount = 0;
    await page.route('**/api/gemini**', route => {
      callCount++;
      if (callCount === 1) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'refused' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ok', result: MOCK_DEBRIEF_RESULT }),
      });
    });

    await page.goto('/debrief/cafe-order-coffee');

    // Wait for error state.
    await expect(page.getByTestId('debrief-retry')).toBeVisible({ timeout: 8000 });

    // Click Try again.
    await page.getByTestId('debrief-retry').click();

    // Should succeed on retry.
    await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });

    await context.close();
  });
});
