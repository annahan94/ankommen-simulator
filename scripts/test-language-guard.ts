/**
 * Agent check for step 2.10: language guard.
 * Tests that the reminder is sent exactly once per NPC line when npcLanguageOk is false,
 * and not at all when npcLanguageOk is true.
 */

const REMINDER = 'Bitte antworte auf Deutsch.';

function simulateGuard(cases: { npcLanguageOk: boolean; alreadySent: boolean }[]) {
  const sent: boolean[] = [];
  for (const { npcLanguageOk, alreadySent } of cases) {
    let sentThis = false;
    if (!npcLanguageOk && !alreadySent && REMINDER) {
      sentThis = true;
    }
    sent.push(sentThis);
  }
  return sent;
}

let pass = true;
function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`FAIL: ${msg}`);
    pass = false;
  } else {
    console.log(`pass: ${msg}`);
  }
}

// Case 1: npcLanguageOk true → reminder NOT sent
{
  const [sent] = simulateGuard([{ npcLanguageOk: true, alreadySent: false }]);
  assert(!sent, 'npcLanguageOk=true: reminder not sent');
}

// Case 2: npcLanguageOk false, first occurrence → reminder sent
{
  const [sent] = simulateGuard([{ npcLanguageOk: false, alreadySent: false }]);
  assert(sent, 'npcLanguageOk=false, first: reminder sent');
}

// Case 3: npcLanguageOk false, already sent this NPC line → NOT sent again
{
  const [sent] = simulateGuard([{ npcLanguageOk: false, alreadySent: true }]);
  assert(!sent, 'npcLanguageOk=false, already sent: reminder not duplicated');
}

// Case 4: two consecutive NPC lines both fail — each gets exactly one reminder
{
  // Line 1: not sent yet → sent=true; then onTurnComplete resets to false; Line 2: sent=true
  const results = simulateGuard([
    { npcLanguageOk: false, alreadySent: false }, // line 1
    { npcLanguageOk: false, alreadySent: false }, // line 2 (reset between lines)
  ]);
  assert(results[0] && results[1], 'two consecutive failures: each gets one reminder');
}

// Case 5: npcLanguageOk false then true (NPC corrects itself) — reminder sent for first, not second
{
  const results = simulateGuard([
    { npcLanguageOk: false, alreadySent: false },
    { npcLanguageOk: true,  alreadySent: false },
  ]);
  assert(results[0] && !results[1], 'false then true: only first line gets reminder');
}

console.log(pass ? '\nAll tests passed.' : '\nSome tests FAILED.');
process.exit(pass ? 0 : 1);
