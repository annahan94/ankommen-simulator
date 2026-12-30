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
  emit(o: object): void;
  die(): void; // the connection stops working before any close event
  lateClose(): void; // the close event of the connection that died arrives after all
  bookmark: string; // handed out on each new connection; empty for none
  refuse: string[]; // close reasons for the next connections
  setups: any[]; // the setup message of every connection
};
declare global { interface Window { fake: Fake } }

function installFakes() {
  const fake: Fake = (window.fake = {
    log: [], tracks: [], contexts: [], micDelay: 0, replyDelay: 400, pieces: 1, pieceSeconds: 0.3,
    replies: ['Welche Größe darf es sein?', 'Welche Milch möchtest du?', 'Warm oder kalt?'],
    silentMic: false, noTranscript: false,
    say: () => {},
    drop: () => {},
    emit: () => {}, die: () => {}, lateClose: () => {}, bookmark: '', refuse: [], setups: [],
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
    onclose?: (e: { code: number; reason: string }) => void;
    onerror?: () => void;
    constructor() {
      fake.say = (t, n) => this.say(t, n);
      fake.drop = (withError) => {
        this.readyState = 3;
        if (withError) this.onerror?.();
        this.onclose?.({ code: 1006, reason: '' });
      };
      fake.emit = o => this.emit(o);
      fake.die = () => {
        this.readyState = 3;
        fake.lateClose = () => this.onclose?.({ code: 1006, reason: '' });
      };
      const refusal = fake.refuse.shift();
      setTimeout(() => {
        if (refusal !== undefined) {
          this.readyState = 3;
          this.onclose?.({ code: 1008, reason: refusal });
          return;
        }
        this.readyState = 1;
        this.onopen?.();
        this.emit({ setupComplete: {} });
        if (fake.bookmark) this.emit({ sessionResumptionUpdate: { newHandle: fake.bookmark, resumable: true } });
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
      if (m.setup) {
        fake.setups.push(m.setup);
        // A resumed conversation gets no opening line.
        if (!m.setup.sessionResumption?.handle) setTimeout(() => this.say("Morgen, was darf's sein?", 1), 50);
      }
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
    // Like a real socket: the close event comes later, and not at all if already closed.
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      setTimeout(() => this.onclose?.({ code: 1000, reason: '' }));
    }
  }
  window.WebSocket = new Proxy(RealSocket, {
    construct: (T, args) => (String(args[0]).includes('generativelanguage') ? new FakeLive() : new T(...(args as [string]))),
  });
}

async function start(page: Page, o: { taskDone?: boolean; isSlip?: (transcript: string) => boolean; holdCheck?: Promise<void>; bookmark?: boolean } = {}) {
  const played: number[] = []; // time of every audio piece handed to the player
  page.on('console', m => { if (m.text().startsWith('[audio] queue')) played.push(Date.now()); });
  await page.route('**/api/live-token**', r => r.fulfill({ json: { name: 'fake' } }));
  await page.route('**/api/npc-prompt**', r => r.fulfill({ json: {
    systemInstruction: 'x', voiceName: 'Bodi', openingLine: "Morgen, was darf's sein?", npcRoleDe: 'der Barista',
    topics: ['size', 'milk', 'temp', 'here'], register: 'du', challenge: null, challengeText: null, languageReminder: REMINDER, cutNote: 'CUT-NOTE heard: {heard}',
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
  if (o.bookmark) await page.addInitScript(() => { window.fake.bookmark = 'bookmark-1'; });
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

// --- Reconnect continues the conversation (cleanup step 1.1b) ---

const reconnectBtn = (page: Page) => dialog(page).getByRole('button', { name: 'Reconnect' });
const restartDialog = (page: Page) => expect(dialog(page)).toContainText("Conversation can't continue");
const setups = (page: Page) => page.evaluate(() => window.fake.setups);
const greetings = async (page: Page) => (await log(page)).filter(x => x.startsWith('TURN Jetzt anfangen')).length;
const refuse = (page: Page, reason: string, times = 1) => set(page, { refuse: Array(times).fill(reason) });

// Offline and back again: the drop that still shows "Connection lost".
async function cut(page: Page) {
  await page.context().setOffline(true);
  await expect(dialog(page)).toBeVisible();
  await page.context().setOffline(false);
}

async function dropped(page: Page, o: Parameters<typeof start>[1] = {}) {
  await start(page, { ...o, bookmark: true });
  await cut(page);
  await expect(dialog(page)).toContainText('Connection lost');
}

test('Reconnect keeps bubbles and ticks, and uses the same instruction and voice', async ({ page }) => {
  let prompts = 0;
  page.on('request', r => { if (r.url().includes('/api/npc-prompt')) prompts++; });
  await start(page, { bookmark: true, taskDone: true });
  await exchange(page);
  await expect(page.getByText('Finish', { exact: true })).toBeVisible();
  await cut(page);
  await expect(dialog(page)).toContainText('You can pick up where you left off.');
  await reconnectBtn(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Mittel, bitte.')).toBeVisible();
  await expect(page.getByText('Finish', { exact: true })).toBeVisible();
  expect(await greetings(page)).toBe(1);
  expect(prompts).toBe(1);
  const [first, second] = await setups(page);
  expect(second.sessionResumption).toEqual({ handle: 'bookmark-1' });
  expect({ ...second, sessionResumption: {} }).toEqual(first);
  await exchange(page);
});

test('an update without a handle does not lose the bookmark', async ({ page }) => {
  await start(page, { bookmark: true });
  await page.evaluate(() => window.fake.emit({ sessionResumptionUpdate: { resumable: false } }));
  await cut(page);
  await reconnectBtn(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect((await setups(page))[1].sessionResumption).toEqual({ handle: 'bookmark-1' });
});

test('still offline: the dialog stays and says so, then Reconnect works', async ({ page, context }) => {
  await start(page, { bookmark: true });
  await context.setOffline(true);
  await reconnectBtn(page).click();
  await expect(dialog(page)).toContainText('No internet connection yet.');
  await context.setOffline(false);
  await reconnectBtn(page).click();
  await expect(dialog(page)).toHaveCount(0);
});

test('"already connected": it keeps trying until it gets in', async ({ page }) => {
  await dropped(page);
  await refuse(page, 'session is already connected to an existing client', 2);
  await reconnectBtn(page).click();
  await expect(dialog(page)).toContainText('Reconnecting…');
  await expect(dialog(page).getByText('Cancel and leave')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0, { timeout: 15000 });
  expect(await setups(page)).toHaveLength(2); // refused connections never get as far as setup
});

test('"already connected" for 130 seconds: offers Restart', async ({ page }) => {
  await dropped(page);
  await page.clock.install();
  await refuse(page, 'session is already connected to an existing client', 100);
  await reconnectBtn(page).click();
  for (let i = 0; i < 60; i++) await page.clock.runFor(3000);
  await restartDialog(page);
});

test('"session not found": offers Restart', async ({ page }) => {
  await dropped(page);
  await refuse(page, 'session not found');
  await reconnectBtn(page).click();
  await restartDialog(page);
});

test('rate limit: says so, and never leads to Restart', async ({ page }) => {
  await dropped(page);
  let refused = 0;
  await page.route('**/api/live-token**', r => { refused++; return r.fulfill({ status: 429, json: {} }); });
  for (let i = 1; i <= 4; i++) {
    await reconnectBtn(page).click();
    await expect.poll(() => refused).toBe(i);
    await expect(dialog(page)).toContainText('Too many requests. Wait a moment, then try again.');
  }
  await expect(dialog(page)).toContainText('Connection lost');
});

test('any other failure: the second one offers Restart', async ({ page }) => {
  await dropped(page);
  await refuse(page, 'something else', 2);
  await reconnectBtn(page).click();
  await expect(reconnectBtn(page)).toBeVisible();
  await expect(dialog(page)).toContainText('Connection lost');
  await reconnectBtn(page).click();
  await restartDialog(page);
});

test('a drop older than two hours offers Restart', async ({ page }) => {
  await page.clock.install();
  await dropped(page);
  await page.clock.fastForward('02:01:00');
  await reconnectBtn(page).click();
  await restartDialog(page);
});

test('a drop in the middle of an NPC line leaves Speak working', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await cut(page);
  await reconnectBtn(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await set(page, { pieces: 1 });
  await record(page);
  await expect.poll(() => count(page, 'AUDIO')).toBe(2);
});

test('a drop just after a line is sent leaves Speak working', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { replyDelay: 2000 });
  await record(page);
  await cut(page);
  await reconnectBtn(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await set(page, { replyDelay: 400 });
  await record(page);
  await expect.poll(() => count(page, 'AUDIO')).toBe(2);
});

test('a held line goes out after 10 seconds even if the reply never ends', async ({ page }) => {
  await start(page);
  await set(page, { pieces: 40 }); // a reply of about 16 seconds
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await record(page);
  expect(await count(page, 'AUDIO')).toBe(1); // held
  await expect.poll(() => count(page, 'AUDIO'), { timeout: 13000 }).toBe(2);
});

// --- Quiet resume after a silence (cleanup step 1.1c) ---

const connections = async (page: Page) => (await setups(page)).length;
// The server closes while the browser is online.
async function silentDrop(page: Page, o: Parameters<typeof start>[1] = {}) {
  await start(page, { ...o, bookmark: true });
  await drop(page);
}

test('a silent close shows nothing and reconnects only when Speak is tapped', async ({ page }) => {
  await silentDrop(page);
  await page.waitForTimeout(1500);
  await expect(dialog(page)).toHaveCount(0);
  expect(await connections(page)).toBe(1);
  await exchange(page);
  expect(await connections(page)).toBe(2);
  expect(await count(page, 'AUDIO')).toBe(1);
  expect(await greetings(page)).toBe(1);
  await expect(dialog(page)).toHaveCount(0);
});

test('a close during a recording still delivers it, once', async ({ page }) => {
  await start(page, { bookmark: true });
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await drop(page);
  await sendBtn(page).click();
  await expect(page.getByText('Mittel, bitte.')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await count(page, 'AUDIO')).toBe(1);
});

test('a connection that died without a close event still delivers the recording', async ({ page }) => {
  await start(page, { bookmark: true });
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() => window.fake.die());
  await sendBtn(page).click();
  await expect(page.getByText('Mittel, bitte.')).toBeVisible();
  expect(await count(page, 'AUDIO')).toBe(1);
});

test('an edited line saved after a close is delivered, once', async ({ page }) => {
  await start(page, { bookmark: true });
  await exchange(page);
  await drop(page);
  await page.getByLabel('Edit line').click();
  await page.locator('textarea').fill('Klein, bitte.');
  await page.getByLabel('Save edit').click();
  await expect(page.getByText('Welche Milch möchtest du?')).toBeVisible();
  expect(await count(page, 'TURN Klein, bitte.')).toBe(1);
  await expect(dialog(page)).toHaveCount(0);
});

test('a cut-off NPC reply reconnects straight away', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await drop(page);
  await expect.poll(() => connections(page)).toBe(2);
  await expect(dialog(page)).toHaveCount(0);
});

test('a failed quiet attempt shows "Connection lost", and Reconnect sends the held line', async ({ page }) => {
  await start(page, { bookmark: true });
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await refuse(page, 'something else');
  await drop(page);
  await sendBtn(page).click();
  await expect(dialog(page)).toContainText('Connection lost');
  await reconnectBtn(page).click();
  await expect(page.getByText('Mittel, bitte.')).toBeVisible();
  expect(await count(page, 'AUDIO')).toBe(1);
});

test('a bad bookmark on a quiet attempt offers Restart', async ({ page }) => {
  await silentDrop(page);
  await refuse(page, 'session not found');
  await speakBtn(page).click();
  await restartDialog(page);
});

test('a slow quiet attempt shows "Reconnecting…", then delivers the line', async ({ page }) => {
  await start(page, { bookmark: true });
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await refuse(page, 'session is already connected to an existing client', 4); // about 12 seconds
  await drop(page);
  await sendBtn(page).click();
  await page.waitForTimeout(5000);
  await expect(dialog(page)).toHaveCount(0);
  await expect(dialog(page)).toContainText('Reconnecting…', { timeout: 8000 });
  await expect(page.getByText('Mittel, bitte.')).toBeVisible({ timeout: 8000 });
  await expect(dialog(page)).toHaveCount(0);
  expect(await count(page, 'AUDIO')).toBe(1);
});

test('a line lost in a drop: the learner is told to say it again', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { replyDelay: 2000 });
  await record(page);
  await drop(page);
  await expect(page.getByTestId('speech-notice')).toContainText('Try again');
});

test('with no bookmark, going offline afterwards still offers only Restart', async ({ page }) => {
  await start(page);
  await drop(page);
  await restartDialog(page);
  await page.context().setOffline(true);
  await page.waitForTimeout(500);
  await restartDialog(page);
});

test('a corrected line lost in a drop: the learner is told to say it again', async ({ page }) => {
  await start(page, { bookmark: true });
  await exchange(page);
  await set(page, { replyDelay: 2000 });
  await page.getByLabel('Edit line').click();
  await page.locator('textarea').fill('Klein, bitte.');
  await page.getByLabel('Save edit').click();
  await expect.poll(() => count(page, 'TURN Klein, bitte.')).toBe(1);
  await drop(page);
  await expect(page.getByTestId('speech-notice')).toContainText('Try again');
});

test('a lost line already said again during the reconnect: no "Try again"', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { replyDelay: 2000 });
  await record(page);
  await refuse(page, 'session is already connected to an existing client'); // about 3 seconds
  await drop(page);
  await record(page); // said again while reconnecting
  await expect.poll(() => count(page, 'AUDIO')).toBe(2);
  await expect(page.getByText('Mittel, bitte.')).toBeVisible();
  // Checked once: the notice hides itself after 5 seconds, so a retrying check would always pass.
  expect(await page.getByTestId('speech-notice').count()).toBe(0);
});

test('a Restart dialog with a bookmark stays Restart when going offline', async ({ page }) => {
  await dropped(page);
  await refuse(page, 'session not found');
  await reconnectBtn(page).click();
  await restartDialog(page);
  await page.context().setOffline(true);
  await page.waitForTimeout(500);
  await restartDialog(page);
  await expect(reconnectBtn(page)).toHaveCount(0);
});

test('a late close from the old connection leaves the line sent on the new one alone', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { noTranscript: true, replyDelay: 1500 });
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() => window.fake.die());
  await sendBtn(page).click(); // the app reconnects and sends the recording
  await expect.poll(() => count(page, 'AUDIO')).toBe(1);
  await page.evaluate(() => window.fake.lateClose());
  await expect(page.getByTestId('speech-notice')).toContainText('Try again');
});

