// Runs the real conversation screen against a fake Gemini Live server and a fake microphone.
// Covers the 15 Dec 2026 code review fixes: replay, interrupting, pausing, the language
// reminder, leaving, finishing and microphone clean-up.
import { test, expect, type Page } from '@playwright/test';

const REMINDER = 'TEST-REMINDER';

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

type Fake = {
  log: string[]; // what the app sent, plus 'turnComplete' markers
  tracks: MediaStreamTrack[];
  contexts: AudioContext[];
  micDelay: number; // ms before the microphone opens
  replyDelay: number; // ms before the barista answers
  pieces: number; // audio pieces per reply, 400 ms apart
  pieceSeconds: number;
  replies: string[];
  silentMic: boolean; // the microphone records nothing
  noTranscript: boolean; // Gemini replies but never sends the learner's words
  say(text: string, pieces: number): void;
  drop(withError?: boolean): void; // Google closes the connection
};
declare global { interface Window { fake: Fake } }

function installFakes() {
  const fake: Fake = (window.fake = {
    log: [], tracks: [], contexts: [], micDelay: 0, replyDelay: 400, pieces: 1, pieceSeconds: 0.3,
    replies: ['Welche Größe darf es sein?', 'Welche Milch möchtest du?', 'Warm oder kalt?'],
    silentMic: false, noTranscript: false,
    say: () => {},
    drop: () => {},
  });
  const RealContext = window.AudioContext;
  window.AudioContext = class extends RealContext {
    constructor(o?: AudioContextOptions) { super(o); fake.contexts.push(this); }
  };
  // A steady tone stands in for a voice (Chrome's own fake microphone only beeps twice a
  // second, which the app's speech check rightly treats as too short).
  navigator.mediaDevices.getUserMedia = async () => {
    await new Promise(r => setTimeout(r, fake.micDelay));
    const ctx = new RealContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 220;
    const gain = ctx.createGain();
    gain.gain.value = fake.silentMic ? 0 : 0.3;
    const dest = ctx.createMediaStreamDestination();
    osc.connect(gain).connect(dest);
    osc.start();
    fake.tracks.push(...dest.stream.getTracks());
    return dest.stream;
  };
  const RealSocket = window.WebSocket;
  class FakeLive {
    readyState = 0;
    answering = false;
    onopen?: () => void;
    onmessage?: (e: { data: string }) => void;
    onclose?: () => void;
    onerror?: () => void;
    constructor() {
      fake.say = (t, n) => this.say(t, n);
      fake.drop = (withError) => {
        this.readyState = 3;
        if (withError) this.onerror?.();
        this.onclose?.();
      };
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.();
        this.emit({ setupComplete: {} });
        setTimeout(() => this.say("Morgen, was darf's sein?", 1), 50);
      }, 30);
    }
    emit(o: object) { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(o) }); }
    say(text: string, pieces: number) {
      const data = btoa('\0'.repeat(Math.round(fake.pieceSeconds * 24000) * 2));
      let i = 0;
      const next = () => {
        this.emit({ serverContent: { modelTurn: { parts: [{ inlineData: { data } }] }, outputTranscription: { text: i ? ' ' : text } } });
        if (++i < pieces) setTimeout(next, 400);
        else setTimeout(() => { fake.log.push('turnComplete'); this.emit({ serverContent: { turnComplete: true } }); }, 300);
      };
      next();
    }
    send(raw: string) {
      if (this.readyState !== 1) return;
      const m = JSON.parse(raw);
      if (m.clientContent) {
        const text = m.clientContent.turns[0].parts[0].text;
        fake.log.push(`${m.clientContent.turnComplete ? 'TURN' : 'NOTE'} ${text}`);
        // A typed learner turn (a corrected line) gets an answer; the greeting command does not.
        if (m.clientContent.turnComplete && !String(text).startsWith('Jetzt anfangen')) {
          setTimeout(() => this.say(fake.replies.shift() ?? 'Gerne.', fake.pieces), fake.replyDelay);
        }
      }
      if (m.realtimeInput?.text) fake.log.push(`TEXT ${m.realtimeInput.text}`);
      if (m.realtimeInput?.audio && !this.answering) {
        this.answering = true;
        fake.log.push('AUDIO');
        setTimeout(() => {
          this.answering = false;
          if (!fake.noTranscript) this.emit({ serverContent: { inputTranscription: { text: 'Mittel, bitte.' } } });
          this.say(fake.replies.shift() ?? 'Gerne.', fake.pieces);
        }, fake.replyDelay);
      }
    }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  window.WebSocket = new Proxy(RealSocket, {
    construct: (T, args) => (String(args[0]).includes('generativelanguage') ? new FakeLive() : new T(...(args as [string]))),
  });
}

