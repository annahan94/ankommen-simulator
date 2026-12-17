import type { TurnCheckResult, DebriefResult } from '../data/types';

const BASE = '/api/gemini';

async function post(body: object): Promise<Response> {
  return fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// --- Turn check (Prompt 2) ---

export type TurnCheckParams = {
  learningLanguageName: string;
  npcRoleEn: string;
  transcript: string;
  openTasks: string;
  keyPhrases: string;
};

// Returns null when refused (warning 14: skip turn check silently).
export async function checkTurn(params: TurnCheckParams): Promise<TurnCheckResult | null> {
  let res: Response;
  try {
    res = await post({ type: 'turn-check', ...params });
  } catch {
    return null;
  }
  if (!res.ok) return null;

  const json = await res.json() as { status: string; result?: TurnCheckResult };
  if (json.status === 'refused') return null;
  return json.result ?? null;
}

// --- Debrief (Prompt 5) ---

export type DebriefParams = {
  learningLanguageName: string;
  translationLanguageName: string;
  locationEn: string;
  city: string;
  npcRoleEn: string;
  addressForm: string;
  missionTitle: string;
  transcript: string;
  vocab: string;
  challengeOrNone: string;
  levelLine?: string;
};

// Throws when refused (warning 14: caller shows "Try again" button).
export async function fetchDebrief(params: DebriefParams): Promise<DebriefResult> {
  const res = await post({ type: 'debrief', levelLine: '', ...params });
  if (!res.ok) throw new Error('debrief-refused');

  const json = await res.json() as { status: string; result?: DebriefResult };
  if (json.status === 'refused') throw new Error('debrief-refused');
  if (!json.result) throw new Error('debrief-refused');
  return json.result;
}

// --- Hint (Prompt 3) ---

export type HintParams = {
  learningLanguageName: string;
  npcRoleEn: string;
  locationEn: string;
  city: string;
  addressForm: string;
  transcript: string;
  openTasks: string;
  vocab: string;
};

// Returns null on refusal (button returns to normal, spec warning 14).
export async function fetchHint(params: HintParams): Promise<string | null> {
  let res: Response;
  try {
    res = await post({ type: 'hint', ...params });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const json = await res.json() as { status: string; result?: { learning: string } };
  if (json.status === 'refused') return null;
  return json.result?.learning ?? null;
}

// --- Bubble translation (Prompt 4) ---

export type TranslationParams = {
  translationLanguageName: string;
  npcRoleEn: string;
  locationEn: string;
  city: string;
  npcLine: string;
  regionalisms: string;
};

// Returns null on refusal (globe icon returns to inactive, spec warning 14).
export async function fetchTranslation(params: TranslationParams): Promise<string | null> {
  let res: Response;
  try {
    res = await post({ type: 'translation', ...params });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const json = await res.json() as { status: string; result?: { translation: string } };
  if (json.status === 'refused') return null;
  return json.result?.translation ?? null;
}

// --- Text-to-speech ---

// Session-scoped cache: keyed by "voice|text". Prevents duplicate TTS requests within a tab session.
const ttsCache = new Map<string, { data: string; mimeType: string }>();

export async function fetchTts(
  text: string,
  voice: string,
): Promise<{ data: string; mimeType: string } | null> {
  const key = `${voice}|${text}`;
  if (ttsCache.has(key)) return ttsCache.get(key)!;

  let res: Response;
  try {
    res = await post({ type: 'tts', text, voice });
  } catch {
    return null;
  }
  if (!res.ok) return null;

  const json = await res.json() as { status: string; data?: string; mimeType?: string };
  if (json.status !== 'ok' || !json.data || !json.mimeType) return null;

  const clip = { data: json.data, mimeType: json.mimeType };
  ttsCache.set(key, clip);
  return clip;
}

// --- Rating log ---

export type RatingLogParams = {
  missionId: string;
  rating: 'up' | 'down';
};

export async function logRating(params: RatingLogParams): Promise<void> {
  try {
    await post({
      type: 'rating-log',
      ...params,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Fire-and-forget: ignore errors.
  }
}
