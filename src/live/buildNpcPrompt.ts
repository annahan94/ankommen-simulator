import type { Npc, AppSettings } from '../data/types';
import { getMissions, getNpcs, getLocations, getCities, getTurnsForMission } from '../data/load';
import type { Challenge } from './topicTracker';
import topicsRaw from '../data/topics.de.json';
import * as fs from 'fs';
import * as path from 'path';

export const CHALLENGE_PROBABILITY = 0.7;

type BuiltPrompt = {
  systemInstruction: string;
  languageReminder: string;
  cutNote: string; // sent with the learner's next line after a reply is cut off; {heard} is replaced
  openingLine: string;
  npc: Npc;
  topics: string[];
  register: string;
  challenge: Challenge;
  challengeText: string | null;
};

// Maps turn-slot lowercase → tracker key (only slots covered by topics.de.json,
// plus 'payment' which tracks the challenge but is excluded from required topics).
const SLOT_TO_TRACKER_KEY: Record<string, string> = {
  'size': 'size',
  'milk': 'milk',
  'hot or iced': 'temp',
  'here or takeaway': 'here',
  'payment': 'payment',
};

const SLOT_NAME_DE: Record<string, string> = {
  'size': 'Größe',
  'milk': 'Milch',
  'hot or iced': 'Temperatur (warm oder kalt)',
  'here or takeaway': 'Mitnahme (hier oder zum Mitnehmen)',
  'filling': 'Füllung',
  'bread type': 'Brotsorte',
  'quantity': 'Anzahl',
  'payment': 'Zahlung',
  'goodbye': 'Verabschiedung',
};

function buildRequiredTopics(missionId: string): string {
  const turns = getTurnsForMission(missionId);
  const excluded = new Set(['order', 'payment', 'goodbye', 'close']);
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const t of turns) {
    if (t.ledBy === 'npc' && !excluded.has(t.slot.toLowerCase()) && !seen.has(t.slot.toLowerCase())) {
      seen.add(t.slot.toLowerCase());
      const nameDe = SLOT_NAME_DE[t.slot.toLowerCase()] ?? t.slot;
      topics.push(nameDe);
    }
  }
  return topics.map((topic, i) => `${i + 1}. ${topic}`).join('\n');
}

function buildExampleFlow(missionId: string): string {
  const turns = getTurnsForMission(missionId);
  return turns.map(t => {
    let npcLine = `Du: ${t.npcSaysExample}`;
    if (t.condition) npcLine += ` (Hinweis, auf Englisch: ${t.condition})`;
    return `${npcLine}\nGast: ${t.learnerMightSayExample}`;
  }).join('\n');
}