async function start(page: Page, o: { taskDone?: boolean; isSlip?: (transcript: string) => boolean; holdCheck?: Promise<void> } = {}) {
  const played: number[] = []; // time of every audio piece handed to the player
  page.on('console', m => { if (m.text().startsWith('[audio] queue')) played.push(Date.now()); });
  await page.route('**/api/live-token**', r => r.fulfill({ json: { name: 'fake' } }));
  await page.route('**/api/npc-prompt**', r => r.fulfill({ json: {
    systemInstruction: 'x', voiceName: 'Bodi', openingLine: "Morgen, was darf's sein?", npcRoleDe: 'der Barista',
    topics: ['size', 'milk', 'temp', 'here'], register: 'du', challenge: null, challengeText: null, languageReminder: REMINDER,
  } }));
  await page.route('**/api/gemini**', async r => {
    const body = r.request().postDataJSON();
    const result = body.type === 'debrief'
      ? { tips: [], compliment: { youSaid: 'a', why: 'b' }, challenge: null, wordsPractised: [] }
      : {
          completedTaskIds: o.taskDone ? ['cafe-order-coffee-task-1'] : [],
          npcSaidGoodbye: false,
          npcLanguageOk: !o.isSlip?.(body.transcript),
        };
    await o.holdCheck;
    return r.fulfill({ json: { status: 'ok', result } });
  });
  await page.addInitScript(installFakes);
  await page.goto('/mission/cafe-order-coffee');
  await page.getByText('Start conversation').click();
  await expect.poll(() => count(page, 'turnComplete')).toBe(1);
  return played;
}

const log = (page: Page) => page.evaluate(() => window.fake.log);
const count = async (page: Page, entry: string) => (await log(page)).filter(x => x === entry).length;
const set = (page: Page, v: Partial<Fake>) => page.evaluate(x => void Object.assign(window.fake, x), v);
const tracks = (page: Page) => page.evaluate(() => window.fake.tracks.map(t => t.readyState));
const speakBtn = (page: Page) => page.getByText('Speak').last();
const sendBtn = (page: Page) => page.getByText('Stop', { exact: true });

async function record(page: Page) {
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350); // long enough for the microphone to deliver sound
  await sendBtn(page).click();
}
async function exchange(page: Page) {
  const before = await count(page, 'turnComplete');
  await record(page);
  await expect.poll(() => count(page, 'turnComplete')).toBe(before + 1);
}

test('speaking during a replay does not block the conversation', async ({ page }) => {
  await start(page);
  await set(page, { pieceSeconds: 4 });
  await exchange(page);
  await page.getByTestId(/^npc-replay-/).last().click();
  await expect(page.getByLabel('Pause', { exact: true }).last()).toBeVisible();
  await exchange(page);
  await exchange(page);
  expect(await count(page, 'AUDIO')).toBe(3);
});

