import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';

const MOCK_NPC_PROMPT = {
  systemInstruction: 'You are a barista. Greet the customer in German.',
  languageReminder: 'Bitte auf Deutsch antworten.',
  voiceName: 'Bodi',
  npcRoleDe: 'der Barista',
  npcRoleEn: 'Barista',
};

const NPC_TURN_1 = 'Guten Tag! Was darf ich Ihnen bringen?';
const LEARNER_TURN = 'Einen Kaffee bitte.';
const NPC_TURN_2 = 'Gerne! Groß oder klein?';

// Injected before any JS runs. Replaces WebSocket and getUserMedia with mocks.
function injectMocks() {
  // Mock getUserMedia so MicRecorder.start() succeeds without real hardware
  const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    if (constraints?.audio) {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      osc.frequency.value = 440;
      const dest = ctx.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      return dest.stream;
    }
    return origGetUserMedia(constraints);
  };

  window.WebSocket = class MockWebSocket {
    binaryType = 'arraybuffer';
    readyState = 0;
    onopen: ((e: Event) => void) | null = null;
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    onclose: ((e: CloseEvent) => void) | null = null;

    constructor(url: string) {
      if (!url.includes('generativelanguage')) return;
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.(new Event('open'));
        setTimeout(() => {
          this.onmessage?.(new MessageEvent('message', {
            data: JSON.stringify({ setupComplete: {} }),
          }));
          setTimeout(() => {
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

    send(data: string) {
      try {
        const msg = JSON.parse(data) as Record<string, unknown>;
        const cc = msg.clientContent as Record<string, unknown> | undefined;
        const turns = cc?.turns as Array<Record<string, unknown>> | undefined;
        const hasPcm = turns?.[0]?.parts && JSON.stringify(turns[0].parts).includes('audio/pcm');
        if (hasPcm) {
          setTimeout(() => {
            this.onmessage?.(new MessageEvent('message', {
              data: JSON.stringify({
                serverContent: { inputTranscription: { text: 'Einen Kaffee bitte.' } },
              }),
            }));
            setTimeout(() => {
              this.onmessage?.(new MessageEvent('message', {
                data: JSON.stringify({
                  serverContent: {
                    modelTurn: { parts: [] },
                    outputTranscription: { text: 'Gerne! Groß oder klein?' },
                    turnComplete: true,
                  },
                }),
              }));
            }, 50);
          }, 50);
        }
      } catch {}
    }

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

  await page.addInitScript(injectMocks);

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

  await page.route('**/api/npc-prompt**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_NPC_PROMPT),
    }),
  );

  return { page, context };
}

test.describe('conversation — cafe-order-coffee', () => {
  test('normal flow: NPC bubble and app bar appear after connection', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: true });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });
    await page.getByText('Start conversation').click();

    await expect(page.getByText('Kaffee bestellen')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Barista').first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(NPC_TURN_1)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Speak')).toBeVisible();

    await context.close();
  });

  test('learner turn: Speak→Send produces learner bubble, then second NPC bubble', async ({ browser }) => {
    const { page, context } = await setup(browser, { grantMic: true });
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });
    await page.getByText('Start conversation').click();

    // Wait for first NPC turn
    await expect(page.getByText(NPC_TURN_1)).toBeVisible({ timeout: 8000 });

    // Tap Speak to start recording
    await page.getByText('Speak').click();
    await expect(page.getByText('■ Send')).toBeVisible({ timeout: 3000 });

    // Brief recording, then tap to send
    await page.waitForTimeout(200);
    await page.getByText('■ Send').click();

    // Learner bubble appears
    await expect(page.getByText(LEARNER_TURN)).toBeVisible({ timeout: 8000 });

    // Second NPC bubble appears after
    await expect(page.getByText(NPC_TURN_2)).toBeVisible({ timeout: 8000 });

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

    await page.unroute('**/api/live-token');
    await page.route('**/api/live-token', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name: 'mock-token-retry' }),
      }),
    );

    await page.getByText('Try again').click();
    await expect(page.getByText(NPC_TURN_1)).toBeVisible({ timeout: 8000 });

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