test('a recording held for the reconnect keeps Speak spinning until it is sent', async ({ page }) => {
  await start(page, { bookmark: true });
  let release!: () => void;
  const held = new Promise<void>(r => { release = r; });
  await page.route('**/api/live-token**', async r => { await held; return r.fulfill({ json: { name: 'fake' } }); });
  await speakBtn(page).click();
  await sendBtn(page).waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() => window.fake.die());
  await sendBtn(page).click(); // held: the reconnect waits for its token
  await page.waitForTimeout(300);
  expect(await speakBtn(page).count()).toBe(0); // the spinner, not a Speak that would replace the line
  release();
  await expect.poll(() => count(page, 'AUDIO')).toBe(1);
});

test('after resuming mid-reply, a held line goes out once the rest of the reply fails to come', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  let release!: () => void;
  const held = new Promise<void>(r => { release = r; });
  await page.route('**/api/live-token**', async r => { await held; return r.fulfill({ json: { name: 'fake' } }); });
  await drop(page); // the reply is cut off; the reconnect waits for its token
  await record(page); // the learner speaks during the reconnect: the line is held
  release();
  // The resumed connection sends none of the cut-off reply (as Google after about 8 s away).
  await expect.poll(() => count(page, 'AUDIO'), { timeout: 4000 }).toBe(2);
});

