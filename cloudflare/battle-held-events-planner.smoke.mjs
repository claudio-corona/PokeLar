import assert from 'node:assert/strict';
import {
  planAutoBerry,
  planFinishSoundMove,
  planItemEntryCondition,
  planItemQueueSwitch,
  planItemV5Trigger,
} from './battle-held-events-planner.ts';
import {heldIdentity} from './battle-held-event-helpers.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};

const baseState = {
  round: 2,
  participants: {a1: pA, b1: pB},
  healing: {},
  combatEffects: {},
  heldTriggers: {},
  heldV5Activations: {},
  heldSoundMoves: {},
  pending: {},
  statEffects: {},
};

// 1. Auto berry (Sitrus Berry / Baccacedro) triggers under half HP & awaits Ripen choice
assert.equal(planAutoBerry({
  state: baseState,
  member: pA,
  card: {hpCurrent: 4, hpMax: 10, heldItemName: 'Baccacedro'},
  conditionPhase: false,
}).trigger, true);

assert.equal(planAutoBerry({
  state: baseState,
  member: pA,
  card: {hpCurrent: 4, hpMax: 10, heldItemName: 'Baccacedro', abilities: ['ripen']},
  conditionPhase: false,
}).reason, 'awaiting_ripen_choice');

assert.equal(planAutoBerry({
  state: baseState,
  member: pA,
  card: {hpCurrent: 6, hpMax: 10, heldItemName: 'Baccacedro'},
  conditionPhase: false,
}).trigger, false);

// 2. Eject Button / Red Card queue switch
const qs = planItemQueueSwitch({
  state: baseState,
  holder: pA,
  card: {dbId: 1, hpCurrent: 6, hpMax: 10, heldItemName: 'Cartelrosso', inventoryId: 50, inventoryOwner: 10},
  effect: {recipient: 'attacker'},
  origin: pB,
  recipientCard: {hpCurrent: 6, hpMax: 10},
  replacements: {9: 'Bench'},
});
assert.equal(qs.queued, true);
assert.deepEqual(qs.nextCombatEffects.b1.escapeOptions, {9: 'Bench'});

// Blocked by Suction Cups on attacker
assert.equal(planItemQueueSwitch({
  state: baseState,
  holder: pA,
  card: {dbId: 1, hpCurrent: 6, hpMax: 10, heldItemName: 'Cartelrosso'},
  effect: {recipient: 'attacker'},
  origin: pB,
  recipientCard: {hpCurrent: 6, hpMax: 10, abilities: ['suction-cups']},
  replacements: {9: 'Bench'},
}).queued, false);

// 3. Toxic Orb / Flame Orb entry condition never escalates existing burn/poison
const ec = planItemEntryCondition({
  state: baseState,
  member: pA,
  card: {hpCurrent: 8, hpMax: 10, statusCondition: 'Sano', heldItemName: 'Fiammosfera', _heldEffects: [{kind: 'entryCondition', condition: 'burn'}]},
});
assert.equal(ec.apply, true);
assert.equal(ec.condition, 'burn');

assert.equal(planItemEntryCondition({
  state: baseState,
  member: pA,
  card: {hpCurrent: 8, hpMax: 10, statusCondition: 'Scottatura I', heldItemName: 'Fiammosfera', _heldEffects: [{kind: 'entryCondition', condition: 'burn'}]},
}).apply, false);

// 4. Throat Spray (afterSoundMoveStat) via finishSoundMove + dedupe via v5Trigger
const throatCard = {
  dbId: 1, hpCurrent: 8, hpMax: 10, heldItemName: 'Spray Gola',
  inventoryId: 77, inventoryOwner: 10,
  _heldEffects: [{kind: 'afterSoundMoveStat', stat: 'spe', amount: 1}],
};
const id = heldIdentity({heldInventoryId: 77, dbId: 1});
const fsm = planFinishSoundMove({
  state: {...baseState, heldSoundMoves: {'act-1': {key: 'a1', identity: id}}},
  actionId: 'act-1',
  decision: 'confirm',
  cardsByPokemonId: {1: throatCard},
});
assert.equal(fsm.consumeItem, true);
assert.equal(fsm.message, 'Spray Gola · Speciale aumenta');
assert.equal(fsm.nextStatEffects.a1.spe.up, 1);
assert.equal(fsm.nextHeldSoundMoves['act-1'], undefined);

// Dedupe prevents double activation
const dup = planItemV5Trigger({
  state: {...baseState, heldV5Activations: fsm.nextHeldV5Activations, statEffects: fsm.nextStatEffects},
  member: pA,
  card: throatCard,
  kind: 'afterSoundMoveStat',
});
assert.equal(dup.triggered, false);

console.log('battle-held-events-planner smoke OK');
