import type { VercelRequest, VercelResponse } from '@vercel/node';

const FLASH_MODEL = 'gemini-3.8-flash';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${FLASH_MODEL}:generateContent`;

// From the spec's Generated English style section (without the safety-net-in-code bullet).
const ENGLISH_STYLE_RULES =
  `- British English. Keep it short: this is a learning app on a small mobile screen. No filler, no flattery, no padding to look thorough.\n` +
  `- Never use: em dashes (commas or full stops instead); the words delve, moreover, furthermore, albeit, indeed, quietly; "not X but Y" constructions; "[X] is real" constructions (e.g. "the tension is real", "risk is real", "the pressure is real"); "That matters because / This matters in" constructions; win/lose framing ("we win by", "this wins because", "a winning X"); rhetorical question-answer pairs; groups of three (in lists, examples, or sentence structure); heavy bold or italics; metaphorical clichés ("symphony of", "tapestry of"); over-explaining ("which was surprising because").`;

// Warning 12: reject prompts that still contain unfilled {placeholder} slots.
function hasUnfilledPlaceholder(text: string): string | null {
  const m = text.match(/\{[a-z_]+\}/);
  return m ? m[0] : null;
}

// Safety net from spec: replace any em dash with a comma in generated English.
function sanitiseEnglish(text: string): string {
  return text.replace(/—/g, ',');
}

function sanitiseObject(obj: unknown): unknown {
  if (typeof obj === 'string') return sanitiseEnglish(obj);
  if (Array.isArray(obj)) return obj.map(sanitiseObject);
  if (obj && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, sanitiseObject(v)])
    );
  }
  return obj;
}

// thinkingLevel 'low' makes short calls (hint, translation) faster. gemini-3.8-flash thinks at
// 'medium' by default and does not support 'minimal' (Google docs, checked 17 Dec 2026).
async function callFlash(
  apiKey: string,
  prompt: string,
  schema: object,
  thinkingLevel?: 'low',
): Promise<{ ok: boolean; data?: unknown; status: number }> {
  const send = (level?: 'low') =>
    fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}),
        },
      }),
    });
  let res: Response;
  try {
    res = await send(thinkingLevel);
    // If Google rejects the thinking setting, fall back to the default rather than failing.
    if (thinkingLevel && res.status === 400) {
      console.log('Gemini Flash rejected thinkingLevel; retrying with default thinking');
      res = await send();
    }
  } catch {
    return { ok: false, status: 502 };
  }

  if (!res.ok) {
    console.log(`Gemini Flash HTTP ${res.status}`);
    return { ok: false, status: res.status };
  }

  const json = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }> };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  const finishReason = json.candidates?.[0]?.finishReason;
  if (!text || finishReason === 'OTHER') {
    console.log(`Gemini refused: text=${!!text} finishReason=${finishReason}`);
    return { ok: false, status: 429 };
  }

  try {
    return { ok: true, data: JSON.parse(text), status: 200 };
  } catch {
    return { ok: false, status: 500 };
  }
}

// --- Prompt 2: turn check ---

const TURN_CHECK_SCHEMA = {
  type: 'object',
  properties: {
    completedTaskIds: { type: 'array', items: { type: 'string' } },
    npcSaidGoodbye: { type: 'boolean' },
    npcLanguageOk: { type: 'boolean' },
  },
  required: ['completedTaskIds', 'npcSaidGoodbye', 'npcLanguageOk'],
};

async function handleTurnCheck(apiKey: string, body: Record<string, string>, res: VercelResponse): Promise<void> {
  const { learningLanguageName, npcRoleEn, transcript, openTasks, keyPhrases } = body;
  const prompt =
    `You judge whether a learner of ${learningLanguageName} has completed tasks in a role-play conversation. You do not take part in the conversation.\n\n` +
    `Conversation so far (L = learner, N = ${npcRoleEn}):\n${transcript}\n\n` +
    `Open tasks (id: task):\n${openTasks}\n\n` +
    `Example phrases that would achieve each task. Any wording counts; these are only examples:\n${keyPhrases}\n\n` +
    `Rules:\n` +
    `- A task is complete only when a learner line (L) achieves it. The NPC's lines (N) never complete a task.\n` +
    `- Any wording counts, including imperfect ${learningLanguageName}, as long as the meaning is clear.\n` +
    `- A reasonable substitute after a complication counts, for example a different milk when the one they asked for has run out.\n` +
    `- If you are not sure, do not mark the task complete. It can still be marked on a later turn.\n` +
    `- npcSaidGoodbye is true if the NPC's most recent line is a farewell of any kind, including any send-off that signals the transaction is complete and the customer is being dismissed — for example "Schönen Tag noch", "Alles Gute", "Viel Spaß", "Tschüss", or any contextually equivalent closing phrase.\n` +
    `- npcLanguageOk is false only if the NPC's most recent line is mostly in a language other than ${learningLanguageName}. Names, brands and single borrowed words such as "okay" or "Latte" do not count.\n\n` +
    `Reply with JSON only:\n{"completedTaskIds": [], "npcSaidGoodbye": false, "npcLanguageOk": true}`;

  const gap = hasUnfilledPlaceholder(prompt);
  if (gap) {
    res.status(500).json({ error: `unfilled placeholder: ${gap}` });
    return;
  }

  const result = await callFlash(apiKey, prompt, TURN_CHECK_SCHEMA);
  if (!result.ok) {
    res.status(200).json({ status: 'refused' });
    return;
  }
  res.json({ status: 'ok', result: result.data });
}