test('a cut-off reply whose rest never comes stays its own bubble when the learner speaks', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await drop(page); // cut off; the resumed connection sends none of the rest
  await expect.poll(() => connections(page)).toBe(2);
  await set(page, { pieces: 1 });
  await record(page);
  await expect(page.getByText('Welche Milch möchtest du?', { exact: true })).toBeVisible();
  await expect(page.getByText('Welche Größe darf es sein?—', { exact: true })).toBeVisible(); // the dash marks the cut
});

test('a cut-off reply whose rest never comes is thrown away when the learner edits their line', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await drop(page);
  await expect.poll(() => connections(page)).toBe(2);
  await set(page, { pieces: 1 });
  await page.getByLabel('Edit line', { exact: true }).click();
  await page.locator('input, textarea').first().fill('Groß, bitte.');
  await page.getByLabel('Save edit', { exact: true }).click();
  await expect(page.getByText('Welche Milch möchtest du?', { exact: true })).toBeVisible();
  await expect(page.getByText('Welche Größe darf es sein?')).toHaveCount(0);
});

test('a cut-off reply whose rest does come back keeps the dash where it was cut', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await drop(page);
  await expect.poll(() => connections(page)).toBe(2);
  await page.evaluate(() => window.fake.say(' Klein oder groß?', 1)); // the rest, on the resumed connection
  await expect(page.getByText('Welche Größe darf es sein?\u2014 Klein oder groß?', { exact: true })).toBeVisible();
});