test('interrupting holds the recording, then sends it with an up-to-date note', async ({ page }) => {
  const played = await start(page);
  await exchange(page); // barista asks about size
  await set(page, { pieces: 6 });
  await record(page); // barista starts asking about milk
  await expect(page.getByText('Welche Milch möchtest du?')).toBeVisible();
  await speakBtn(page).click();
  const tapped = Date.now();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await sendBtn(page).click();
  expect(await count(page, 'AUDIO')).toBe(2); // held back
  await expect.poll(() => count(page, 'AUDIO')).toBe(3);
  expect(played.filter(t => t > tapped + 200 && t < tapped + 1200)).toHaveLength(0);
  const notes = (await log(page)).filter(x => x.startsWith('NOTE'));
  expect(notes[2]).toContain('zuletzt nach „Milch"');
});

test('a live reply is interrupted even when a replay overlaps it', async ({ page }) => {
  const played = await start(page);
  await set(page, { pieces: 12, replyDelay: 900 });
  await record(page);
  await page.getByTestId(/^npc-replay-/).first().click();
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await page.waitForTimeout(300);
  await speakBtn(page).click();
  const tapped = Date.now();
  await page.waitForTimeout(1500);
  expect(played.filter(t => t > tapped + 200)).toHaveLength(0);
});

test('pausing a live reply holds, and the whole line can be replayed', async ({ page }) => {
  const played = await start(page);
  await set(page, { pieces: 5 });
  await record(page);
  await page.getByLabel('Pause', { exact: true }).last().click();
  const paused = Date.now();
  await expect.poll(() => count(page, 'turnComplete')).toBe(2);
  expect(played.filter(t => t > paused + 200)).toHaveLength(0);
  const before = played.length;
  await page.getByTestId(/^npc-replay-/).last().click();
  await expect.poll(() => played.length - before).toBe(5);
});

