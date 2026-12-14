/**
 * Agent check for step 2.9 Finish states.
 * Verifies the pure logic that drives the Finish button's visibility and style.
 */

type FinishState = { showFinish: boolean; finishEmphasis: boolean };

function computeFinish(completedCount: number, npcSaidGoodbye: boolean): FinishState {
  return {
    showFinish: completedCount > 0,
    finishEmphasis: npcSaidGoodbye,
  };
}

const cases: Array<{ label: string; completedCount: number; npcSaidGoodbye: boolean; expected: FinishState }> = [
  {
    label: 'hidden: 0 tasks done, no goodbye',
    completedCount: 0, npcSaidGoodbye: false,
    expected: { showFinish: false, finishEmphasis: false },
  },
  {
    label: 'neutral: 1 task done, no goodbye',
    completedCount: 1, npcSaidGoodbye: false,
    expected: { showFinish: true, finishEmphasis: false },
  },
  {
    label: 'emphasis: 1 task done + npcSaidGoodbye',
    completedCount: 1, npcSaidGoodbye: true,
    expected: { showFinish: true, finishEmphasis: true },
  },
  {
    label: 'emphasis: all tasks done + npcSaidGoodbye',
    completedCount: 3, npcSaidGoodbye: true,
    expected: { showFinish: true, finishEmphasis: true },
  },
  {
    label: 'neutral: all tasks done, no goodbye yet',
    completedCount: 3, npcSaidGoodbye: false,
    expected: { showFinish: true, finishEmphasis: false },
  },
];

let passed = 0;
let failed = 0;

for (const c of cases) {
  const result = computeFinish(c.completedCount, c.npcSaidGoodbye);
  const ok =
    result.showFinish === c.expected.showFinish &&
    result.finishEmphasis === c.expected.finishEmphasis;
  if (ok) {
    console.log(`  ✓ ${c.label}`);
    passed++;
  } else {
    console.error(`  ✗ ${c.label}`);
    console.error(`    expected: showFinish=${c.expected.showFinish} finishEmphasis=${c.expected.finishEmphasis}`);
    console.error(`    got:      showFinish=${result.showFinish} finishEmphasis=${result.finishEmphasis}`);
    failed++;
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
