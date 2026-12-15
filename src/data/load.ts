import type { City, Location, Npc, Mission, Task, VocabItem, CatalogueTurnRow } from './types';
import cities from './cities.json';
import locations from './locations.json';
import npcs from './npcs.json';
import missions from './missions.json';
import vocab from './vocab.json';
import cafeTurns from './cafe-turns.json';
import bakeryTurns from './bakery-turns.json';
import spatiTurns from './spati-turns.json';

const allTurns = [...cafeTurns, ...bakeryTurns, ...spatiTurns];

export function getCities(): City[] {
  return cities as City[];
}

export function getLocations(): Location[] {
  return locations as Location[];
}

export function getNpcs(): Npc[] {
  return npcs as Npc[];
}

// Returns key phrases for each task (1-indexed), keyed by taskIndex.
// Used to build the keyPhrases string for the turn check.
export function getKeyPhrasesForTasks(missionId: string): Map<number, string[]> {
  const result = new Map<number, string[]>();
  for (const v of vocab) {
    if (v.missionId !== missionId || v.type !== 'key phrase' || v.forTask === null) continue;
    const taskIndex = v.forTask as number;
    if (!result.has(taskIndex)) result.set(taskIndex, []);
    result.get(taskIndex)!.push((v.text as { de?: string }).de ?? '');
  }
  return result;
}

export function getTurnsForMission(missionId: string): CatalogueTurnRow[] {
  return allTurns
    .filter(t => t.missionId === missionId)
    .sort((a, b) => a.turn - b.turn) as CatalogueTurnRow[];
}

export function getVocabString(missionId: string): string {
  return (vocab as Array<{ missionId: string; text: { de?: string; en?: string } }>)
    .filter(v => v.missionId === missionId)
    .map(v => `${v.text.de ?? ''} = ${v.text.en ?? ''}`)
    .filter(s => s !== ' = ')
    .join('\n');
}

export function getMissions(): Mission[] {
  const locationMap = new Map(locations.map(l => [l.id, l]));

  const vocabByMission = new Map<string, VocabItem[]>();
  for (const v of vocab) {
    if (!vocabByMission.has(v.missionId)) vocabByMission.set(v.missionId, []);
    vocabByMission.get(v.missionId)!.push(v.text as VocabItem);
  }

  return missions.map(m => {
    const turns = allTurns
      .filter(t => t.missionId === m.id)
      .sort((a, b) => a.turn - b.turn);

    // openingLine: first turn's NPC example (the NPC always opens, even if the learner leads)
    const openingLine = turns.length > 0 ? turns[0].npcSaysExample : '';

    // challenges: all non-empty challenge cells from the turn script
    const challenges = turns
      .map(t => t.challenge)
      .filter((c): c is string => Boolean(c && c.trim()));

    // tasks: assign stable IDs derived from mission id and position
    const tasks: Task[] = (m.tasks as Array<{ en: string; de: string }>).map((t, i) => ({
      id: `${m.id}-task-${i + 1}`,
      text: t,
    }));

    // vocab for this mission
    const missionVocab = vocabByMission.get(m.id) ?? [];

    // regionalisms: location's localExpressions + vocab rows whose note starts with "Local word"
    const loc = locationMap.get(m.locationId);
    const locationExpressions: string[] = (loc?.localExpressions as string[] | undefined) ?? [];
    const localVocabWords = vocab
      .filter(v => v.missionId === m.id && v.note.startsWith('Local word'))
      .map(v => (v.text as { de?: string; en?: string }).de ?? (v.text as { de?: string; en?: string }).en ?? '');
    const regionalisms = [...locationExpressions, ...localVocabWords];

    return {
      id: m.id,
      locationId: m.locationId,
      source: 'system' as const,
      title: m.title,
      emoji: m.emoji,
      openingLine,
      tasks,
      vocab: missionVocab,
      challenges,
      regionalisms,
    };
  });
}
