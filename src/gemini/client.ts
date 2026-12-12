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
