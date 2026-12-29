// Resumes a real Gemini Live session and checks Google's two refusal messages still read the
// way app/conversation expects. Needs internet (calls the production /api/live-token).

import assert from 'node:assert/strict';
import WebSocket from 'ws';

const TOKEN_URL = process.env.SMOKE_TOKEN_URL ?? 'https://ankommen-simulator-anna-8daa.vercel.app/api/live-token';
const LIVE_MODEL = 'gemini-4-live';

type Connection = {
  ws: WebSocket;
  handle: Promise<string>; // the first bookmark
  reply: Promise<string>; // what the model says next
  outcome: Promise<'ready' | { code: number; reason: string }>;
};

async function connect(handle?: string): Promise<Connection> {
  const res = await fetch(TOKEN_URL, { method: 'POST' });
  if (!res.ok) throw new Error(`Token mint failed: ${res.status}`);
  const { name } = (await res.json()) as { name: string };
  const ws = new WebSocket(
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta' +
    `.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(name)}`,
  );
  let gotHandle: (h: string) => void, gotReply: (t: string) => void;
  let gotOutcome: (o: 'ready' | { code: number; reason: string }) => void;
  let text = '';
  const connection: Connection = {
    ws,
    handle: new Promise(r => { gotHandle = r; }),
    reply: new Promise(r => { gotReply = r; }),
    outcome: new Promise(r => { gotOutcome = r; }),
  };
  ws.on('open', () => ws.send(JSON.stringify({ setup: {
    model: `models/${LIVE_MODEL}`,
    generationConfig: { responseModalities: ['AUDIO'] },
    outputAudioTranscription: {},
    sessionResumption: handle ? { handle } : {},
  } })));
  ws.on('message', (data: Buffer) => {
    const msg = JSON.parse(data.toString());
    if (msg.setupComplete) gotOutcome('ready');
    if (msg.sessionResumptionUpdate?.newHandle) gotHandle(msg.sessionResumptionUpdate.newHandle);
    text += msg.serverContent?.outputTranscription?.text ?? '';
    if (msg.serverContent?.turnComplete) { gotReply(text); text = ''; }
  });
  ws.on('error', () => {});
  ws.on('close', (code, reason) => gotOutcome({ code, reason: reason.toString() }));
  return connection;
}

const say = (c: Connection, text: string) =>
  c.ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }));

const within = <T>(ms: number, what: string, p: Promise<T>) => Promise.race([
  p,
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Timed out: ${what}`)), ms).unref()),
]);

async function main() {
  const first = await connect();
  assert.equal(await within(10000, 'setup', first.outcome), 'ready');
  const handle = await within(10000, 'bookmark', first.handle);
  say(first, 'Merk dir das Wort "Zitrone" und antworte nur mit "Gut".');
  await within(25000, 'first reply', first.reply);
  console.log('bookmark received ✓');

  const second = await connect(handle);
  const busy = await within(15000, 'refusal while connected', second.outcome);
  console.log('while still connected:', busy);
  assert.ok(typeof busy === 'object' && busy.reason.includes('already connected'));

  first.ws.close();
  await new Promise(r => setTimeout(r, 2000));
  const third = await connect(handle);
  assert.equal(await within(10000, 'resume', third.outcome), 'ready');
  say(third, 'Welches Wort solltest du dir merken?');
  const reply = await within(25000, 'reply after resuming', third.reply);
  console.log('after resuming:', reply);
  assert.match(reply, /zitrone/i);
  third.ws.close();

  const fourth = await connect('not-a-real-bookmark');
  const gone = await within(15000, 'refusal of a bad bookmark', fourth.outcome);
  console.log('bad bookmark:', gone);
  assert.ok(typeof gone === 'object' && gone.reason.includes('session not found'));

  console.log('\nall smoke checks passed');
  process.exit(0);
}

main().catch(err => {
  console.error('\nFAILED:', err.message);
  process.exit(1);
});
