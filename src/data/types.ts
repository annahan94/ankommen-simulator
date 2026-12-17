// Runtime types — from the spec's Data models section.
// Raw catalogue JSON shapes are at the bottom.

export type LanguageCode = "de" | "en";
export type CityId = "berlin";

export type LocalisedText = Partial<Record<LanguageCode, string>>;

export type City = {
  id: CityId;
  name: LocalisedText;
  symbol?: string;                   // shown in a circle next to the city name in welcome
  country: string;
  learningLanguage: LanguageCode;
  neighbourhoodTerm: string;
  version?: string;                  // "MVP" rows are selectable in welcome; later rows show "coming soon"
};

export type AppSettings = {
  learningLanguage: LanguageCode;
  translationLanguage: LanguageCode;
  cityId: CityId;
};

export type LearnerProfile = {
  firstName?: string;
};

export type Location = {
  id: string;
  cityId: CityId;
  name: LocalisedText;
  article?: "der" | "die" | "das";
  register: "du" | "Sie";
  placePhrase?: string;
  localExpressions: string[];
  onMap: boolean;
  emoji: string | null;
  locked: boolean;
  unlockConditions?: string;
};

export type Npc = {
  id: string;
  locationId: string;
  name: string;
  role: LocalisedText;
  voice: string;
  gender?: 'male' | 'female';
  persona?: string;
};

export type Task = {
  id: string;
  text: LocalisedText;
};

// Nouns may carry a plural from the catalogue's Plural columns (step 4.6); never derived in code.
export type VocabItem = LocalisedText & { plural?: LocalisedText };

export type Mission = {
  id: string;
  locationId: string;
  source: "system" | "user";
  title: LocalisedText;
  emoji: string;
  openingLine: string;
  tasks: Task[];
  vocab: VocabItem[];
  challenges: string[];
  regionalisms: string[];
};

export type Turn = {
  id: string;
  speaker: "learner" | "npc";
  text: string;
  translation?: string;
};

// Turn-check response from Gemini Flash
export type TurnCheckResult = {
  completedTaskIds: string[];
  npcSaidGoodbye: boolean;
  npcLanguageOk: boolean;
};

export type DebriefTip = {
  youSaid: string;
  suggestion: string;
  why: string;
  recastByNpc: boolean;
};

export type DebriefResult = {
  tips: DebriefTip[];
  compliment: { youSaid: string; why: string };
  challenge: string | null;
  wordsPractised: Array<{ learning: string; translation: string }>;
};

// --- Raw catalogue JSON shapes (one per catalogue tab) ---

export type CatalogueCityRow = {
  id: string;
  name: LocalisedText;
  country: string;
  learningLanguage: string;
  neighbourhoodTerm: string | null;
  version: string;
};

export type CatalogueLocationRow = {
  id: string;
  cityId: string;
  name: LocalisedText;
  version: string;
  locked: boolean;
  register: string;
  placePhrase: string | null;
  article: string | null;
  localExpressions: string[];
  onMap: boolean;
  emoji: string | null;
};

export type CatalogueNpcRow = {
  id: string;
  locationId: string;
  name: string;
  role: LocalisedText;
  voice: string;
  gender?: 'male' | 'female';
};

export type CatalogueMissionTaskText = {
  en: string;
  de: string;
};

export type CatalogueMissionRow = {
  id: string;
  locationId: string;
  title: LocalisedText;
  emoji: string;
  tasks: CatalogueMissionTaskText[];
  status: string;
};

export type CatalogueVocabRow = {
  missionId: string;
  index: number;
  type: "noun" | "verb" | "expression" | "key phrase";
  forTask: number | null;
  text: LocalisedText;
  note: string;
};

export type CatalogueTurnRow = {
  missionId: string;
  turn: number;
  slot: string;
  ledBy: "npc" | "learner";
  condition: string;
  challenge: string;
  npcSaysExample: string;
  learnerMightSayExample: string;
};