// --- Prompt 5: debrief ---

const DEBRIEF_SCHEMA = {
  type: 'object',
  properties: {
    tips: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          youSaid: { type: 'string' },
          suggestion: { type: 'string' },
          why: { type: 'string' },
          recastByNpc: { type: 'boolean' },
        },
        required: ['youSaid', 'suggestion', 'why', 'recastByNpc'],
      },
    },
    compliment: {
      type: 'object',
      properties: { youSaid: { type: 'string' }, why: { type: 'string' } },
      required: ['youSaid', 'why'],
    },
    challenge: { type: 'string', nullable: true },
    wordsPractised: {
      type: 'array',
      items: {
        type: 'object',
        properties: { learning: { type: 'string' }, translation: { type: 'string' } },
        required: ['learning', 'translation'],
      },
    },
  },
  required: ['tips', 'compliment', 'challenge', 'wordsPractised'],
};

function buildDebriefPrompt(body: Record<string, string>): string {
  const { learningLanguageName, translationLanguageName, locationEn, city,
          npcRoleEn, addressForm, missionTitle, transcript, vocab,
          challengeOrNone, levelLine } = body;
  const levelPart = levelLine ? `${levelLine} ` : '';
  return (
    `You review a learner's ${learningLanguageName} after a role-play conversation at a ${locationEn} in ${city}. The learner's mission was: ${missionTitle}.\n` +
    `${levelPart}The learner spoke with a ${npcRoleEn}, who used ${addressForm}.\n\n` +
    `Transcript (L = learner, N = NPC):\n${transcript}\n\n` +
    `Mission vocabulary:\n${vocab}\n\n` +
    `Complication that happened in this conversation: ${challengeOrNone}\n\n` +
    `Rules:\n` +
    `- Review only the learner's lines (L).\n` +
    `- The learner's lines come from speech recognition and some may be misheard. If a line looks garbled, or contains a word that makes no sense in context, leave it out completely. Never treat it as a mistake.\n` +
    `- Improvising beyond the mission is never a mistake.\n` +
    `- A tip is any learner line that a local in ${city} would say noticeably more naturally in this situation, whether the original was wrong or only stiff. Give at most 2 tips, best first, ranked by how much more natural the learner would sound. On a tie, put first a line the NPC already said correctly back to the learner, and mark it "recastByNpc": true. Never invent a tip to fill a slot; return fewer or none.\n` +
    `- The compliment picks the learner's best line and says in one short sentence what made it good. Quote the line exactly as in the transcript.\n` +
    `- "wordsPractised": items from the mission vocabulary the learner actually said, plus other useful words they used correctly. Nouns with their article; their ${translationLanguageName} starts with the matching article ("the" in English).\n` +
    `- "challenge": copy the complication above, or null if there was none.\n` +
    `- Write "why" fields in ${translationLanguageName}. No scores or grades. Never use the word "coach".\n\n` +
    `${ENGLISH_STYLE_RULES}\n\n` +
    `Reply with JSON only, in exactly this shape:\n` +
    `{\n  "tips": [{"youSaid": "", "suggestion": "", "why": "", "recastByNpc": false}],\n  "compliment": {"youSaid": "", "why": ""},\n  "challenge": null,\n  "wordsPractised": [{"learning": "", "translation": ""}]\n}`
  );
}

