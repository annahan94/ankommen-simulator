import assert from 'node:assert/strict';
import { createTracker } from '../src/live/topicTracker';

const T = ['size', 'milk', 'temp', 'here'];

function play(turns: [string, string][], ch: { slot: string; text: string } | null = null) {
  const t = createTracker(T, 'du', ch);
  for (const [l, n] of turns) { t.note(); t.onLearner(l); t.onNpc(n); }
  return t;
}

// 1. "Was meinst du?" after the oat-milk complication must not tick off warm/cold
let t = play([
  ['Einen Cappuccino bitte.', 'Gerne. Welche Größe hättest du denn gerne?'],
  ['Welche Größen habt ihr?', 'Wir haben klein, mittel und groß. Welche darf es für dich sein?'],
  ['Mittel, bitte.', 'Passt. Welche Milch möchtest du dazu?'],
  ['Welche Milch habt ihr?', 'Wir haben normale Kuhmilch und Sojamilch, da die Hafermilch leider alle ist. Welche darf ich dir nehmen?'],
  ['Hafermilch bitte.', 'Tut mir leid, die Hafermilch ist leider aus. Ich kann dir aber Soja- oder Kuhmilch anbieten. Was meinst du?'],
  ['Nein, danke.', 'Ich meinte damit, ob dein Cappuccino mit Soja- oder Kuhmilch sein soll?'],
], { slot: 'milk', text: 'x' });
assert.match(t.note()!, /frage nach dem nächsten offenen Thema: warm oder kalt/);

// 2. Topics the learner names are not asked again
t = play([['Einen großen Latte mit Hafermilch bitte.', 'Alles klar. Möchtest du den warm oder kalt?']]);
assert.match(t.note()!, /nächsten offenen Thema: hier oder zum Mitnehmen/);

// 3. Asking back keeps the topic open, even if the barista moves on too early
t = play([
  ['Einen Latte, bitte.', 'Welche Größe darf es sein?'],
  ['Welche Größen habt ihr?', 'Klein, mittel und groß. Welche Milch möchtest du dazu?'],
]);
assert.match(t.note()!, /nächsten offenen Thema: Größe/);

// 4. No note once payment has been asked
t = play([
  ['Einen großen Latte mit Hafermilch bitte.', 'Warm oder kalt?'],
  ['Warm, bitte.', 'Hier oder zum Mitnehmen?'],
  ['Für hier, bitte.', 'Vier Euro fünfzig. Wie möchtest du bezahlen?'],
]);
assert.equal(t.note(), null);

console.log('tracker: all 4 checks passed');
