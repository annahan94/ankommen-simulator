import type { AppSettings, LanguageCode, LearnerProfile, LocalisedText } from '../data/types';
import { getCities } from '../data/load';

const STORAGE_KEY_COMPLETE = 'welcomeComplete';
const STORAGE_KEY_SETTINGS = 'appSettings';
const STORAGE_KEY_PROFILE  = 'learnerProfile';

export function isWelcomeComplete(): boolean {
  try { return !!localStorage.getItem(STORAGE_KEY_COMPLETE); } catch { return false; }
}

export function saveWelcome(settings: AppSettings, profile: LearnerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY_COMPLETE, 'true');
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    if (profile.firstName) {
      localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(profile));
    }
  } catch { /* storage unavailable; not fatal */ }
}

export const defaultSettings: AppSettings = {
  learningLanguage: 'de',
  translationLanguage: 'en',
  cityId: 'berlin',
};

// The learner's settings as saved by welcome, or the defaults if welcome hasn't saved any
// (or is switched off). Read this, never defaultSettings, in screens and prompts.
export function getSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return defaultSettings;
    const saved = JSON.parse(raw) as Partial<AppSettings>;
    return {
      learningLanguage: saved.learningLanguage && LANGUAGE_NAMES[saved.learningLanguage] ? saved.learningLanguage : defaultSettings.learningLanguage,
      translationLanguage: saved.translationLanguage && LANGUAGE_NAMES[saved.translationLanguage] ? saved.translationLanguage : defaultSettings.translationLanguage,
      cityId: saved.cityId && getCities().some(c => c.id === saved.cityId) ? saved.cityId : defaultSettings.cityId,
    };
  } catch {
    return defaultSettings;
  }
}

// Welcome's choices, held in memory between its screens until welcome-03 saves them.
// Never put these in the web address: the first name must stay on the device.
export const welcomeDraft: { settings: AppSettings; profile: LearnerProfile } = {
  settings: { ...defaultSettings },
  profile: {},
};

// Whether the learner agreed to the data terms on the microphone screen (welcome-03 or its
// reuse before a conversation). The app's own record: the browser's mic permission is separate.
const STORAGE_KEY_TERMS = 'termsAgreed';

export function isTermsAgreed(): boolean {
  try { return !!localStorage.getItem(STORAGE_KEY_TERMS); } catch { return false; }
}

export function saveTermsAgreed(): void {
  try { localStorage.setItem(STORAGE_KEY_TERMS, 'true'); } catch { /* storage unavailable; not fatal */ }
}

// Returns the text for the given language role ('learning' or 'translation').
// Falls back to the other language if the requested one is missing.
export function getText(
  text: LocalisedText,
  settings: AppSettings,
  lang: 'learning' | 'translation' = 'learning',
): string {
  const primary = lang === 'learning' ? settings.learningLanguage : settings.translationLanguage;
  const fallback = lang === 'learning' ? settings.translationLanguage : settings.learningLanguage;
  return text[primary] ?? text[fallback] ?? '';
}

// Names used inside AI prompts, by language code. "en" is written in British English.
const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  de: 'German',
  en: 'British English',
};

// Speech-recognition language codes for Gemini Live's input transcription.
const SPEECH_CODES: Record<LanguageCode, string> = {
  de: 'de-DE',
  en: 'en-GB',
};

export function languageName(code: LanguageCode): string {
  return LANGUAGE_NAMES[code];
}

export function speechLanguageCode(code: LanguageCode): string {
  return SPEECH_CODES[code];
}

// The city's name for AI prompts, from the catalogue's Cities tab.
export function cityName(settings: AppSettings): string {
  const city = getCities().find(c => c.id === settings.cityId);
  return city ? getText(city.name, settings, 'learning') : settings.cityId;
}