async function handleDebrief(apiKey: string, body: Record<string, string>, res: VercelResponse): Promise<void> {
  const prompt = buildDebriefPrompt(body);
  const gap = hasUnfilledPlaceholder(prompt);
  if (gap) {
    res.status(500).json({ error: `unfilled placeholder: ${gap}` });
    return;
  }

  let result = await callFlash(apiKey, prompt, DEBRIEF_SCHEMA);
  if (!result.ok) {
    // Warning 14: retry once after 3 seconds.
    await new Promise(r => setTimeout(r, 3000));
    result = await callFlash(apiKey, prompt, DEBRIEF_SCHEMA);
  }
  if (!result.ok) {
    res.status(503).json({ status: 'refused' });
    return;
  }

  res.json({ status: 'ok', result: sanitiseObject(result.data) });
}

// --- Prompt 3: hint ---

const HINT_SCHEMA = {
  type: 'object',
  properties: { learning: { type: 'string' } },
  required: ['learning'],
};

function buildHintPrompt(body: Record<string, string>): string {
  const { learningLanguageName, npcRoleEn, locationEn, city, addressForm, transcript, openTasks, vocab } = body;
  return (
    `You help a learner of ${learningLanguageName} in a role-play at a ${locationEn} in ${city}. Suggest the one thing they could say next.\n\n` +
    `Conversation so far (L = learner, N = ${npcRoleEn}):\n${transcript}\n\n` +
    `Tasks still open:\n${openTasks}\n\n` +
    `Useful phrases for this mission:\n${vocab}\n\n` +
    `The learner addresses the ${npcRoleEn} with ${addressForm}.\n\n` +
    `Write one short line in ${learningLanguageName} that the learner could say now. It answers the NPC's last line and moves one open task forward. Short and natural for ${city}, using ${addressForm}.\n\n` +
    `No explanations, no language other than ${learningLanguageName}, no translations.\n\n` +
    `Reply with JSON only:\n{"learning": ""}`
  );
}

async function handleHint(apiKey: string, body: Record<string, string>, res: VercelResponse): Promise<void> {
  const prompt = buildHintPrompt(body);
  const gap = hasUnfilledPlaceholder(prompt);
  if (gap) {
    res.status(500).json({ error: `unfilled placeholder: ${gap}` });
    return;
  }
  const result = await callFlash(apiKey, prompt, HINT_SCHEMA, 'low');
  if (!result.ok) {
    res.status(200).json({ status: 'refused' });
    return;
  }
  res.json({ status: 'ok', result: result.data });
}

// --- Prompt 4: bubble translation ---

const TRANSLATION_SCHEMA = {
  type: 'object',
  properties: { translation: { type: 'string' } },
  required: ['translation'],
};