const cutNotes = async (page: Page) => (await log(page)).filter(x => x.startsWith('NOTE') && x.includes('CUT-NOTE'));

test('after a cut-off reply, the next line tells the NPC what the learner heard, once', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await drop(page);
  await expect.poll(() => connections(page)).toBe(2);
  await set(page, { pieces: 1 });
  await record(page);
  await expect(page.getByText('Welche Milch möchtest du?', { exact: true })).toBeVisible();
  const notes = await cutNotes(page);
  expect(notes).toHaveLength(1);
  expect(notes[0]).toContain('CUT-NOTE heard: Welche Größe darf es sein?'); // without the dash
  expect(notes[0]).not.toContain('\u2014');
  await record(page);
  await expect(page.getByText('Warm oder kalt?', { exact: true })).toBeVisible();
  expect(await cutNotes(page)).toHaveLength(1); // only the first line after the cut
});

test('an edit after a cut-off reply sends no note about it', async ({ page }) => {
  await start(page, { bookmark: true });
  await set(page, { pieces: 8 });
  await record(page);
  await expect(page.getByText('Welche Größe darf es sein?')).toBeVisible();
  await drop(page);
  await expect.poll(() => connections(page)).toBe(2);
  await set(page, { pieces: 1 });
  await page.getByLabel('Edit line', { exact: true }).click();
  await page.locator('input, textarea').first().fill('Groß, bitte.');
  await page.getByLabel('Save edit', { exact: true }).click();
  await expect(page.getByText('Welche Milch möchtest du?', { exact: true })).toBeVisible();
  await expect(speakBtn(page)).toBeVisible();
  await record(page); // nor does the line after it
  await expect(page.getByText('Warm oder kalt?', { exact: true })).toBeVisible();
  expect(await cutNotes(page)).toHaveLength(0);
});
