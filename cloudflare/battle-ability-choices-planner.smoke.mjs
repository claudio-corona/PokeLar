import assert from 'node:assert/strict';
import {
  buildAbilityChoices,
  getActiveInheritedAbilities,
} from './battle-ability-choices-planner.ts';

const NOW = 1_700_000_000;

// 1. Inactive or fainted returns {}
assert.deepEqual(
  buildAbilityChoices({
    state: { round: 1 },
    participant: { key: 'p1', name: 'Aegislash', active: false, team: 'A', pokemonId: 1 },
    pokemon: { dexNumber: '#681', hpCurrent: 10, hpMax: 10, abilities: ['stance-change'] },
    nowUnixSeconds: NOW,
  }),
  {},
);
assert.deepEqual(
  buildAbilityChoices({
    state: { round: 1 },
    participant: { key: 'p1', name: 'Aegislash', active: true, team: 'A', pokemonId: 1 },
    pokemon: { dexNumber: '#681', hpCurrent: 0, hpMax: 10, abilities: ['stance-change'] },
    nowUnixSeconds: NOW,
  }),
  {},
);

// 2. getActiveInheritedAbilities respects explicit nowUnixSeconds
const inherited = getActiveInheritedAbilities(
  {
    battleInheritedAbilities: {
      intimidate: { expiresAt: NOW + 100, ability: { name: 'Prepotenza' } },
      levitate: { expiresAt: NOW + 200, ability: { nameEn: 'Levitate' } },
      expired: { expiresAt: NOW - 1, ability: { name: 'Scaduta' } },
    },
  },
  NOW,
);
assert.deepEqual(Object.keys(inherited), ['intimidate', 'levitate']);

// 3. Round 1 entry choices: no-guard, stance-change, power-of-alchemy, early-bird, schooling, shields-down, cud-chew, costar, frisk, forewarn, snow-warning, multitype
const baseState = {
  round: 1,
  turnSequence: 0,
  fieldHasItemRestriction: false,
  participants: {
    p1: { key: 'p1', name: 'Test', active: true, team: 'A', pokemonId: 10, trainerId: 7 },
    p2: { key: 'p2', name: 'Ally', active: true, team: 'A', pokemonId: 20 },
    e1: { key: 'e1', name: 'Enemy', active: true, team: 'B', pokemonId: 30 },
  },
  combatEffects: {
    p1: {
      enteredRound: 1,
      cudChew: [{ name: 'Baccacedro' }],
      gluttonyOptions: { 101: 'Baccarancia' },
      commanderOptions: { p2: 'Dondozo' },
      recycleBerryRound: 1,
      healerRound: 1,
      healerOptions: { burn: 'Scottatura' },
      danceRound: 1,
      dance: { name: 'Danzaspada', options: { yes: 'Attiva' } },
      escapeOptions: { p2: 'Ally' },
      illusionOptions: [{ id: 55, name: 'Zoroark' }],
      imposterOptions: { e1: 'Enemy' },
      symbiosisOptions: { p2: 'Ally' },
      magicianChoices: { e1: 'Enemy' },
      hospitalityOptions: { p2: 'Ally' },
      fusionOptions: { p2: 'Ally' },
    },
  },
  conditions: {
    p1: { sleep: { origin: 'Sonnifero' } },
  },
  usedBerries: { baccacedro: { name: 'Baccacedro' } },
};

const pokemon = {
  dbId: 10,
  dexNumber: '#493',
  hpCurrent: 5,
  hpMax: 10,
  heldItemName: 'Baccacedro',
  heldItemId: 5,
  abilities: [
    'no-guard',
    'commander',
    'as-one',
    'run-away',
    'early-bird',
    'hospitality',
    'cud-chew',
    'gluttony',
    'dancer',
    'illusion',
    'imposter',
    'symbiosis',
    'magician',
    'ripen',
    'heavy-metal',
    'light-metal',
    'healer',
    'download',
    'costar',
    'gorilla-tactics',
    'frisk',
    'forewarn',
    'snow-warning',
    'multitype',
  ],
  battleProfile: {
    battleInheritedAbilities: {
      intimidate: { expiresAt: NOW + 100, ability: { name: 'Prepotenza' } },
      levitate: { expiresAt: NOW + 200, ability: { nameEn: 'Levitate' } },
    },
  },
  moves: [
    { id: 11, name: 'Azione', isLearned: true },
    { id: 12, name: 'Ignorata', isLearned: false },
  ],
};

