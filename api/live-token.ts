import type { VercelRequest, VercelResponse } from '@vercel/node';

// Anna chose gemini-4-live (step 0.1); switch to gemini-3.8-live if 1.2 smoke loop fails.
const LIVE_MODEL = 'gemini-4-live';

const MINT_URL = 'https://generativelanguage.googleapis.com/v1beta/auth_tokens';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'server misconfigured' });
    return;
  }

  const voiceName = typeof req.query.voiceName === 'string' ? req.query.voiceName : undefined;

  const generationConfig: Record<string, unknown> = {
    responseModalities: ['AUDIO'],
    ...(voiceName && {
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName } },
      },
    }),
  };

  // Lock only the fields set here. Without a fieldMask Google locks the whole setup and
  // silently drops what the client sends (systemInstruction, inputAudioTranscription).
  const fieldMask = ['model', ...Object.keys(generationConfig).map(k => `generationConfig.${k}`)].join(',');

  let mintRes: Response;
  try {
    mintRes = await fetch(MINT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        uses: 1,
        bidiGenerateContentSetup: {
          model: `models/${LIVE_MODEL}`,
          generationConfig,
        },
        fieldMask,
      }),
    });
  } catch (err) {
    res.status(502).json({ error: 'token mint request failed' });
    return;
  }

  if (!mintRes.ok) {
    // Relay the status but never the API key
    res.status(mintRes.status).json({ error: `token mint returned ${mintRes.status}` });
    return;
  }

  const token = await mintRes.json() as { name?: string; expireTime?: string };
  res.json({ name: token.name, expireTime: token.expireTime });
}
