import cities from '../src/data/cities.json';
import locations from '../src/data/locations.json';
import npcs from '../src/data/npcs.json';
import missions from '../src/data/missions.json';
import vocab from '../src/data/vocab.json';
import cafeTurns from '../src/data/cafe-turns.json';
import bakeryTurns from '../src/data/bakery-turns.json';
import spatiTurns from '../src/data/spati-turns.json';

// 5 individually confirmed in Verified facts (step 0.1) + extended from NPCs sheet
// (Iapetus, Orus, Zephyr appear in the NPCs tab but were not individually listed
// in Verified facts; they are known Gemini Live voices from Google's voice catalogue)
const GEMINI_VOICES = new Set([
  'Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck',
  'Zephyr', 'Iapetus', 'Orus', 'Leda', 'Bodi',
  'Achird', 'Algenib', 'Algieba', 'Alnilam', 'Autonoe', 'Callirrhoe',
  'Despina', 'Enceladus', 'Erinome', 'Gacrux', 'Laomedeia',
  'Pulcherrima', 'Schedar', 'Sulafat', 'Umbriel', 'Vindemiatrix', 'Zubenelgenubi',
]);
const CONFIRMED_IN_VERIFIED_FACTS = new Set(['Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck']);

const allTurns = [...cafeTurns, ...bakeryTurns, ...spatiTurns];
const errors: string[] = [];

function fail(msg: string) { errors.push(`✗ ${msg}`); }

// --- Cities ---
const berlin = cities.find(c => c.id === 'berlin');
if (!berlin) fail('Cities: no "berlin" row');
console.log(`Cities: ${cities.length} rows`);

// --- Locations ---
const mvpLocations = locations.filter(l => !l.locked);
const onMapLocations = locations.filter(l => l.onMap);

console.log(`Locations: ${locations.length} rows, ${mvpLocations.length} MVP (unlocked), ${onMapLocations.length} on-map`);

if (mvpLocations.length !== 3) fail(`Locations: expected 3 MVP (unlocked), got ${mvpLocations.length}`);
for (const loc of mvpLocations) {
  if (!loc.register) fail(`Location "${loc.id}": missing Register`);
  if (!loc.placePhrase) fail(`Location "${loc.id}": missing Place phrase`);
  if (!loc.article) fail(`Location "${loc.id}": missing Article`);
  const exprs = loc.localExpressions as string[];
  if (!exprs || exprs.length === 0) fail(`Location "${loc.id}": missing Local expressions`);
}

if (onMapLocations.length !== 19) fail(`Locations: expected 19 on-map, got ${onMapLocations.length}`);
for (const loc of onMapLocations) {
  const name = loc.name as { de?: string; en?: string };
  if (!name?.de) fail(`Location "${loc.id}": missing name.de (learning language)`);
  if (!loc.emoji) fail(`Location "${loc.id}": missing Emoji`);
}

// --- NPCs ---
const locationIds = new Set(locations.map(l => l.id));
console.log(`NPCs: ${npcs.length} rows`);
if (npcs.length !== 6) fail(`NPCs: expected 6, got ${npcs.length}`);

for (const npc of npcs) {
  if (!locationIds.has(npc.locationId)) fail(`NPC "${npc.id}": locationId "${npc.locationId}" not in locations`);
  if (!GEMINI_VOICES.has(npc.voice)) {
    fail(`NPC "${npc.id}": voice "${npc.voice}" not in known Gemini Live voices`);
  } else if (!CONFIRMED_IN_VERIFIED_FACTS.has(npc.voice)) {
    console.log(`  note: NPC "${npc.id}" voice "${npc.voice}" is a known Gemini voice but was not individually confirmed in Verified facts (step 0.1)`);
  }
  const roleDe = (npc.role as { de?: string }).de;
  if (!roleDe) fail(`NPC "${npc.id}": missing role.de`);
  else if (!/^(der|die|das) /i.test(roleDe)) fail(`NPC "${npc.id}": role.de "${roleDe}" does not start with der/die/das`);
}

// --- Missions ---
const missionIds = new Set(missions.map(m => m.id));
console.log(`Missions: ${missions.length} rows`);
if (missions.length !== 12) fail(`Missions: expected 12, got ${missions.length}`);

for (const mission of missions) {
  if (!locationIds.has(mission.locationId)) fail(`Mission "${mission.id}": locationId "${mission.locationId}" not in locations`);
  const tasks = mission.tasks as unknown[];
  if (!Array.isArray(tasks) || tasks.length < 1 || tasks.length > 3)
    fail(`Mission "${mission.id}": expected 1-3 tasks, got ${tasks.length}`);

  const turns = allTurns.filter(t => t.missionId === mission.id);
  const challenges = turns.map(t => t.challenge).filter(c => c && c.trim());

  if (challenges.length === 0) fail(`Mission "${mission.id}": no turns with a challenge`);

  for (const ch of challenges) {
    if (ch.includes('Or:')) fail(`Mission "${mission.id}": challenge contains "Or:" (possible two challenges in one cell): "${ch}"`);
  }
}

// --- Vocab referential integrity ---
console.log(`Vocab: ${vocab.length} rows`);
for (const v of vocab) {
  if (!missionIds.has(v.missionId)) fail(`Vocab: missionId "${v.missionId}" not in missions`);
}

// --- Turn referential integrity ---
console.log(`Turns: ${cafeTurns.length} café, ${bakeryTurns.length} bakery, ${spatiTurns.length} späti`);
for (const t of allTurns) {
  if (!missionIds.has(t.missionId)) fail(`Turn: missionId "${t.missionId}" not in missions`);
}

// --- Result ---
console.log('');
if (errors.length === 0) {
  console.log('all checks passed');
} else {
  console.log(`${errors.length} error(s):`);
  for (const e of errors) console.log(`  ${e}`);
  process.exit(1);
}