export function buildNpcPrompt(
  missionId: string,
  rng: () => number = Math.random,
  settings?: AppSettings,
): BuiltPrompt {
  const missions = getMissions();
  const mission = missions.find(m => m.id === missionId);
  if (!mission) throw new Error(`Mission not found: ${missionId}`);

  const locations = getLocations();
  const location = locations.find(l => l.id === mission.locationId);
  if (!location) throw new Error(`Location not found: ${mission.locationId}`);

  const cities = getCities();
  const cityId = settings?.cityId ?? 'berlin';
  const city = cities.find(c => c.id === cityId);
  if (!city) throw new Error(`City not found: ${cityId}`);

  const allNpcs = getNpcs();
  const locationNpcs = allNpcs.filter(n => n.locationId === mission.locationId);
  if (locationNpcs.length === 0) throw new Error(`No NPCs for location: ${mission.locationId}`);

  const npc = locationNpcs[Math.floor(rng() * locationNpcs.length)];

  const drawChallenge = mission.challenges.length > 0 && rng() < CHALLENGE_PROBABILITY;
  let challengeLine: string;
  let drawnChallenge: Challenge = null;
  let drawnChallengeText: string | null = null;
  if (drawChallenge) {
    const challengeText = mission.challenges[Math.floor(rng() * mission.challenges.length)];
    drawnChallengeText = challengeText;
    challengeLine = `An einer passenden Stelle in diesem Gespräch baust du genau eine Komplikation ein (Beschreibung auf Englisch): ${challengeText}. Sie darf das Anliegen deines Gegenübers nicht unmöglich machen. Biete eine vernünftige Alternative an.`;
    // Find the turn slot associated with this challenge text
    const turns = getTurnsForMission(missionId);
    const challengeTurn = turns.find(t => t.challenge === challengeText);
    if (challengeTurn) {
      const trackerKey = SLOT_TO_TRACKER_KEY[challengeTurn.slot.toLowerCase()];
      if (trackerKey) drawnChallenge = { slot: trackerKey, text: challengeText };
    }
  } else {
    challengeLine = `In diesem Gespräch gibt es keine Komplikation. Erfinde keine.`;
  }

  const lang = settings?.learningLanguage ?? 'de';
  const templatePath = path.join(__dirname, '..', 'prompts', `npc.${lang}.txt`);
  const raw = fs.readFileSync(templatePath, 'utf-8');
  const separatorIdx = raw.lastIndexOf('\n---\n');
  const templateText = separatorIdx >= 0 ? raw.slice(0, separatorIdx) : raw;
  const languageReminder = separatorIdx >= 0 ? raw.slice(separatorIdx + 5).trim() : '';
  const cutNote = fs.readFileSync(path.join(__dirname, '..', 'prompts', `cut-note.${lang}.txt`), 'utf-8').trim();

  const cityName = city.name.de ?? city.name.en ?? cityId;
  const tasksLearning = mission.tasks.map(t => t.text.de ?? t.text.en ?? '').join('; ');
  const regionalisms = mission.regionalisms.join(', ');

  const replacements: Record<string, string> = {
    npc_name: npc.name,
    npc_role_learning: npc.role.de ?? npc.role.en ?? '',
    location_phrase: location.placePhrase ?? '',
    city: cityName,
    persona: npc.persona ?? npc.role.en ?? '',
    du_or_Sie: location.register,
    regionalisms,
    opening_line: mission.openingLine,
    example_flow: buildExampleFlow(missionId),
    required_topics: buildRequiredTopics(missionId),
    gender_line: (() => {
      if (npc.gender !== 'female') return '';
      const roleDe = npc.role.de ?? npc.role.en ?? '';
      const roleWord = roleDe.split(' ').pop() ?? '';
      // If the role word already encodes feminine gender (e.g. Verkäuferin, Kassiererin),
      // no override is needed — the word form does the work.
      if (/in$/i.test(roleWord)) return '';
      return `Du bist eine Frau. Sprich von dir selbst immer als „${roleDe}" — niemals mit „der" davor.`;
    })(),
    tasks_learning: tasksLearning,
    challenge_line: challengeLine,
  };

  let prompt = templateText.replace('{level_line}\n', '');
  if (!replacements.gender_line) prompt = prompt.replace('{gender_line}\n', '');
  for (const [key, value] of Object.entries(replacements)) {
    prompt = prompt.replaceAll(`{${key}}`, value);
  }

  const unfilled = prompt.match(/\{[a-z_]+\}/);
  if (unfilled) throw new Error(`Unfilled placeholder in NPC prompt: ${unfilled[0]}`);

  // Derive ordered topic keys for this mission from NPC-led turns that map to a tracker key
  const missionTurns = getTurnsForMission(missionId);
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const t of missionTurns) {
    if (t.ledBy === 'npc') {
      const key = SLOT_TO_TRACKER_KEY[t.slot.toLowerCase()];
      if (key && !seen.has(key) && key in topicsRaw) {
        seen.add(key);
        topics.push(key);
      }
    }
  }

  return {
    systemInstruction: prompt,
    languageReminder,
    cutNote,
    openingLine: mission.openingLine,
    npc,
    topics,
    register: location.register,
    challenge: drawnChallenge,
    challengeText: drawnChallengeText,
  };
}
