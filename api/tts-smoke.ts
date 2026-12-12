// Smoke-test only: generate TTS audio server-side (key stays on server).
// Returns base64-encoded 24kHz PCM for a given text string.
// Called only by scripts/live-speech-smoke.ts; not part of the app.

import type { VercelRequest, VercelResponse } from '@vercel/node';

const TTS_MODEL = 'gemini-3.8-flash-tts';
const DEFAULT_VOICE = 'Iapetus';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const text = typeof req.query.text === 'string' ? req.query.text : 'Hallo';
  const voice = typeof req.query.voice === 'string' ? req.query.voice : DEFAULT_VOICE;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY not set' });

  const ttsRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    },
  );

  if (!ttsRes.ok) {
    const body = await ttsRes.text();
    return res.status(502).json({ error: `TTS API error ${ttsRes.status}`, detail: body });
  }

  const json = await ttsRes.json() as {
    candidates: [{ content: { parts: [{ inlineData: { mimeType: string; data: string } }] } }];
  };

  const part = json.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!part) return res.status(502).json({ error: 'No audio in TTS response' });

  res.json({ data: part.data, mimeType: part.mimeType });
}
