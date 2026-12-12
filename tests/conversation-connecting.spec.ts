import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';

const MOCK_NPC_PROMPT = {
  systemInstruction: 'You are a barista. Greet the customer in German.',
  languageReminder: 'Bitte auf Deutsch antworten.',
  voiceName: 'Bodi',
  npcRoleDe: 'der Barista',
  npcRoleEn: 'Barista',
};

const MOCK_TRANSCRIPT = 'Guten Tag! Was darf ich Ihnen bringen?';

// Injected into the page before any JS runs: replaces WebSocket with a mock that
// delivers setupComplete + a transcript message for the Gemini Live URL.
function injectWebSocketMock() {
  window.WebSocket = class MockWebSocket {
    binaryType = 'arraybuffer';
    readyState = 0;
    onopen: ((e: Event) => void) | null = null;
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    onclose: ((e: CloseEvent) => void) | null = null;

    constructor(url: string) {
      if (!url.includes('generativelanguage')) return;
      // Simulate WebSocket handshake and Gemini Live event sequence
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.(new Event('open'));
        setTimeout(() => {
          // setupComplete
          this.onmessage?.(new MessageEvent('message', {
            data: JSON.stringify({ setupComplete: {} }),
          }));
          setTimeout(() => {
            // NPC transcript + turnComplete
            this.onmessage?.(new MessageEvent('message', {
              data: JSON.stringify({
                serverContent: {
                  modelTurn: { parts: [] },
                  outputTranscription: { text: 'Guten Tag! Was darf ich Ihnen bringen?' },
                  turnComplete: true,
                },
              }),
            }));
          }, 50);
        }, 50);
      }, 30);
    }

    send(_data: unknown) {}
    close() {
      this.readyState = 3;
      this.onclose?.(new CloseEvent('close'));
    }
  } as unknown as typeof WebSocket;
}

async function setup(
  browser: Browser,
  opts: { grantMic?: boolean; blockToken?: boolean },
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    permissions: opts.grantMic ? ['microphone'] : [],
  });
  const page = await context.newPage();

  // WebSocket mock — in place before any page JS runs
  await page.addInitScript(injectWebSocketMock);

  // Token endpoint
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

  // NPC prompt endpoint
  await page.route('**/api/npc-prompt**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_NPC_PROMPT),
    }),
  );

  return { page, context };
}

test.describe('conversation connecting — cafe-order-coffee', () => {
  // --- 2.5a: state machine ---

  test('normal flow: NPC bubble and app bar appear after connection', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: true });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });
    await page.getByText('Start conversation').click();

    // App bar: bilingual mission title
    await expect(page.getByText('Kaffee bestellen')).toBeVisible({ timeout: 8000 });

    // NPC banner: English role is always "Barista" regardless of gendered article
    await expect(page.getByText('Barista').first()).toBeVisible({ timeout: 5000 });

    // NPC bubble: transcript text
    await expect(page.getByText(MOCK_TRANSCRIPT)).toBeVisible({ timeout: 5000 });

    // Speak button is present (disabled)
    await expect(page.getByText('Speak')).toBeVisible();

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

    // Unblock token and retry
    await page.unroute('**/api/live-token');
    await page.route('**/api/live-token', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name: 'mock-token-retry' }),
      }),
    );

    await page.getByText('Try again').click();
    await expect(page.getByText(MOCK_TRANSCRIPT)).toBeVisible({ timeout: 8000 });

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
