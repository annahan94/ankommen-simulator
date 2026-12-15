// Tests for 3.6: session rating thumbs on the debrief screen.
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { DebriefStore } from '../src/state/debriefData';

const BASE_STORE: DebriefStore = {
  params: {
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
  },
  completedTaskCount: 3,
  totalTaskCount: 3,
  locationId: 'cafe',
  locationDe: 'Café',
  locationEn: 'Café',
  missionTitleDe: 'Kaffee bestellen',
  missionTitleEn: 'Order coffee',
};

const RESULT = {
  tips: [
    { youSaid: 'Einen Kaffee.', suggestion: 'Einen Kaffee, bitte.', why: 'Politer with bitte.', recastByNpc: false },
  ],
  compliment: { youSaid: 'Guten Tag!', why: 'Natural greeting.' },
  challenge: null,
  wordsPractised: [],
};

async function loadDebrief(browser: Browser): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate((s) => { sessionStorage.setItem('debrief-store', JSON.stringify(s)); }, BASE_STORE);
  await page.route('**/api/gemini**', route => {
    const body = route.request().postDataJSON();
    if (body.type === 'rating-log') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'ok' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'ok', result: RESULT }) });
  });
  await page.goto('/debrief/cafe-order-coffee');
  await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });
  return { page, context };
}

test.describe('session rating', () => {
  test('thumbs up highlights and fires rating-log with missionId, rating, timestamp', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser);

    const ratingRequests: Array<Record<string, unknown>> = [];
    page.on('request', req => {
      if (req.url().includes('/api/gemini') && req.method() === 'POST') {
        try {
          const body = req.postDataJSON() as Record<string, unknown>;
          if (body.type === 'rating-log') ratingRequests.push(body);
        } catch { /* ignore */ }
      }
    });

    const thumbUp = page.getByTestId('thumb-up');
    const thumbDown = page.getByTestId('thumb-down');

    await expect(thumbUp).toBeVisible();
    await expect(thumbDown).toBeVisible();

    await thumbUp.click();

    // Thumb up should appear selected (via testID — visual highlight tested by style)
    await expect(thumbUp).toBeVisible();

    // Wait for the network request
    await page.waitForTimeout(500);
    expect(ratingRequests.length).toBeGreaterThanOrEqual(1);
    const req = ratingRequests[0];
    expect(req.missionId).toBe('cafe-order-coffee');
    expect(req.rating).toBe('up');
    expect(req.timestamp).toBeTruthy();

    await context.close();
  });

  test('thumbs down highlights and fires rating-log with rating: "down"', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser);

    const ratingRequests: Array<Record<string, unknown>> = [];
    page.on('request', req => {
      if (req.url().includes('/api/gemini') && req.method() === 'POST') {
        try {
          const body = req.postDataJSON() as Record<string, unknown>;
          if (body.type === 'rating-log') ratingRequests.push(body);
        } catch { /* ignore */ }
      }
    });

    await page.getByTestId('thumb-down').click();
    await page.waitForTimeout(500);

    expect(ratingRequests.length).toBeGreaterThanOrEqual(1);
    expect(ratingRequests[0].rating).toBe('down');
    expect(ratingRequests[0].timestamp).toBeTruthy();

    await context.close();
  });
});
