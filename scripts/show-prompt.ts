import { buildNpcPrompt, CHALLENGE_PROBABILITY } from '../src/live/buildNpcPrompt';

function mkRng(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const args = process.argv.slice(2);
const missionId = args.find(a => !a.startsWith('--'));
if (!missionId) {
  console.error('Usage: npm run show-prompt <missionId> [--seed N] [--check]');
  process.exit(1);
}

const seedArg = args.indexOf('--seed');
const seed = seedArg >= 0 ? parseInt(args[seedArg + 1], 10) : 1;
const checkMode = args.includes('--check');

if (checkMode) {
  let challengeCount = 0;
  for (let i = 0; i < 100; i++) {
    const { systemInstruction } = buildNpcPrompt(missionId);
    if (!systemInstruction.includes('In diesem Gespräch gibt es keine Komplikation')) {
      challengeCount++;
    }
  }
  console.log(`Challenge distribution over 100 runs: ${challengeCount}/100`);
  if (challengeCount < 60 || challengeCount > 80) {
    console.error(`FAIL: expected 60-80, got ${challengeCount}`);
    process.exit(1);
  }
  console.log('PASS');
} else {
  const rng = mkRng(seed);
  const { systemInstruction, languageReminder, npc } = buildNpcPrompt(missionId, rng);
  console.log('=== NPC SYSTEM INSTRUCTION ===');
  console.log(systemInstruction);
  console.log('\n=== LANGUAGE REMINDER ===');
  console.log(languageReminder);
  console.log(`\n=== META ===`);
  console.log(`NPC: ${npc.name} (${npc.role.en})`);
  console.log(`Challenge probability: ${CHALLENGE_PROBABILITY}`);
  console.log(`Challenge drawn: ${!systemInstruction.includes('In diesem Gespräch gibt es keine Komplikation')}`);
  console.log(`Seed: ${seed}`);
}
