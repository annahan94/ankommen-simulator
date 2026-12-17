import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import type { DebriefStore } from '../src/state/debriefData';

const BASE_PARAMS: DebriefStore['params'] = {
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

const BASE_STORE: DebriefStore = {
  params: BASE_PARAMS,
  completedTaskCount: 3,
  totalTaskCount: 3,
  locationId: 'cafe',
  locationDe: 'Café',
  locationEn: 'Café',
  missionTitleDe: 'Kaffee bestellen',
  missionTitleEn: 'Order coffee',
};

function makeStore(overrides: Partial<DebriefStore> = {}): DebriefStore {
  return { ...BASE_STORE, ...overrides };
}

const COMPLIMENT = { youSaid: 'Guten Tag!', why: 'Natural greeting, appropriate tone.' };

const TWO_TIPS = [
  { youSaid: 'Einen Kaffee.', suggestion: 'Einen Kaffee, bitte.', why: 'Politer with bitte.', recastByNpc: false },
  { youSaid: 'Danke.', suggestion: 'Vielen Dank!', why: 'More enthusiastic.', recastByNpc: false },
];

const ONE_TIP = [
  { youSaid: 'Einen Kaffee.', suggestion: 'Einen Kaffee, bitte.', why: 'Politer with bitte.', recastByNpc: false },
];

function makeResult(tips: typeof TWO_TIPS, wordCount = 2) {
  return {
    tips,
    compliment: COMPLIMENT,
    challenge: null,
    wordsPractised: Array.from({ length: wordCount }, (_, i) => ({
      learning: `Wort ${i + 1}`,
      translation: `word ${i + 1}`,
    })),
  };
}

async function setupPage(browser: Browser): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { page, context };
}

async function injectStore(page: Page, store: DebriefStore) {
  await page.goto('/');
  await page.evaluate((s) => {
    sessionStorage.setItem('debrief-store', JSON.stringify(s));
  }, store);
}

// --- Loading and error tests ---

test.describe('debrief screen — loading and errors', () => {
  test('shows loading state then debrief screen on success', async ({ browser }) => {
    const { page, context } = await setupPage(browser);
    await injectStore(page, makeStore());

    // Short delay so the loading state is on screen long enough to check (an instant reply raced it).
    await page.route('**/api/gemini**', async route => {
      await new Promise(r => setTimeout(r, 300));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ok', result: makeResult(TWO_TIPS) }),
      });
    });

    await page.goto('/debrief/cafe-order-coffee');
    await expect(page.getByText('Leaving the Café…')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Leaving the Café…')).not.toBeVisible();
    await context.close();
  });

  test('shows Try again button on debrief refusal (warning 14)', async ({ browser }) => {
    const { page, context } = await setupPage(browser);
    await injectStore(page, makeStore());

    await page.route('**/api/gemini**', async route => {
      await new Promise(r => setTimeout(r, 300));
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'refused' }),
      });
    });

    await page.goto('/debrief/cafe-order-coffee');
    await expect(page.getByText('Leaving the Café…')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('debrief-retry')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Try again')).toBeVisible();
    await context.close();
  });

  test('Try again button retries and succeeds', async ({ browser }) => {
    const { page, context } = await setupPage(browser);
    await injectStore(page, makeStore());

    let callCount = 0;
    await page.route('**/api/gemini**', route => {
      callCount++;
      if (callCount === 1) {
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ status: 'refused' }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'ok', result: makeResult(TWO_TIPS) }) });
    });

    await page.goto('/debrief/cafe-order-coffee');
    await expect(page.getByTestId('debrief-retry')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('debrief-retry').click();
    await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });
    await context.close();
  });
});

// --- Accordion tests ---

test.describe('debrief screen — accordions', () => {
  async function loadDebrief(browser: Browser, result: ReturnType<typeof makeResult>, storeOverrides?: Partial<DebriefStore>) {
    const { page, context } = await setupPage(browser);
    await injectStore(page, makeStore(storeOverrides));
    await page.route('**/api/gemini**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ok', result }),
      }),
    );
    await page.goto('/debrief/cafe-order-coffee');
    await expect(page.getByTestId('debrief-screen')).toBeVisible({ timeout: 8000 });
    return { page, context };
  }

  test('two tips: two Tip accordions, no Compliment, first open', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, makeResult(TWO_TIPS));

    // Two tip accordions visible
    await expect(page.getByTestId('accordion-tip-0')).toBeVisible();
    await expect(page.getByTestId('accordion-tip-1')).toBeVisible();

    // No compliment accordion
    await expect(page.getByTestId('accordion-compliment')).not.toBeVisible();

    // First accordion is open (shows "You said" content)
    const tip0 = page.getByTestId('accordion-tip-0');
    await expect(tip0.getByText('You said')).toBeVisible();
    await expect(tip0.getByText('Suggestion')).toBeVisible();

    // Second accordion is collapsed (body not visible)
    const tip1 = page.getByTestId('accordion-tip-1');
    await expect(tip1.getByText('You said')).not.toBeVisible();

    await context.close();
  });

  test('one tip: Compliment first (open), Tip second (collapsed)', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, makeResult(ONE_TIP));

    // Both accordions visible
    await expect(page.getByTestId('accordion-compliment')).toBeVisible();
    await expect(page.getByTestId('accordion-tip-0')).toBeVisible();

    // Compliment (first) is open
    const comp = page.getByTestId('accordion-compliment');
    await expect(comp.getByText('You said')).toBeVisible();

    // Tip (second) is collapsed
    const tip = page.getByTestId('accordion-tip-0');
    await expect(tip.getByText('You said')).not.toBeVisible();

    await context.close();
  });

  test('no tips: Compliment only (open)', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, makeResult([]));

    // Only compliment accordion
    await expect(page.getByTestId('accordion-compliment')).toBeVisible();
    await expect(page.getByTestId('accordion-tip-0')).not.toBeVisible();

    // Open (shows content)
    const comp = page.getByTestId('accordion-compliment');
    await expect(comp.getByText('You said')).toBeVisible();

    await context.close();
  });

  test('heading shows "Mission accomplished!" for all tasks done', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, makeResult(TWO_TIPS), { completedTaskCount: 3, totalTaskCount: 3 });
    await expect(page.getByTestId('debrief-heading')).toHaveText('Mission accomplished!');
    await context.close();
  });

  test('heading shows "Good start!" for 1 task done', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, makeResult(TWO_TIPS), { completedTaskCount: 1, totalTaskCount: 3 });
    await expect(page.getByTestId('debrief-heading')).toHaveText('Good start!');
    await context.close();
  });

  test('heading shows "Nice work!" for 2 of 3 tasks done', async ({ browser }) => {
    const { page, context } = await loadDebrief(browser, makeResult(TWO_TIPS), { completedTaskCount: 2, totalTaskCount: 3 });
    await expect(page.getByTestId('debrief-heading')).toHaveText('Nice work!');
    await context.close();
  });
});
