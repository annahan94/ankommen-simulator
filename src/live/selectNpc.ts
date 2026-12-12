import { getMissions, getNpcs } from '../data/load';
import type { Npc } from '../data/types';

// Browser-safe NPC pick — does not read from the filesystem (unlike buildNpcPrompt).
export function selectNpc(missionId: string, rng: () => number = Math.random): Npc {
  const missions = getMissions();
  const mission = missions.find(m => m.id === missionId);
  if (!mission) throw new Error(`Mission not found: ${missionId}`);

  const npcs = getNpcs();
  const locationNpcs = npcs.filter(n => n.locationId === mission.locationId);
  if (locationNpcs.length === 0) throw new Error(`No NPCs for location: ${mission.locationId}`);

  return locationNpcs[Math.floor(rng() * locationNpcs.length)];
}
