import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';

const MOCK_NPC_PROMPT = {
  systemInstruction: 'You are a barista. Greet the customer in German.',
  languageReminder: 'Bitte auf Deutsch antworten.',
  voiceName: 'Bodi',
  npcRoleDe: 'der Barista',
  npcRoleEn: 'Barista',
};

const MOCK_NPC_PROMPT_WITH_TOPICS = {
  ...MOCK_NPC_PROMPT,
  topics: ['size', 'milk', 'temp', 'here'],
  register: 'du',
  challenge: null,
};

// Wraps MockWebSocket.prototype.send to capture outbound messages in window.__wsMessages
function injectMessageCapture() {
  (window as unknown as Record<string, unknown>).__wsMessages = [] as string[];
  const proto = (window as unknown as Record<string, { prototype: { send: (d: string) => void } }>).WebSocket.prototype;
  const orig = proto.send;
  proto.send = function (data: string) {
    ((window as unknown as Record<string, string[]>).__wsMessages).push(data);
    orig.call(this, data);
  };
}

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

    _learnerReplySent = false;

    send(data: string) {
      try {
        const msg = JSON.parse(data) as Record<string, unknown>;
        // Trigger learner reply on first realtimeInput.audio chunk of each turn.
        const rt = msg.realtimeInput as Record<string, unknown> | undefined;
        if (rt?.audio && !this._learnerReplySent) {
          this._learnerReplySent = true;
          setTimeout(() => {
            this.onmessage?.(new MessageEvent('message', {
              data: JSON.stringify({
                serverContent: { inputTranscription: { text: 'Einen Kaffee bitte.' } },
              }),
            }));
            setTimeout(() => {
              this._learnerReplySent = false; // reset for next turn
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
    storageState: 'tests/storage-state.json',
    permissions: opts.grantMic ? ['microphone'] : [],
  });
  const page = await context.newPage();

  await page.addInitScript(injectMocks);

  if (opts.blockToken) {
    await page.route('**/api/live-token**', route => route.abort());
  } else {
    await page.route('**/api/live-token**', route =>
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
    await expect(page.getByText('Stop', { exact: true })).toBeVisible({ timeout: 3000 });

    // Brief recording, then tap to send
    await page.waitForTimeout(600); // a real line of speech, not a 0.2 s blip (speech check)
    await page.getByText('Stop', { exact: true }).click();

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

    await page.unroute('**/api/live-token**');
    await page.route('**/api/live-token**', route =>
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

    await expect(page.getByText('Before we talk')).toBeVisible({ timeout: 8000 });
    await page.getByText('Not now').click();

    await expect(page.getByText('Order coffee')).toBeVisible({ timeout: 8000 });

    await context.close();
  });

  test('steering: first learner turn sends note with Offene Themen, note never in bubble', async ({ browser }) => {
    const context = await browser.newContext({ storageState: 'tests/storage-state.json', permissions: ['microphone'] });
    const page = await context.newPage();

    await page.addInitScript(injectMocks);
    await page.addInitScript(injectMessageCapture);

    await page.route('**/api/live-token**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: 'mock-token-steer' }) }),
    );
    await page.route('**/api/npc-prompt**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_NPC_PROMPT_WITH_TOPICS) }),
    );

    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });
    await page.getByText('Start conversation').click();

    await expect(page.getByText(NPC_TURN_1)).toBeVisible({ timeout: 8000 });

    await page.getByText('Speak').click();
    await expect(page.getByText('Stop', { exact: true })).toBeVisible({ timeout: 3000 });
    await page.waitForTimeout(600); // a real line of speech, not a 0.2 s blip (speech check)
    await page.getByText('Stop', { exact: true }).click();

    await expect(page.getByText(NPC_TURN_2)).toBeVisible({ timeout: 8000 });

    // Find the first realtimeInput.audio message index
    const messages: string[] = await page.evaluate(() => (window as unknown as Record<string, string[]>).__wsMessages);
    const firstAudioIdx = messages.findIndex(m => {
      try { return !!(JSON.parse(m) as Record<string, unknown>).realtimeInput; } catch { return false; }
    });
    expect(firstAudioIdx).toBeGreaterThan(0);

    // There must be a clientContent note immediately before the audio
    const noteMsg = messages.slice(0, firstAudioIdx).reverse().find(m => {
      try { return !!(JSON.parse(m) as Record<string, unknown>).clientContent; } catch { return false; }
    });
    expect(noteMsg).toBeTruthy();
    const noteText: string = (JSON.parse(noteMsg!) as { clientContent: { turns: Array<{ parts: Array<{ text: string }> }> } })
      .clientContent.turns[0].parts[0].text;
    expect(noteText).toContain('Offene Themen');

    // Note text must never appear in any bubble
    await expect(page.locator('text=Offene Themen')).not.toBeVisible();
    await expect(page.locator('text=Regieanweisung')).not.toBeVisible();

    await context.close();
  });
});

test.describe('rate limit on the token (cleanup step 1.2)', () => {
  const banner = (page: Page) => page.getByTestId('rate-limit-banner');

  async function open(browser: Browser, refusals: number) {
    const { page, context } = await setup(browser, { grantMic: true });
    let asked = 0;
    await page.route('**/api/live-token**', route =>
      ++asked <= refusals
        ? route.fulfill({ status: 429, json: {} })
        : route.fulfill({ json: { name: 'mock-token-rate' } }),
    );
    await page.goto('/mission/cafe-order-coffee');
    await page.getByText('Start conversation').click();
    return { page, context, asked: () => asked };
  }

  test('once: a banner, one retry by itself, then the conversation starts', async ({ browser }) => {
    const { page, context, asked } = await open(browser, 1);
    await expect(banner(page)).toContainText('Too many requests, retrying…');
    await expect(page.getByText(NPC_TURN_1)).toBeVisible({ timeout: 8000 });
    await expect(banner(page)).toHaveCount(0);
    expect(asked()).toBe(2);
    await context.close();
  });

  test('twice: a "Try again" button, which starts the conversation', async ({ browser }) => {
    const { page, context, asked } = await open(browser, 2);
    const retry = banner(page).getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(8000); // past the 10-second connection limit
    await expect(retry).toBeVisible();
    await expect(page.getByText('Connection failed')).toHaveCount(0);
    expect(asked()).toBe(2);
    await retry.click();
    await expect(page.getByText(NPC_TURN_1)).toBeVisible({ timeout: 8000 });
    await context.close();
  });
});

test.describe('terms gate (app-level agreement, not the browser permission)', () => {
  test('mic already allowed but terms never agreed → permission screen first', async ({ browser }) => {
    // welcomeComplete set, termsAgreed missing, browser already allows the mic.
    const context = await browser.newContext({
      storageState: {
        cookies: [],
        origins: [{ origin: 'http://localhost:8081', localStorage: [{ name: 'welcomeComplete', value: 'true' }] }],
      },
      permissions: ['microphone'],
    });
    const page = await context.newPage();
    await page.addInitScript(injectMocks);
    await page.goto('/mission/cafe-order-coffee');
    await page.waitForSelector('text=Order coffee', { timeout: 15000 });
    await page.getByText('Start conversation').click();

    await expect(page.getByText('Before we talk')).toBeVisible({ timeout: 8000 });
    await page.getByText('Agree and start').click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('termsAgreed'))).toBe('true');
    await expect(page.getByText('Before we talk')).toBeHidden({ timeout: 8000 });

    await context.close();
  });
});
