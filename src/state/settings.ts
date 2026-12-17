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
