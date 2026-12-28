import assert from 'node:assert/strict';
import {
  buildConditionCards,
  getConfusionPenalty,
  isNewConditionBlocked,
  planEditCondition,
  planIceBreak,
  planRoundConfusion,
} from './battle-conditions-planner.ts';

const pA = {key: 'a1', name: 'Pikachu', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', name: 'Charizard', team: 'B', pokemonId: 2, active: true};

const baseState = {
  round: 2,
  weather: null,
  participants: {a1: pA, b1: pB},
  effects: {},
  conditions: {},
  flinchRound: {},
  combatEffects: {},
};

// 1. New condition blocked checks (fairy terrain, uproar, weather, forceField, bypass)
assert.equal(isNewConditionBlocked({...baseState, closeoutField: {uproar: 2}}, {dbId: 1, hpCurrent: 6}, 'sleep'), true);
assert.equal(isNewConditionBlocked({...baseState, weather: 'Temporale'}, {dbId: 1, hpCurrent: 6}, 'burn'), true);
assert.equal(isNewConditionBlocked({...baseState, effects: {'t': {kind: 'Terreno', name: 'Campo Nebbioso'}}}, {dbId: 1, hpCurrent: 6}, 'paralysis'), true);
assert.equal(isNewConditionBlocked({...baseState, effects: {'ff': {kind: 'Barriera', team: 'A', fieldRule: {effect: 'forceField', preventNewConditions: true}}}}, {dbId: 1, hpCurrent: 6}, 'poison'), true);
assert.equal(isNewConditionBlocked(baseState, {dbId: 1, hpCurrent: 6, types: 'Fire', ignoreStatusImmunity: true}, 'burn'), false);

// 2. Comatose synthetic card
const comatoseCards = buildConditionCards(baseState, 'a1', {dbId: 1, hpCurrent: 6, abilities: ['comatose'], statusCondition: 'Sano'});
assert.equal(comatoseCards.length, 1);
assert.equal(comatoseCards[0].id, 'comatose');

// 3. Burn escalation & Synchronize trigger & Disable retainDisabledMoves
const esc = planEditCondition({
  state: baseState,
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6, statusCondition: 'Scottatura I', abilities: ['synchronize']},
  body: {condition: 'burn'},
  applier: 'b1',
});
assert.equal(esc.status, 'applied');
assert.equal(esc.finalKind, 'majorBurn');
assert.equal(esc.nextStatusCondition, 'Scottatura II');
assert.equal(esc.synchronizeTarget, 'b1');

const dis = planEditCondition({
  state: {...baseState, conditions: {a1: {disable: {moveIds: [10]}}}},
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6, moves: [{id: 10, isLearned: true}, {id: 11, isLearned: true}]},
  body: {condition: 'disable', moveId: 11, retainDisabledMoves: true},
  origin: 'Corpofunesto',
});
assert.equal(dis.status, 'applied');
assert.deepEqual(dis.nextConditions.a1.disable.moveIds, [10, 11]);

// 4. Flinch registers Steadfast & blocks second flinch in same round
const fl = planEditCondition({
  state: baseState,
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6, abilities: ['steadfast']},
  body: {condition: 'flinch'},
});
assert.equal(fl.status, 'applied');
assert.equal(fl.nextFlinchRound.a1, 2);
assert.equal(fl.nextCombatEffects.a1.abilityStats.steadfast.dex, 1);
assert.equal(planEditCondition({
  state: {...baseState, flinchRound: fl.nextFlinchRound},
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6},
  body: {condition: 'flinch'},
}).status, 'error');

// 5. Round confusion penalty & clearing
assert.equal(getConfusionPenalty(baseState, 'a1', {hpCurrent: 6, statusCondition: 'Confusione', rank: 'Esperto'}), 2);
const rc = planRoundConfusion({
  state: baseState,
  cardsByPokemonId: {1: {dbId: 1, hpCurrent: 6, statusCondition: 'Confusione', rank: 'Esperto'}},
  rollsByKey: {a1: 4},
});
assert.deepEqual(rc.clearedKeys, ['a1']);
assert.equal(rc.nextConditions.a1.confusion.clearRound, 2);
assert.equal(rc.entries[0], 'Pikachu · Confusione · 2/2 successi');

// 6. Ice break (snow 7 HP, super effective breaks immediately, same-round rejected)
const ib1 = planIceBreak({
  state: {...baseState, weather: 'neve'},
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6, statusCondition: 'Congelamento'},
  attackType: 'normal',
  damage: 3,
});
assert.equal(ib1.status, 'resolved');
assert.equal(ib1.iceHp, 4);
assert.equal(ib1.broken, false);
assert.equal(planIceBreak({
  state: {...baseState, conditions: ib1.nextConditions},
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6, statusCondition: 'Congelamento'},
  damage: 10,
}).status, 'error');

const ib2 = planIceBreak({
  state: baseState,
  participant: pA,
  pokemon: {dbId: 1, hpCurrent: 6, statusCondition: 'Congelamento'},
  attackType: 'fire',
  damage: 0,
});
assert.equal(ib2.status, 'resolved');
assert.equal(ib2.broken, true);
assert.equal(ib2.nextStatusCondition, 'Sano');

console.log('battle-conditions-planner smoke OK');
