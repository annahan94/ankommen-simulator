import type { AppSettings, LanguageCode } from '../data/types';
import { getSettings } from './settings';

// Interface text in the translation language. MVP has English only; a new translation
// language adds a block here. (Moving every label here is in STATE-tech-ideas.md.)
const UI_TEXT = {
  en: {
    hintLabel: 'Suggestion',
    speechSilent: 'No audio recorded. Check the microphone and try again.',
    speechTooShort: 'Audio too short. Try speaking for longer.',
    speechInaudible: 'Inaudible. Try again, or move to a quieter area.',
    translationRetry: 'Translation failed. Tap to try again.',
    restartTitle: "Conversation can't continue",
    restartBody: "You'll need to start again from the beginning.",
    restart: 'Restart',
    cancelAndLeave: 'Cancel and leave',
  },
} satisfies Partial<Record<LanguageCode, Record<string, string>>>;

export type UiTextKey = keyof typeof UI_TEXT.en;

export function uiText(key: UiTextKey, settings: AppSettings = getSettings()): string {
  const table = (UI_TEXT as Partial<Record<LanguageCode, Record<UiTextKey, string>>>)[settings.translationLanguage];
  return table?.[key] ?? UI_TEXT.en[key];
}
