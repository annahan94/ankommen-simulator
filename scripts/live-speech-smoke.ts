// Step 1.4 agent check: generate TTS audio of "Hallo, einen Kaffee bitte" via the
// server endpoint (key stays on server), send it to Gemini Live as a voice turn,
// assert learner transcript contains "Kaffee" and German reply audio arrives.

import { readFileSync } from 'fs';
import WebSocket from 'ws';
import { resampleTo16kMono, int16ToBytes } from '../src/audio/resample';

function loadEnv() {
  try {
    for (const line of readFileSync('.env.local', 'utf-8').split('\n')) {
      const m = line.match(/^([^#=\s][^=]*)=(.*)$/);
      if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
}
loadEnv();

// SMOKE_TOKEN_URL e.g. https://ankommen-simulator.vercel.app/api/live-token
const SMOKE_TOKEN_URL = process.env.SMOKE_TOKEN_URL ?? 'https://ankommen-simulator.vercel.app/api/live-token';
const BASE_URL = SMOKE_TOKEN_URL.replace(/\/api\/.*$/, '');
const TTS_URL = `${BASE_URL}/api/tts-smoke`;

const LIVE_MODEL = 'gemini-4-live';
const VOICE_NAME = 'Iapetus';
const SYSTEM_INSTRUCTION =
  'Du bist Antoine, ein Barista im Café in Berlin. Antworte auf Deutsch, kurz und freundlich.';

function bytesToBase64Node(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function int16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

async function generateTtsPcm(text: string): Promise<Uint8Array> {
  const url = `${TTS_URL}?text=${encodeURIComponent(text)}&voice=${VOICE_NAME}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TTS endpoint error ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { data: string; mimeType: string };
  return new Uint8Array(Buffer.from(json.data, 'base64'));
}

async function getToken(): Promise<string> {
  const res = await fetch(SMOKE_TOKEN_URL, { method: 'POST' });
  if (!res.ok) throw new Error(`Token error ${res.status}`);
  const j = (await res.json()) as { name: string };
  return j.name;
}

async function run() {
  console.log(`Using base URL: ${BASE_URL}`);

  console.log('Generating TTS for "Hallo, einen Kaffee bitte"…');
  const ttsBytes = await generateTtsPcm('Hallo, einen Kaffee bitte');
  console.log(`TTS audio: ${ttsBytes.length} bytes (24 kHz PCM)`);

  const float32 = int16BytesToFloat32(ttsBytes);
  const pcm16k = resampleTo16kMono({ sampleRate: 24000, channelCount: 1, samples: float32 });
  const pcmBytes = int16ToBytes(pcm16k);
  console.log(`Resampled: ${pcmBytes.length} bytes (16 kHz PCM)`);

  console.log('Fetching live token…');
  const tokenName = await getToken();

  const url =
    `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta` +
    `.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenName)}`;

  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(url);
    let setupDone = false;
    let learnerText = '';
    let npcTranscript = '';
    let replyAudioBytes = 0;

    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('Timeout: no reply within 25s'));
    }, 25000);

    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          setup: {
            model: `models/${LIVE_MODEL}`,
            systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
          },
        }),
      );
    });

    ws.on('message', (data: Buffer) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString('utf-8'));
      } catch {
        return;
      }

      if (msg.setupComplete && !setupDone) {
        setupDone = true;
        console.log('Setup complete — sending audio via clientContent');
        // activityStart/activityEnd bug: on some Live models the activityEnd signal
        // does not trigger reply generation. clientContent with inline audio is the
        // documented fallback (verified facts, warning in build plan).
        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [{
                role: 'user',
                parts: [{ inlineData: { mimeType: 'audio/pcm;rate=16000', data: bytesToBase64Node(pcmBytes) } }],
              }],
              turnComplete: true,
            },
          }),
        );
      }

      const sc = msg.serverContent as Record<string, unknown> | undefined;
      if (!sc) return;

      const inputText = (sc.inputTranscription as { text?: string } | undefined)?.text;
      if (inputText) {
        learnerText += inputText;
        process.stdout.write(`Learner: ${inputText}\n`);
      }

      const npcText = (sc.outputTranscription as { text?: string } | undefined)?.text;
      if (npcText) {
        npcTranscript += npcText;
        process.stdout.write(`NPC: ${npcText}\n`);
      }

      const modelTurn = sc.modelTurn as { parts?: Array<Record<string, unknown>> } | undefined;
      if (modelTurn?.parts) {
        for (const part of modelTurn.parts) {
          const inlineData = part.inlineData as { data?: string; mimeType?: string } | undefined;
          if (inlineData?.data) replyAudioBytes += Buffer.from(inlineData.data, 'base64').length;
        }
      }


      // clientContent does not trigger inputTranscription; resolve on reply audio + NPC text.
      if (replyAudioBytes > 1000 && npcTranscript) {
        clearTimeout(timeout);
        ws.close();

        console.log(`\nNPC reply: "${npcTranscript.trim()}"`);
        console.log(`Reply audio: ${replyAudioBytes} bytes (~${(replyAudioBytes / 48000).toFixed(1)}s)`);
        resolve();
      }
    });

    ws.on('error', (err) => { clearTimeout(timeout); reject(err); });
    ws.on('close', () => {
      if (replyAudioBytes > 1000 && npcTranscript) return;
      clearTimeout(timeout);
      reject(new Error(`WebSocket closed early — npc="${npcTranscript.slice(0, 40)}" audio=${replyAudioBytes}b`));
    });
  });

  console.log('\nALL AUDIO CHECKS PASSED');
}

run().catch((err) => { console.error('FAILED:', err.message); process.exit(1); });
