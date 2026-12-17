// Tests for 3.4 (Hint) and 3.5 (Bubble translation) on the conversation screen.
// Uses the same fake-Gemini-Live + fake-mic setup as conversation-voice-loop.spec.ts.
import { test, expect, type Page } from '@playwright/test';

test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
});

function installFakes() {
  const RealContext = window.AudioContext;
  window.AudioContext = class extends RealContext {
    constructor(o?: AudioContextOptions) { super(o); }
  };
  // A steady tone stands in for a voice (Chrome's fake microphone only beeps twice a second).
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new RealContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 220;
    const gain = ctx.createGain();
    gain.gain.value = 0.3;
    const dest = ctx.createMediaStreamDestination();
    osc.connect(gain).connect(dest);
    osc.start();
    return dest.stream;
  };
  const RealSocket = window.WebSocket;
  class FakeLive {
    readyState = 0;
    answering = false;
    onopen?: () => void;
    onmessage?: (e: { data: string }) => void;
    onclose?: () => void;
    constructor() {
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.();
        this.emit({ setupComplete: {} });
        setTimeout(() => this.say("Morgen, was darf's sein?"), 50);
      }, 30);
    }
    emit(o: object) { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(o) }); }
    say(text: string) {
      const data = btoa('\0'.repeat(Math.round(0.3 * 24000) * 2));
      this.emit({ serverContent: { modelTurn: { parts: [{ inlineData: { data } }] }, outputTranscription: { text } } });
      setTimeout(() => this.emit({ serverContent: { turnComplete: true } }), 300);
    }
    send(raw: string) {
      if (this.readyState !== 1) return;
      const m = JSON.parse(raw);
      if (m.realtimeInput?.audio && !this.answering) {
        this.answering = true;
        setTimeout(() => {
          this.answering = false;
          this.emit({ serverContent: { inputTranscription: { text: 'Mittel, bitte.' } } });
          this.say('Welche Milch möchtest du?');
        }, 400);
      }
    }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  window.WebSocket = new Proxy(RealSocket, {
    construct: (T, args) => (String(args[0]).includes('generativelanguage') ? new FakeLive() : new T(...(args as [string]))),
  });
}

async function start(page: Page) {
  await page.route('**/api/live-token**', r => r.fulfill({ json: { name: 'fake' } }));
  await page.route('**/api/npc-prompt**', r => r.fulfill({ json: {
    systemInstruction: 'x', voiceName: 'Bodi', openingLine: "Morgen, was darf's sein?", npcRoleDe: 'der Barista',
    topics: ['size', 'milk', 'temp', 'here'], register: 'du', challenge: null, challengeText: null, languageReminder: 'TEST',
  } }));
  await page.addInitScript(installFakes);
  await page.goto('/mission/cafe-order-coffee');
  await page.getByText('Start conversation').click();
  // Wait for first NPC bubble (opening turn)
  await expect(page.getByText("Morgen, was darf's sein?")).toBeVisible({ timeout: 6000 });
}

// --- 3.4 Hint ---