function buildTranslationPrompt(body: Record<string, string>): string {
  const { translationLanguageName, npcRoleEn, locationEn, city, npcLine, regionalisms } = body;
  return (
    `Translate this line into natural ${translationLanguageName}, as people would actually say it. It was spoken by a ${npcRoleEn} at a ${locationEn} in ${city}. Keep it short. Translate only; add no explanations. Keep ${city}'s own words for food and drink untranslated (${regionalisms}) where speakers of ${translationLanguageName} living in ${city} use them too.\n\n` +
    `Line: ${npcLine}\n\n` +
    `${ENGLISH_STYLE_RULES}\n\n` +
    `Reply with JSON only:\n{"translation": ""}`
  );
}

async function handleTranslation(apiKey: string, body: Record<string, string>, res: VercelResponse): Promise<void> {
  const prompt = buildTranslationPrompt(body);
  const gap = hasUnfilledPlaceholder(prompt);
  if (gap) {
    res.status(500).json({ error: `unfilled placeholder: ${gap}` });
    return;
  }
  const result = await callFlash(apiKey, prompt, TRANSLATION_SCHEMA, 'low');
  if (!result.ok) {
    res.status(200).json({ status: 'refused' });
    return;
  }
  res.json({ status: 'ok', result: sanitiseObject(result.data) });
}

// --- Text-to-speech ---

const TTS_MODEL = 'gemini-3.8-flash-tts';

async function handleTts(apiKey: string, body: Record<string, string>, res: VercelResponse): Promise<void> {
  const { text, voice } = body;
  if (!text || !voice) {
    res.status(400).json({ error: 'text and voice required' });
    return;
  }

  let ttsRes: Response;
  try {
    ttsRes = await fetch(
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
  } catch {
    res.status(200).json({ status: 'refused' });
    return;
  }

  if (!ttsRes.ok) {
    console.log(`TTS API error ${ttsRes.status}`);
    res.status(200).json({ status: 'refused' });
    return;
  }

  const json = await ttsRes.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { mimeType: string; data: string } }> } }>;
  };
  const part = json.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!part) {
    res.status(200).json({ status: 'refused' });
    return;
  }

  res.json({ status: 'ok', data: part.data, mimeType: part.mimeType });
}

// --- Rating log ---

function handleRatingLog(body: Record<string, string>, res: VercelResponse): void {
  const { missionId, rating, timestamp } = body;
  console.log(JSON.stringify({ event: 'session-rating', missionId, rating, timestamp }));
  res.json({ status: 'ok' });
}

// --- Size caps ---

// Every Google call is paid by size, so a request far bigger than the app ever sends is refused
// before it reaches Google. Real sizes (Dec 2026, 12 missions): vocab 339 characters, a vocab line
// 44, open tasks 184.
const MAX_TTS_CHARS = 500;
const MAX_TRANSCRIPT_CHARS = 50000; // grows with the conversation: room for a very long one
const MAX_FIELD_CHARS = 2000;

function sizeProblem(body: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(body)) {
    if (typeof value !== 'string') return `${key} must be text`;
    const max = key === 'transcript' ? MAX_TRANSCRIPT_CHARS
      : body.type === 'tts' && key === 'text' ? MAX_TTS_CHARS
      : MAX_FIELD_CHARS;
    if (value.length > max) return `${key} is too long`;
  }
  return null;
}

// --- Router ---

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }

  const problem = req.body && typeof req.body === 'object' ? sizeProblem(req.body) : 'body must be JSON';
  if (problem) {
    res.status(413).json({ error: problem });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'server misconfigured' });
    return;
  }

  const body = req.body as Record<string, string>;
  const type = body?.type;

  if (type === 'turn-check') return handleTurnCheck(apiKey, body, res);
  if (type === 'debrief') return handleDebrief(apiKey, body, res);
  if (type === 'hint') return handleHint(apiKey, body, res);
  if (type === 'translation') return handleTranslation(apiKey, body, res);
  if (type === 'rating-log') return void handleRatingLog(body, res);
  if (type === 'tts') return handleTts(apiKey, body, res);

  res.status(400).json({ error: 'unknown type' });
}
