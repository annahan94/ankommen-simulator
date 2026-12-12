// Step 1.2 smoke test: confirms a Gemini Live WebSocket session opens, gets
// setupComplete, sends one text turn, and receives a German transcript + audio.
// Requires internet (calls the production /api/live-token endpoint).
// New package used: ws (dev dep) — Node WebSocket, as Node 18 has no native WebSocket.

import assert from 'node:assert/strict';
import WebSocket from 'ws';

const TOKEN_URL = process.env.SMOKE_TOKEN_URL ?? 'https://ankommen-simulator-anna-8daa.vercel.app/api/live-token';
const LIVE_MODEL = 'gemini-4-live';

async function main() {
  // 1. Mint token via our production endpoint (tests 1.1 stack too)
  console.log('Minting token…');
  const tokenRes = await fetch(TOKEN_URL, { method: 'POST' });
  if (!tokenRes.ok) throw new Error(`Token mint failed: ${tokenRes.status}`);
  const { name: tokenName } = (await tokenRes.json()) as { name: string };
  console.log(`Token minted: ${tokenName.slice(0, 40)}…`);

  // 2. Open a Gemini Live WebSocket with the token.
  // Constrained endpoint required for ephemeral tokens; token goes as access_token (not key).
  const wsUrl =
    `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta` +
    `.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenName)}`;

  let transcript = '';
  let totalAudioBytes = 0;

  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let setupDone = false;
    let responseTimeout: ReturnType<typeof setTimeout>;

    const done = (err?: Error) => {
      clearTimeout(responseTimeout);
      ws.removeAllListeners();
      ws.close();
      err ? reject(err) : resolve();
    };

    // 10 seconds to get setupComplete
    const setupTimeout = setTimeout(
      () => done(new Error('Timed out waiting for setupComplete (10s)')),
      10_000,
    );

    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          setup: {
            model: `models/${LIVE_MODEL}`,
            systemInstruction: {
              parts: [
                {
                  text: 'Du bist Antoine, ein Barista im Café in Berlin. Antworte auf Deutsch, kurz und freundlich.',
                },
              ],
            },
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Iapetus' } } },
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
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.setupComplete && !setupDone) {
        setupDone = true;
        clearTimeout(setupTimeout);
        console.log('setupComplete ✓');

        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: 'Hallo, einen Kaffee bitte' }] }],
              turnComplete: true,
            },
          }),
        );

        // 25 seconds for the reply (Live can take a few seconds to respond)
        responseTimeout = setTimeout(
          () => done(new Error('No complete response after 25s')),
          25_000,
        );
      }

      const sc = msg.serverContent as Record<string, unknown> | undefined;
      if (!sc) return;

      const parts = (
        ((sc.modelTurn as Record<string, unknown> | undefined)?.parts ?? []) as Array<
          Record<string, unknown>
        >
      );
      for (const part of parts) {
        const inlineData = part.inlineData as { data?: string } | undefined;
        if (inlineData?.data) {
          totalAudioBytes += Buffer.from(inlineData.data, 'base64').length;
        }
      }

      const text = (sc.outputTranscription as { text?: string } | undefined)?.text;
      if (text) {
        transcript += text;
        process.stdout.write(`  transcript so far: "${transcript}"\r`);
      }

      if (sc.turnComplete && transcript) {
        done();
      }
    });

    ws.on('error', (err: Error) => {
      clearTimeout(setupTimeout);
      done(err);
    });

    ws.on('close', (code: number, reason: Buffer) => {
      clearTimeout(setupTimeout);
      clearTimeout(responseTimeout);
      const msg = reason.toString() || `code ${code}`;
      done(new Error(`WebSocket closed: ${msg}`));
    });
  });

  console.log(); // newline after the \r progress line

  // 3. Assert non-empty German transcript
  assert.ok(transcript.length > 0, `Expected non-empty transcript, got: "${transcript}"`);

  // 24 kHz · 16-bit · mono = 48 000 bytes/second; require at least 1 second
  assert.ok(
    totalAudioBytes >= 48_000,
    `Expected ≥48 000 bytes of audio (1 s at 24 kHz), got ${totalAudioBytes}`,
  );

  console.log('\nall smoke checks passed');
  console.log(`  transcript: "${transcript}"`);
  console.log(
    `  audio: ${totalAudioBytes} bytes (~${(totalAudioBytes / 48_000).toFixed(1)} s at 24 kHz mono 16-bit)`,
  );
}

main().catch((err) => {
  console.error('\nFAILED:', err.message);
  process.exit(1);
});
