// Unit test for missionState: ticked tasks never untick, refused check changes nothing.
import { createMissionState, applyTurnCheck } from '../src/state/missionState';

let pass = 0;
let fail = 0;

function assert(condition: boolean, label: string) {
  if (condition) {
    console.log(`  PASS  ${label}`);
    pass++;
  } else {
    console.error(`  FAIL  ${label}`);
    fail++;
  }
}

// --- Test 1: tasks are marked complete on a turn-check result ---
{
  const state = createMissionState();
  applyTurnCheck(state, {
    completedTaskIds: ['cafe-order-coffee-task-1'],
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  });
  assert(state.completedTaskIds.has('cafe-order-coffee-task-1'), 'task-1 marked complete');
  assert(!state.completedTaskIds.has('cafe-order-coffee-task-2'), 'task-2 still open');
  assert(!state.npcSaidGoodbye, 'npcSaidGoodbye false');
  assert(state.npcLanguageOk, 'npcLanguageOk true');
}

// --- Test 2: ticks never go backwards ---
{
  const state = createMissionState();
  applyTurnCheck(state, {
    completedTaskIds: ['cafe-order-coffee-task-1', 'cafe-order-coffee-task-2'],
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  });
  // A later check that returns no completed tasks must not untick what's already done
  applyTurnCheck(state, {
    completedTaskIds: [],
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  });
  assert(state.completedTaskIds.has('cafe-order-coffee-task-1'), 'task-1 still ticked after empty result');
  assert(state.completedTaskIds.has('cafe-order-coffee-task-2'), 'task-2 still ticked after empty result');
}

// --- Test 3: refused check (null) changes nothing — caller must guard ---
{
  const state = createMissionState();
  applyTurnCheck(state, {
    completedTaskIds: ['cafe-order-coffee-task-1'],
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  });
  // Simulate refusal: caller skips applyTurnCheck when result is null
  const result = null; // simulates checkTurn returning null
  if (result) applyTurnCheck(state, result);
  assert(state.completedTaskIds.has('cafe-order-coffee-task-1'), 'task-1 unchanged after refusal');
  assert(state.completedTaskIds.size === 1, 'no phantom tasks added');
  assert(!state.npcSaidGoodbye, 'npcSaidGoodbye unchanged');
}

// --- Test 4: npcSaidGoodbye latches true and stays true ---
{
  const state = createMissionState();
  applyTurnCheck(state, {
    completedTaskIds: [],
    npcSaidGoodbye: true,
    npcLanguageOk: true,
  });
  assert(state.npcSaidGoodbye, 'npcSaidGoodbye latches true');
  applyTurnCheck(state, {
    completedTaskIds: [],
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  });
  assert(state.npcSaidGoodbye, 'npcSaidGoodbye stays true after later false');
}

// --- Test 5: npcLanguageOk latches false and stays false ---
{
  const state = createMissionState();
  applyTurnCheck(state, {
    completedTaskIds: [],
    npcSaidGoodbye: false,
    npcLanguageOk: false,
  });
  assert(!state.npcLanguageOk, 'npcLanguageOk latches false');
  applyTurnCheck(state, {
    completedTaskIds: [],
    npcSaidGoodbye: false,
    npcLanguageOk: true,
  });
  assert(!state.npcLanguageOk, 'npcLanguageOk stays false after later true');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
