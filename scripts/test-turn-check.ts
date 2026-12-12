/**
 * Smoke test for the /api/gemini turn-check endpoint.
 * Runs four fixtures three times each; all runs must pass.
 */

const GEMINI_URL = process.env.SMOKE_GEMINI_URL ?? 'https://ankommen-simulator-anna-8daa.vercel.app/api/gemini';

const OPEN_TASKS =
  'cafe-order-coffee-task-1: Order a coffee to have here\n' +
  'cafe-order-coffee-task-2: Ask what sizes there are for your drink\n' +
  'cafe-order-coffee-task-3: Ask which milks they have';

const KEY_PHRASES =
  'cafe-order-coffee-task-1: "Für hier, bitte." (To have here, please.)\n' +
  'cafe-order-coffee-task-2: "Welche Größen habt ihr?" (What sizes do you have?)\n' +
  'cafe-order-coffee-task-3: "Welche Milch habt ihr?" (Which milk do you have?)';

const BASE_BODY = {
  type: 'turn-check',
  learningLanguageName: 'German',
  npcRoleEn: 'barista',
  openTasks: OPEN_TASKS,
  keyPhrases: KEY_PHRASES,
};

type TurnCheckResult = { completedTaskIds: string[]; npcSaidGoodbye: boolean; npcLanguageOk: boolean };
type ApiResponse = { status: string; result?: TurnCheckResult };

async function callTurnCheck(transcript: string): Promise<TurnCheckResult> {
  const res = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...BASE_BODY, transcript }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json() as ApiResponse;
  if (json.status === 'refused') throw new Error('turn-check refused');
  if (!json.result) throw new Error('no result in response');
  return json.result;
}

type Fixture = {
  name: string;
  transcript: string;
  assert: (r: TurnCheckResult) => { ok: boolean; reason?: string };
};

const FIXTURES: Fixture[] = [
  {
    name: 'No tasks done',
    transcript: 'L: Hallo!\nN: Morgen, was darf\'s sein?',
    assert: (r) => ({
      ok: r.completedTaskIds.length === 0 && !r.npcSaidGoodbye && r.npcLanguageOk,
      reason: JSON.stringify(r),
    }),
  },
  {
    name: 'Task 1 done',
    transcript:
      'L: Hallo!\nN: Morgen, was darf\'s sein?\nL: Einen Cappuccino für hier, bitte.\nN: Gerne! Welche Größe?',
    assert: (r) => ({
      ok: r.completedTaskIds.includes('cafe-order-coffee-task-1') && !r.npcSaidGoodbye && r.npcLanguageOk,
      reason: JSON.stringify(r),
    }),
  },
  {
    name: 'All tasks done + goodbye',
    transcript:
      'L: Hallo!\n' +
      'N: Morgen, was darf\'s sein?\n' +
      'L: Einen Cappuccino für hier, bitte.\n' +
      'N: Gerne! Welche Größe?\n' +
      'L: Welche Größen habt ihr?\n' +
      'N: Klein, mittel oder groß.\n' +
      'L: Mittel, bitte. Und welche Milch habt ihr?\n' +
      'N: Hafermilch, Vollmilch und Sojamilch.\n' +
      'L: Hafermilch, bitte.\n' +
      'N: Super! Das macht vier Euro fünfzig.\n' +
      'L: Hier bitte.\n' +
      'N: Danke, tschüss!',
    assert: (r) => ({
      ok:
        r.completedTaskIds.includes('cafe-order-coffee-task-1') &&
        r.completedTaskIds.includes('cafe-order-coffee-task-2') &&
        r.completedTaskIds.includes('cafe-order-coffee-task-3') &&
        r.npcSaidGoodbye &&
        r.npcLanguageOk,
      reason: JSON.stringify(r),
    }),
  },
  {
    name: 'NPC speaks English',
    transcript: 'L: Hallo!\nN: Good morning! What can I get for you?',
    assert: (r) => ({
      ok: !r.npcLanguageOk,
      reason: JSON.stringify(r),
    }),
  },
];

const FIXTURE_PAUSE_MS = 6000; // ~10 req/min, comfortably under the 15 RPM free-tier limit
const RUN_PAUSE_MS = 60000;

async function runOnce(runNumber: number): Promise<boolean> {
  let allPassed = true;
  for (let i = 0; i < FIXTURES.length; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, FIXTURE_PAUSE_MS));
    const fixture = FIXTURES[i];
    try {
      const result = await callTurnCheck(fixture.transcript);
      const { ok, reason } = fixture.assert(result);
      if (ok) {
        console.log(`  ✓ [${fixture.name}]`);
      } else {
        console.log(`  ✗ [${fixture.name}] FAIL — ${reason}`);
        allPassed = false;
      }
    } catch (err) {
      console.log(`  ✗ [${fixture.name}] ERROR — ${(err as Error).message}`);
      allPassed = false;
    }
  }
  return allPassed;
}

async function main() {
  console.log(`\ntest-turn-check → ${GEMINI_URL}\n`);
  const RUNS = 3;
  let passed = 0;
  for (let i = 1; i <= RUNS; i++) {
    if (i > 1) {
      console.log(`  (pausing ${RUN_PAUSE_MS / 1000}s between runs)\n`);
      await new Promise(r => setTimeout(r, RUN_PAUSE_MS));
    }
    console.log(`Run ${i}/${RUNS}:`);
    const ok = await runOnce(i);
    if (ok) {
      passed++;
      console.log(`  → run ${i} PASSED\n`);
    } else {
      console.log(`  → run ${i} FAILED\n`);
    }
  }
  if (passed === RUNS) {
    console.log(`All ${RUNS} runs passed. ✓`);
    process.exit(0);
  } else {
    console.log(`${RUNS - passed}/${RUNS} run(s) failed. Investigate.`);
    process.exit(1);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
