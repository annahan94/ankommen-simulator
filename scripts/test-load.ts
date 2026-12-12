import assert from 'node:assert/strict';
import { getMissions } from '../src/data/load';
import { getText, defaultSettings } from '../src/state/settings';

const missions = getMissions();

// 1. cafe-order-coffee openingLine is the barista's first line
const orderCoffee = missions.find(m => m.id === 'cafe-order-coffee');
assert.ok(orderCoffee, 'cafe-order-coffee mission not found');
assert.strictEqual(
  orderCoffee.openingLine,
  "Morgen, was darf's sein?",
  'openingLine should be turn 1 npcSaysExample',
);

// 2. cafe-order-coffee has two challenges (turns 5 and 8 have challenge text)
assert.strictEqual(
  orderCoffee.challenges.length,
  2,
  `cafe-order-coffee should have 2 challenges, got ${orderCoffee.challenges.length}`,
);

// 3. getText returns the correct string for learning and translation languages
const loc: { de?: string; en?: string } = { de: 'Bäckerei', en: 'Bakery' };
assert.strictEqual(getText(loc, defaultSettings, 'learning'), 'Bäckerei');
assert.strictEqual(getText(loc, defaultSettings, 'translation'), 'Bakery');

// switching learningLanguage flips the result
const flipped = { ...defaultSettings, learningLanguage: 'en' as const, translationLanguage: 'de' as const };
assert.strictEqual(getText(loc, flipped, 'learning'), 'Bakery');
assert.strictEqual(getText(loc, flipped, 'translation'), 'Bäckerei');

console.log('all unit tests passed');
