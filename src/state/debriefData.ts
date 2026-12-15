import type { DebriefParams } from '../gemini/client';

const SESSION_KEY = 'debrief-params';
let _params: DebriefParams | null = null;

export function setDebriefParams(params: DebriefParams): void {
  _params = params;
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(params));
  }
}

export function getDebriefParams(): DebriefParams | null {
  if (_params) return _params;
  if (typeof window !== 'undefined') {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      try { _params = JSON.parse(raw) as DebriefParams; } catch { /* ignore */ }
      return _params;
    }
  }
  return null;
}

export function clearDebriefParams(): void {
  _params = null;
  if (typeof window !== 'undefined') sessionStorage.removeItem(SESSION_KEY);
}
