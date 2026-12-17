import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import type { DebriefStore } from '../src/state/debriefData';

const BASE_STORE: DebriefStore = {
  params: {
    learningLanguageName: 'German',
    translationLanguageName: 'British English',
    locationEn: 'Café',
    city: 'Berlin',
    npcRoleEn: 'Barista',
    addressForm: 'the informal "du"',
    missionTitle: 'Order coffee',
    transcript: 'N: Hallo!\nL: Einen Kaffee bitte.',
    vocab: 'der Kaffee = the coffee',
    challengeOrNone: 'none',
  },
  completedTaskCount: 3,
  totalTaskCount: 3,
  locationId: 'cafe',
  locationDe: 'Café',
  locationEn: 'Café',
  missionTitleDe: 'Kaffee bestellen',
  missionTitleEn: 'Order coffee',
};

const RESULT_WITH_WORDS = {
  tips: [],
  compliment: { youSaid: 'Guten Tag!', why: 'Natural greeting.' },
  challenge: null,
  wordsPractised: [
    { learning: 'der Kaffee', translation: 'the coffee' },
    { learning: 'bitte', translation: 'please' },
  ],
};

const RESULT_NO_WORDS = { ...RESULT_WITH_WORDS, wordsPractised: [] };

async function loadDebrief(
  browser: Browser,
  result: typeof RESULT_WITH_WORDS,
  storeOverride?: Partial<DebriefStore>,
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/location/cafe');
  await page.evaluate((data) => {
    sessionStorage.setItem('debrief-store', JSON.stringify(data.store));
  }, { store: { ...BASE_STORE, ...storeOverride } });
  await page.route('**/api/gemini**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'ok', result }),
    }),
  );
  // Navigate via the app router (not page.goto) so React Navigation's stack has
  // [location, debrief], which makes router.back() in the ✕ button land on location.
  await page.waitForFunction(() => !!(globalThis as any).__testRouter, { timeout: 5000 });
  await page.evaluate(() => { (globalThis as any).__testRouter.push('/debrief/cafe-order-coffee'); });
  await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });
  return { page, context };
}

// Missions in the cafe location (from missions.json) — used to verify Practise more picks a sibling
const CAFE_MISSION_IDS = ['cafe-order-coffee', 'cafe-own-cup', 'cafe-laptops', 'cafe-toilet', 'cafe-small-talk'];

test.describe('debrief exits', () => {
  test('✕ navigates to location overview', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, RESULT_WITH_WORDS);
    await page.getByTestId('debrief-close').click();
    await expect(page).toHaveURL(/\/location\/cafe/, { timeout: 5000 });
    await context.close();
  });

  test('Retry navigates to mission brief', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, RESULT_WITH_WORDS);
    await page.getByTestId('debrief-retry-nav').click();
    await expect(page).toHaveURL(/\/mission\/cafe-order-coffee/, { timeout: 5000 });
    await context.close();
  });

  test('Practise more navigates to a sibling mission (not the current one)', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, RESULT_WITH_WORDS);
    await page.getByTestId('debrief-practise-more').click();
    // Should land on a cafe mission (any sibling — not necessarily a different one when only one exists, but always a cafe mission)
    const url = page.url();
    await page.waitForURL(/\/mission\/cafe-/, { timeout: 5000 });
    const landed = new URL(page.url()).pathname.split('/').pop()!;
    expect(CAFE_MISSION_IDS).toContain(landed);
    // With 5 missions in the cafe, the sibling should not be the current mission
    expect(landed).not.toBe('cafe-order-coffee');
    await context.close();
  });
});

test.describe('debrief words sheet', () => {
  test('Words cell with count > 0 opens the sheet', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, RESULT_WITH_WORDS);
    await expect(page.getByTestId('debrief-words')).toHaveText('2');
    // Tap the cell — sheet should appear
    await page.getByTestId('debrief-words-cell').click();
    await expect(page.getByText('Words and phrases practised')).toBeVisible({ timeout: 3000 });
    // Both words are listed
    await expect(page.getByText('der Kaffee')).toBeVisible();
    await expect(page.getByText('the coffee')).toBeVisible();
    await expect(page.getByText('bitte')).toBeVisible();
    await expect(page.getByText('please')).toBeVisible();
    await context.close();
  });

  test('Sheet closes when overlay is tapped', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, RESULT_WITH_WORDS);
    await page.getByTestId('debrief-words-cell').click();
    await expect(page.getByText('Words and phrases practised')).toBeVisible({ timeout: 3000 });
    // Click in the overlay above the sheet (the sheet covers ~half the screen from the bottom,
    // so y=150 relative to the overlay's top-left is reliably in the unblocked area).
    // force:true is needed because Playwright's actionability check uses the element centre which
    // the sheet panel covers. The overlay testID only exists while open=true, so its disappearance
    // means the sheet closed.
    await page.getByTestId('words-sheet-overlay').click({ position: { x: 215, y: 150 }, force: true });
    await expect(page.getByTestId('words-sheet-overlay')).not.toBeAttached({ timeout: 2000 });
    await context.close();
  });

  test('Words cell with 0 words shows no chevron and sheet never mounts', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, RESULT_NO_WORDS);
    await expect(page.getByTestId('debrief-words')).toHaveText('0');
    // No chevron in the label text
    await expect(page.getByTestId('debrief-words-cell')).not.toContainText('›');
    // Sheet is never mounted when count is 0 — title should not be in DOM
    await expect(page.getByText('Words and phrases practised')).not.toBeAttached();
    await context.close();
  });
});