const choices = buildAbilityChoices({
  state: baseState,
  participant: baseState.participants.p1,
  pokemon,
  nowUnixSeconds: NOW,
});

for (const key of [
  'no-guard',
  'power-of-alchemy',
  'commander',
  'as-one',
  'run-away',
  'early-bird',
  'hospitality',
  'recycle-berry',
  'cud-chew',
  'gluttony',
  'dancer',
  'escape-replacement',
  'illusion',
  'imposter',
  'symbiosis',
  'magician',
  'ripen',
  'heavy-metal',
  'light-metal',
  'healer',
  'download',
  'costar',
  'gorilla-tactics',
  'frisk',
  'forewarn',
  'snow-warning',
  'multitype',
]) {
  assert.ok(choices[key], `Expected choice key "${key}"`);
}
assert.equal(choices['run-away'].numeric, true);
assert.equal(choices['early-bird'].numeric, true);
assert.equal(choices.ripen.numeric, true);
assert.equal(choices['heavy-metal'].numeric, true);
assert.deepEqual(choices['gorilla-tactics'].options, { 11: 'Azione' });
assert.deepEqual(choices.costar.options, { p2: 'Ally' });
assert.deepEqual(choices.frisk.options, { e1: 'Enemy' });
assert.ok(choices.multitype.options.fire);

// 4. Restrictions: Riposo blocks early-bird, fieldHasItemRestriction blocks cud-chew, round 1 blocks tera-shift
const restricted = buildAbilityChoices({
  state: {
    ...baseState,
    fieldHasItemRestriction: true,
    conditions: { p1: { sleep: { origin: 'Riposo' } } },
  },
  participant: baseState.participants.p1,
  pokemon: { ...pokemon, dexNumber: 1024, abilities: ['early-bird', 'cud-chew', 'tera-shift'] },
  nowUnixSeconds: NOW,
});
assert.equal(restricted['early-bird'], undefined);
assert.equal(restricted['cud-chew'], undefined);
assert.equal(restricted['tera-shift'], undefined);

// 5. Round 2 unlocks tera-shift, plus schooling & shields-down & stance-change
const tera = buildAbilityChoices({
  state: { round: 2, turnSequence: 0, combatEffects: {} },
  participant: { key: 't1', name: 'Terapagos', active: true, team: 'A', pokemonId: 1 },
  pokemon: { dexNumber: 1024, hpCurrent: 10, hpMax: 10, abilities: ['tera-shift'] },
  nowUnixSeconds: NOW,
});
assert.deepEqual(tera['tera-shift'].options, { keep: 'Mantieni la forma', transform: 'Forma Teracristal' });

const wishi = buildAbilityChoices({
  state: { round: 2, turnSequence: 0, combatEffects: {} },
  participant: { key: 'w1', name: 'Wishiwashi', active: true, team: 'A', pokemonId: 2 },
  pokemon: { dexNumber: 746, species: 'Wishiwashi', hpCurrent: 5, hpMax: 10, abilities: ['schooling'] },
  nowUnixSeconds: NOW,
});
assert.equal(wishi.schooling.numeric, true);

const minior = buildAbilityChoices({
  state: { round: 2, turnSequence: 0, combatEffects: {} },
  participant: { key: 'm1', name: 'Minior', active: true, team: 'A', pokemonId: 3 },
  pokemon: { dexNumber: '#774', species: 'Minior-Meteor', hpCurrent: 5, hpMax: 10, abilities: ['shields-down'] },
  nowUnixSeconds: NOW,
});
assert.equal(Object.keys(minior['shields-down'].options).length, 7);

console.log('battle-ability-choices-planner smoke OK');