test.describe('hint', () => {
  test('shows spinner while loading and ghost bubble on success', async ({ page }) => {
    let hintCallCount = 0;
    await page.route('**/api/gemini**', r => {
      const body = r.request().postDataJSON();
      if (body.type === 'hint') {
        hintCallCount++;
        return r.fulfill({ json: { status: 'ok', result: { learning: 'Einen kleinen Kaffee, bitte.' } } });
      }
      if (body.type === 'turn-check') {
        return r.fulfill({ json: { status: 'ok', result: { completedTaskIds: [], npcSaidGoodbye: false, npcLanguageOk: true } } });
      }
      return r.fulfill({ json: { status: 'ok', result: { tips: [], compliment: { youSaid: 'a', why: 'b' }, challenge: null, wordsPractised: [] } } });
    });

    await start(page);

    const hintBtn = page.getByTestId('hint-btn');
    await expect(hintBtn).toBeVisible();
    await hintBtn.click();

    // Ghost bubble appears
    await expect(page.getByTestId('hint-bubble')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Einen kleinen Kaffee, bitte.')).toBeVisible();
    expect(hintCallCount).toBe(1);
  });

  test('ghost bubble disappears after the learner sends a turn', async ({ page }) => {
    await page.route('**/api/gemini**', r => {
      const body = r.request().postDataJSON();
      if (body.type === 'hint') {
        return r.fulfill({ json: { status: 'ok', result: { learning: 'Einen Kaffee, bitte.' } } });
      }
      return r.fulfill({ json: { status: 'ok', result: { completedTaskIds: [], npcSaidGoodbye: false, npcLanguageOk: true } } });
    });

    await start(page);
    await page.getByTestId('hint-btn').click();
    await expect(page.getByTestId('hint-bubble')).toBeVisible({ timeout: 5000 });

    // Simulate a learner turn: speak then send
    await page.getByText('Speak', { exact: true }).click();
    await page.getByText('Stop', { exact: true }).waitFor();
    await page.waitForTimeout(350);
    await page.getByText('Stop', { exact: true }).click();

    // Ghost bubble should clear after the learner finalises
    await expect(page.getByTestId('hint-bubble')).not.toBeVisible({ timeout: 5000 });
  });
});

// --- 3.5 Translation ---

test.describe('bubble translation', () => {
  test('tapping globe three times calls the endpoint once and toggles visibility', async ({ page }) => {
    let translationCallCount = 0;
    await page.route('**/api/gemini**', r => {
      const body = r.request().postDataJSON();
      if (body.type === 'translation') {
        translationCallCount++;
        return r.fulfill({ json: { status: 'ok', result: { translation: 'Morning, what would you like?' } } });
      }
      return r.fulfill({ json: { status: 'ok', result: { completedTaskIds: [], npcSaidGoodbye: false, npcLanguageOk: true } } });
    });

    await start(page);

    // Find the first globe button (the settled opening NPC bubble)
    const globeBtn = page.getByTestId(/^globe-btn-/).first();
    await expect(globeBtn).toBeVisible({ timeout: 5000 });

    // Tap 1: show translation
    await globeBtn.click();
    await expect(page.getByText('Morning, what would you like?')).toBeVisible({ timeout: 5000 });
    expect(translationCallCount).toBe(1);

    // Tap 2: hide translation
    await globeBtn.click();
    await expect(page.getByText('Morning, what would you like?')).not.toBeVisible();
    expect(translationCallCount).toBe(1); // no second call

    // Tap 3: show again (cached)
    await globeBtn.click();
    await expect(page.getByText('Morning, what would you like?')).toBeVisible({ timeout: 3000 });
    expect(translationCallCount).toBe(1); // still one call
  });
});

test.describe('hint timing', () => {
  test('a hint that arrives after the learner has spoken is not shown', async ({ page }) => {
    let releaseHint: () => void = () => {};
    const hintHeld = new Promise<void>(r => { releaseHint = r; });
    await page.route('**/api/gemini**', async r => {
      const body = r.request().postDataJSON();
      if (body.type === 'hint') {
        await hintHeld; // the hint is slow: it only returns after the learner's turn
        return r.fulfill({ json: { status: 'ok', result: { learning: 'Ein spätes Croissant, bitte.' } } });
      }
      return r.fulfill({ json: { status: 'ok', result: { completedTaskIds: [], npcSaidGoodbye: false, npcLanguageOk: true } } });
    });

    await start(page);
    await page.getByTestId('hint-btn').click();

    // The learner speaks before the hint comes back
    await page.getByText('Speak', { exact: true }).click();
    await page.getByText('Stop', { exact: true }).waitFor();
    await page.waitForTimeout(350);
    await page.getByText('Stop', { exact: true }).click();
    await expect(page.getByText('Mittel, bitte.')).toBeVisible({ timeout: 5000 });

    releaseHint();
    await page.waitForTimeout(1000);
    await expect(page.getByText('Ein spätes Croissant, bitte.')).not.toBeVisible();
  });
});

test.describe('bubble translation failure', () => {
  test('a failed translation shows ↻, and tapping it retries', async ({ page }) => {
    let translationCallCount = 0;
    await page.route('**/api/gemini**', r => {
      const body = r.request().postDataJSON();
      if (body.type === 'translation') {
        translationCallCount++;
        if (translationCallCount === 1) return r.fulfill({ json: { status: 'refused' } });
        return r.fulfill({ json: { status: 'ok', result: { translation: 'Morning, what would you like?' } } });
      }
      return r.fulfill({ json: { status: 'ok', result: { completedTaskIds: [], npcSaidGoodbye: false, npcLanguageOk: true } } });
    });

    await start(page);
    await page.getByTestId(/^globe-btn-/).first().click();

    // First attempt fails: ↻ replaces the globe, no translation shows
    const retry = page.getByTestId(/^retry-btn-/).first();
    await expect(retry).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Morning, what would you like?')).not.toBeVisible();

    // Tapping ↻ tries again and the translation appears
    await retry.click();
    await expect(page.getByText('Morning, what would you like?')).toBeVisible({ timeout: 5000 });
    expect(translationCallCount).toBe(2);
    await expect(page.getByTestId(/^retry-btn-/)).toHaveCount(0);
  });
});
