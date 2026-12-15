import type { DebriefParams } from '../gemini/client';

export type DebriefStore = {
  params: DebriefParams;
  completedTaskCount: number;
  totalTaskCount: number;
  locationId: string;
  locationDe: string;
  locationEn: string;
  missionTitleDe: string;
  missionTitleEn: string;
};

const SESSION_KEY = 'debrief-store';
let _store: DebriefStore | null = null;

export function setDebriefStore(store: DebriefStore): void {
  _store = store;
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(store));
  }
}

export function getDebriefStore(): DebriefStore | null {
  if (_store) return _store;
  if (typeof window !== 'undefined') {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      try { _store = JSON.parse(raw) as DebriefStore; } catch { /* ignore */ }
      return _store;
    }
  }
  return null;
}

export function clearDebriefStore(): void {
  _store = null;
  if (typeof window !== 'undefined') sessionStorage.removeItem(SESSION_KEY);
}

// Keep old key name in sync so tests that inject 'debrief-params' still work.
export function getDebriefParams(): DebriefStore['params'] | null {
  const store = getDebriefStore();
  if (store) return store.params;
  // Backwards-compat: read legacy key written by older tests.
  if (typeof window !== 'undefined') {
    const raw = sessionStorage.getItem('debrief-params');
    if (raw) {
      try {
        const params = JSON.parse(raw) as DebriefStore['params'];
        return params;
      } catch { /* ignore */ }
    }
  }
  return null;
}
