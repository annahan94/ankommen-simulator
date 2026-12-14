import { computeBadge } from '../src/state/missionState';

let pass = 0;
let fail = 0;
function assert(label: string, cond: boolean) {
  if (cond) { console.log(`  ✓ ${label}`); pass++; }
  else { console.error(`  ✗ ${label}`); fail++; }
}

console.log('computeBadge tests');

// Count mode
const b1 = computeBadge(3, 0, false);
assert('kind=count when showTick=false', b1.kind === 'count');
assert('count=3 when none done', b1.kind === 'count' && b1.count === 3);

const b2 = computeBadge(3, 1, false);
assert('count=2 after one done', b2.kind === 'count' && b2.count === 2);

const b3 = computeBadge(3, 3, false);
assert('count=0 when all done', b3.kind === 'count' && b3.count === 0);

// Tick mode overrides count
const b4 = computeBadge(3, 1, true);
assert('kind=tick when showTick=true', b4.kind === 'tick');

const b5 = computeBadge(3, 0, true);
assert('kind=tick even with 0 completed', b5.kind === 'tick');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