test('one slip sends one reminder, inside the next note and never on its own', async ({ page }) => {
  // Only the barista's first answer is a slip; the check after the learner's next line sees it again.
  await start(page, { isSlip: t => t.trim().split('\n').filter(l => l.startsWith('N:')).pop()!.includes('Welche Größe') });
  await exchange(page);
  await page.waitForTimeout(500);
  expect((await log(page)).join('\n')).not.toContain(REMINDER);
  await exchange(page);
  await page.waitForTimeout(500);
  await exchange(page);
  const withReminder = (await log(page)).filter(x => x.includes(REMINDER));
  expect(withReminder).toHaveLength(1);
  expect(withReminder[0]).toMatch(/^NOTE \[Regieanweisung/);
  await expect(page.getByText(REMINDER)).toHaveCount(0);
});

test('no reminder when the barista stays in German', async ({ page }) => {
  await start(page);
  await exchange(page);
  await page.waitForTimeout(500);
  await exchange(page);
  expect((await log(page)).join('\n')).not.toContain(REMINDER);
});

test('leaving mid-line stops the voice', async ({ page }) => {
  const played = await start(page);
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  const live = await page.evaluate(() => window.fake.contexts.filter(c => c.state === 'running').length);
  expect(live).toBe(1);
  await page.getByLabel('Close', { exact: true }).click();
  const left = Date.now();
  await expect(page.getByText('Start conversation')).toBeVisible();
  await page.waitForTimeout(1200);
  expect(played.filter(t => t > left + 200)).toHaveLength(0);
  // The context that was playing is closed, so sound already queued in it is silent too.
  expect(await page.evaluate(() => window.fake.contexts[0].state)).toBe('closed');
});

test('finish, retry, back never returns to the finished conversation', async ({ page }) => {
  await start(page, { taskDone: true });
  await exchange(page);
  await page.getByText('Finish').click();
  await page.getByTestId('debrief-retry-nav').click();
  await expect(page.getByText('Start conversation').last()).toBeVisible();
  await page.getByLabel('Back').last().click();
  await page.waitForTimeout(500);
  await expect(page).not.toHaveURL(/conversation/);
});

test('a press on Finish survives text arriving', async ({ page }) => {
  await start(page, { taskDone: true });
  await exchange(page);
  const box = (await page.getByText('Finish').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => window.fake.say('Noch ein Satz.', 3));
  await expect(page.getByText('Noch ein Satz.')).toBeVisible();
  await page.mouse.up();
  await expect(page).toHaveURL(/debrief/);
});

test('two quick taps on Speak open one microphone, and Send closes it', async ({ page }) => {
  await start(page);
  await set(page, { micDelay: 300 });
  await speakBtn(page).click();
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await sendBtn(page).click();
  await expect.poll(() => tracks(page)).toEqual(['ended']);
});

test('leaving while the microphone is starting switches it off', async ({ page }) => {
  await start(page);
  await set(page, { micDelay: 600 });
  await speakBtn(page).click();
  await page.getByLabel('Close', { exact: true }).click();
  await expect.poll(() => tracks(page)).toEqual(['ended']);
});

test('no transcript back: Speak returns and the learner sees "Inaudible"', async ({ page }) => {
  await start(page);
  await set(page, { noTranscript: true });
  await record(page);
  await expect(page.getByTestId('speech-notice')).toContainText('Inaudible', { timeout: 5000 });
  await expect(speakBtn(page)).toBeVisible();
});

test('a silent recording is not sent, and the learner sees "No audio recorded"', async ({ page }) => {
  await start(page);
  await set(page, { silentMic: true });
  await record(page);
  await expect(page.getByTestId('speech-notice')).toContainText('No audio recorded', { timeout: 5000 });
  await expect(speakBtn(page)).toBeVisible();
  expect(await count(page, 'AUDIO')).toBe(0);
});

test('an edited line goes to the NPC, which answers it; the turn check reads the edit', async ({ page }) => {
  const checks: string[] = [];
  page.on('request', r => {
    if (r.url().includes('/api/gemini')) {
      const b = r.postDataJSON();
      if (b?.type === 'turn-check') checks.push(b.transcript);
    }
  });
  await start(page);
  await exchange(page); // learner bubble "Mittel, bitte." and the reply "Welche Größe darf es sein?"
  await page.getByLabel('Edit line', { exact: true }).click();
  await page.locator('input, textarea').first().fill('Groß, bitte.');
  await page.getByLabel('Save edit', { exact: true }).click();

  await expect(page.getByText('Groß, bitte.')).toBeVisible();
  await expect.poll(async () => (await log(page)).filter(x => x === 'TURN Groß, bitte.').length).toBe(1);
  await expect(page.getByText('Welche Milch möchtest du?')).toBeVisible({ timeout: 5000 }); // the NPC's new answer
  await expect(page.getByText('Welche Größe darf es sein?')).toHaveCount(0); // its old reply is replaced (Anna, 17 Dec 2026)
  await expect(speakBtn(page)).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('speech-notice')).toHaveCount(0); // no "Inaudible" after a typed line
  expect(checks.some(t => t.includes('L: Groß, bitte.') && !t.includes('L: Mittel, bitte.'))).toBe(true);
});

test('editing a line said twice changes only the latest one', async ({ page }) => {
  const checks: string[] = [];
  page.on('request', r => {
    if (r.url().includes('/api/gemini')) {
      const b = r.postDataJSON();
      if (b?.type === 'turn-check') checks.push(b.transcript);
    }
  });
  await start(page);
  await exchange(page); // "Mittel, bitte." → "Welche Größe darf es sein?"
  await exchange(page); // "Mittel, bitte." again → "Welche Milch möchtest du?"
  await page.getByLabel('Edit line', { exact: true }).click();
  await page.locator('input, textarea').first().fill('Groß, bitte.');
  await page.getByLabel('Save edit', { exact: true }).click();

  await expect(page.getByText('Warm oder kalt?')).toBeVisible({ timeout: 5000 }); // answer to the edit
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible(); // earlier turns untouched
  await expect(page.getByText('Mittel, bitte.')).toHaveCount(1);
  await expect(page.getByText('Welche Milch möchtest du?')).toHaveCount(0);
  expect(checks.some(t =>
    t.includes('L: Mittel, bitte.\nN: Welche Größe darf es sein?\nL: Groß, bitte.') &&
    t.split('L: Mittel, bitte.').length === 2,
  )).toBe(true);
});

