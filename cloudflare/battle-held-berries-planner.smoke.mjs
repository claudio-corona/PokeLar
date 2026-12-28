import assert from 'node:assert/strict';
import {
  planAddGluttonyBerry,
  planApplyBerry,
  planBerryMoveAbilities,
  planGluttonyOptions,
  planHarvestRound,
  planHeldActivationReason,
  planHeldHit,
  planSymbiosisRound,
  planUseHeldBerry,
} from './battle-held-berries-planner.ts';

const pA = {key: 'a1', name: 'Snorlax', team: 'A', pokemonId: 1, trainerId: 10, active: true};
const pA2 = {key: 'a2', name: 'Florges', team: 'A', pokemonId: 2, trainerId: 10, active: true};
const pB = {key: 'b1', name: 'Gengar', team: 'B', pokemonId: 3, trainerId: 20, active: true};

const baseState = {
  participants: {a1: pA, a2: pA2, b1: pB},
  combatEffects: {},
  healing: {},
  heldOverrides: {},
  usedBerries: {},
};

// 1. Magician steals item on empty slot
const hh = planHeldHit({
  state: baseState,
  source: pA,
  victim: pB,
  attacker: {dbId: 1, hpCurrent: 8, hpMax: 10, abilities: ['magician']},
  target: {dbId: 3, hpCurrent: 8, hpMax: 10, heldItemName: 'Baccacedro', heldItemId: 5},
  move: {category: 'special'},
  rules: {},
});
assert.equal(hh.transferred, true);
assert.equal(hh.message, 'Prestigiatore · Baccacedro');
assert.equal(hh.nextHeldOverrides['1'].heldItemName, 'Baccacedro');
assert.deepEqual(hh.nextHeldOverrides['3'], {});

// 2. Activation reason blocks Unnerve & Ripen missing choice
assert.match(planHeldActivationReason({
  state: baseState,
  member: pA,
  card: {dbId: 1, hpCurrent: 5, hpMax: 10, heldItemName: 'Baccacedro'},
  opponentAbilities: [['unnerve']],
}) ?? '', /Agitazione/);
assert.match(planHeldActivationReason({
  state: baseState,
  member: pA,
  card: {dbId: 1, hpCurrent: 5, hpMax: 10, heldItemName: 'Baccacedro', abilities: ['ripen']},
}) ?? '', /Maturazione/);

// 3. Apply berry lethal HP exception for Baccacedro & 3 HP/round cap
const ab = planApplyBerry({
  state: {...baseState, combatEffects: {a1: {lethalHp: 3}}, healing: {a1: 0}},
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 2, hpMax: 6},
  rule: {hp: 3},
  healing: 3,
  name: 'Baccacedro',
});
assert.equal(ab.hpDelta, 2); // missing=4, lethal=3 -> 4-3+1 = 2

// 4. Use held berry with Harvest queues harvestedBerries + Cud Chew
const ub = planUseHeldBerry({
  state: baseState,
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 4, hpMax: 10, heldItemName: 'Baccacedro', heldInventoryId: 9, inventoryOwner: 10, abilities: ['harvest','cud-chew']},
});
assert.equal(ub.status, 'used');
assert.equal(ub.healing, 3);
assert.equal(planHarvestRound({...baseState, combatEffects: ub.nextCombatEffects}).length, 1);
assert.equal(ub.nextCombatEffects.a1.cudChew.length, 1);

// 5. Bug Bite eats opponent berry with Cheek Pouch (+2 HP on status berry)
const bb = planBerryMoveAbilities({
  state: baseState,
  source: pA,
  victim: pB,
  sourceCard: {dbId: 1, hpCurrent: 4, hpMax: 10, statusCondition: 'Paralisi', abilities: ['cheek-pouch']},
  victimCard: {dbId: 3, hpCurrent: 8, hpMax: 10, heldItemName: 'Baccalum'},
  moveSlug: 'bug-bite',
});
assert.equal(bb.status, 'consumed');
assert.equal(bb.healing, 2);
assert.equal(bb.nextStatusCondition, 'Sano');

// 6. Symbiosis auto-transfers to sole observed empty-handed ally
const sym = planSymbiosisRound({
  state: {...baseState, combatEffects: {a1: {heldItemObserved: true}}},
  cardsByPokemonId: {
    1: {dbId: 1, hpCurrent: 8, hpMax: 10},
    2: {dbId: 2, hpCurrent: 8, hpMax: 10, heldItemName: 'Avanzi', heldItemId: 40, abilities: ['symbiosis']},
  },
});
assert.equal(sym.messages.length, 1);
assert.equal(sym.nextHeldOverrides['1'].heldItemName, 'Avanzi');

// 7. Gluttony options deduplicate same berry effect and max out at 3
const inv = [
  {id: 101, item_id: 1, item_name: 'Baccacedro', quantity: 2},
  {id: 102, item_id: 2, item_name: 'Baccalum', quantity: 1},
  {id: 103, item_id: 3, item_name: 'Baccarancia', quantity: 1},
];
const opts = planGluttonyOptions({
  state: baseState,
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 5, hpMax: 10, heldItemName: 'Baccacedro', abilities: ['gluttony']},
  inventory: inv,
});
assert.deepEqual(Object.keys(opts), ['102', '103']);
const add = planAddGluttonyBerry({
  state: baseState,
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 5, hpMax: 10, heldItemName: 'Baccacedro', abilities: ['gluttony']},
  inventory: inv,
  choice: '102',
});
assert.equal(add.status, 'added');
assert.equal(add.nextCombatEffects.a1.gluttonyBerries['102'].heldItemName, 'Baccalum');

console.log('battle-held-berries-planner smoke OK');
