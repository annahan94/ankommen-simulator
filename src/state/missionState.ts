import type { TurnCheckResult } from '../data/types';

export type MissionState = {
  completedTaskIds: Set<string>;
  npcSaidGoodbye: boolean;
  npcLanguageOk: boolean;
};

export function createMissionState(): MissionState {
  return {
    completedTaskIds: new Set<string>(),
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  };
}

// Apply a turn-check result — ticks never go backwards.
export function applyTurnCheck(state: MissionState, result: TurnCheckResult): void {
  for (const id of result.completedTaskIds) {
    state.completedTaskIds.add(id);
  }
  if (result.npcSaidGoodbye) state.npcSaidGoodbye = true;
  if (!result.npcLanguageOk) state.npcLanguageOk = false;
}