test('tapping Speak while editing cancels the edit', async ({ page }) => {
  await start(page);
  await exchange(page);
  await page.getByLabel('Edit line', { exact: true }).click();
  await expect(page.locator('input, textarea')).toHaveCount(1);
  await speakBtn(page).click();
  await expect(page.locator('input, textarea')).toHaveCount(0);
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await sendBtn(page).click();
  await expect(page.getByText('Mittel, bitte.')).toHaveCount(2); // the new line landed; nothing was edited
});

test('an edit saved while the NPC is still replying replaces that reply', async ({ page }) => {
  await start(page);
  await set(page, { pieces: 6 });
  await record(page); // reply "Welche Größe darf es sein?" arrives over ~2.4 s
  await page.getByLabel('Edit line', { exact: true }).click();
  await page.locator('input, textarea').first().fill('Groß, bitte.');
  await page.getByLabel('Save edit', { exact: true }).click();

  await expect.poll(async () => (await log(page)).filter(x => x === 'TURN Groß, bitte.').length, { timeout: 8000 }).toBe(1);
  await expect(page.getByText('Welche Milch möchtest du?')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Welche Größe darf es sein?')).toHaveCount(0);
  await expect(speakBtn(page)).toBeVisible({ timeout: 8000 });
});

// --- A dropped connection (cleanup step 1.1a) ---

const dialog = (page: Page) => page.getByTestId('connection-dialog');
const drop = (page: Page, withError = false) => page.evaluate(e => window.fake.drop(e), withError);

test('the server closing mid-recording shows the dialog and frees the microphone', async ({ page }) => {
  await start(page);
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await drop(page);
  await expect(dialog(page)).toContainText("Conversation can't continue");
  await expect(dialog(page)).toContainText("You'll need to start again from the beginning.");
  await expect.poll(() => tracks(page)).toEqual(['ended']);
});

test('a connection error mid-conversation shows the dialog, not "Connection failed"', async ({ page }) => {
  await start(page);
  await drop(page, true);
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByText('Connection failed')).toHaveCount(0);
});

test('going offline shows the dialog once, and Cancel and leave returns to the brief', async ({ page, context }) => {
  await start(page);
  await context.setOffline(true);
  await expect(dialog(page)).toHaveCount(1);
  await context.setOffline(false);
  await dialog(page).getByText('Cancel and leave').click();
  await expect(page.getByText('Start conversation')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('closing with ✕ shows no dialog', async ({ page }) => {
  await start(page);
  await page.getByLabel('Close', { exact: true }).last().click();
  await expect(page.getByText('Start conversation')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('Restart begins again, and a late task check ticks nothing', async ({ page }) => {
  let answer = () => {};
  const holdCheck = new Promise<void>(r => { answer = r; });
  await start(page, { taskDone: true, holdCheck });
  await exchange(page); // the check for this line is still unanswered
  await expect(page.getByText('Mittel, bitte.')).toBeVisible();
  await drop(page);
  // Requests from here on complete nothing: only the old conversation's answer says "done".
  await page.route('**/api/gemini**', r => r.fulfill({ json: { status: 'ok', result: { completedTaskIds: [], npcSaidGoodbye: false, npcLanguageOk: true } } }));
  const before = await count(page, 'turnComplete');
  await dialog(page).getByText('Restart', { exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => count(page, 'turnComplete')).toBe(before + 1); // the new opening line
  await expect(page.getByText("Morgen, was darf's sein?")).toBeVisible();
  await expect(page.getByText('Mittel, bitte.')).toHaveCount(0);
  answer();
  await page.waitForTimeout(500);
  await expect(page.getByText('Finish', { exact: true })).toHaveCount(0);
});
