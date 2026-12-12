import type { AppSettings, LocalisedText } from '../data/types';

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
