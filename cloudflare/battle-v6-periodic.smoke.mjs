import assert from 'node:assert/strict';
import {
  planV6PeriodicTrapApply,
  planV6RegenerationApply,
  planV6Round,
} from './battle-v6-periodic.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};
const pC = {key: 'b2', team: 'B', pokemonId: 3, active: true};

const baseState = {
  round: 1,
  participants: {a1: pA, b1: pB, b2: pC},
  combatEffects: {},
  effects: {},
  healing: {},
};

// 1. aqua-ring and ingrain activation (1 Will, no duplicate, ingrain block effect)
const ar = planV6RegenerationApply({
  slug: 'aqua-ring',
  state: baseState,
  source: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 2},
  moveNameIt: 'Acquanello',
  activateHealing: true,
});
assert.equal(ar.status, 'applied');
assert.equal(ar.willSpend.after, 1);
assert.equal(ar.nextCombatEffects.a1.v6Regeneration['aqua-ring'], true);

// Duplicate aqua-ring is noop
const arDup = planV6RegenerationApply({
  slug: 'aqua-ring',
  state: {...baseState, combatEffects: ar.nextCombatEffects},
  source: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 1},
  moveNameIt: 'Acquanello',
  activateHealing: true,
});
assert.equal(arDup.status, 'noop');

// ingrain adds block effect with null duration (until faint/end)
const ing = planV6RegenerationApply({
  slug: 'ingrain',
  state: {...baseState, combatEffects: ar.nextCombatEffects},
  source: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 1},
  moveNameIt: 'Radicamento',
  activateHealing: true,
});
assert.equal(ing.status, 'applied');
assert.equal(ing.willSpend.spentLast, true);
assert.equal(ing.nextEffects['ingrain:a1'].kind, 'Blocco');
assert.equal(ing.nextEffects['ingrain:a1'].rounds, null);

// No Will fails
assert.equal(planV6RegenerationApply({
  slug: 'ingrain',
  state: baseState,
  source: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 0},
  moveNameIt: 'Radicamento',
  activateHealing: true,
}).status, 'error');

// 2. magma-storm (no Will, 4 rounds, fire, 3 dice, timingBlock) & sappy-seed (1 Will, 1 round, drain, 2 dice)
const ms = planV6PeriodicTrapApply({
  slug: 'magma-storm',
  state: baseState,
  source: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 0},
  target: pB,
  moveNameIt: 'Magmaclisma',
  activateHealing: false,
});
assert.equal(ms.status, 'applied');
assert.equal(ms.willSpend, null);
assert.equal(ms.nextEffects['magma-storm:b1'].rounds, 4);
assert.equal(ms.nextEffects['magma-storm:b1'].timingBlock, true);
assert.equal(ms.nextEffects['magma-storm:b1'].v6Tick.dice, 3);
assert.equal(ms.nextEffects['magma-storm:b1'].v6Tick.type, 'fire');
assert.equal(ms.nextEffects['magma-storm:b1'].v6Tick.drain, false);

const ss = planV6PeriodicTrapApply({
  slug: 'sappy-seed',
  state: {...baseState, effects: ms.nextEffects},
  source: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 2},
  target: pB,
  moveNameIt: 'Bramalotta',
  activateHealing: true,
});
assert.equal(ss.status, 'applied');
assert.equal(ss.willSpend.after, 1);
assert.equal(ss.nextEffects['sappy-seed:b1'].rounds, 1);
assert.equal(ss.nextEffects['sappy-seed:b1'].v6Tick.drain, true);

// 3. Pending roll returned when roller omitted (does not mark lastTickRound)
const rPending = planV6Round({
  state: {...baseState, combatEffects: ing.nextCombatEffects, effects: ss.nextEffects},
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10},
    2: {hpCurrent: 1, hpMax: 10, types: 'grass'},
  },
});
assert.equal(rPending.journal.filter(j => j.kind === 'regeneration').length, 2);
assert.equal(rPending.pendingRolls.length, 2);
assert.equal(rPending.nextEffects['magma-storm:b1'].lastTickRound, undefined);
assert.equal(rPending.nextCardsByPokemonId[1].hpCurrent, 7); // +1 aqua-ring +1 ingrain

// 4. Full round execution: fire super-effective vs grass, sappy-seed drains only actual HP remaining
const rRun = planV6Round({
  state: {...baseState, combatEffects: ing.nextCombatEffects, effects: ss.nextEffects},
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10},
    2: {hpCurrent: 1, hpMax: 10, types: 'grass'},
  },
  rollsByEffectId: {
    'magma-storm:b1': [4, 5, 1], // 2 successes + 1 super-effective = 3 -> b1 goes 1 -> 0
    'sappy-seed:b1': [6, 6],
  },
});
assert.equal(rRun.pendingRolls.length, 0);
const msEntry = rRun.journal.find(j => j.kind === 'tick' && j.effectId === 'magma-storm:b1');
assert.equal(msEntry.typeModifier, 1);
assert.equal(msEntry.applied.delta, -1); // clamped to 0 HP
// sappy-seed skipped because b1 fainted from magma-storm
assert.equal(rRun.journal.find(j => j.kind === 'tick' && j.effectId === 'sappy-seed:b1'), undefined);

// 5. Re-running same round does not double-apply regen or ticks
const rDup = planV6Round({
  state: {
    ...baseState,
    combatEffects: rRun.nextCombatEffects,
    effects: rRun.nextEffects,
    healing: rRun.nextHealing,
  },
  cardsByPokemonId: rRun.nextCardsByPokemonId,
  rollsByEffectId: {'magma-storm:b1': [6, 6, 6], 'sappy-seed:b1': [6, 6]},
});
assert.equal(rDup.journal.length, 0);

// 6. sappy-seed drains actual HP removed (leaves target at 0, heals source only real loss)
const ssDrain = planV6PeriodicTrapApply({
  slug: 'sappy-seed',
  state: baseState,
  source: pA,
  sourceCard: {hpCurrent: 5, willCurrent: 2},
  target: pC,
  moveNameIt: 'Bramalotta',
  activateHealing: true,
});
const rDrain = planV6Round({
  state: {...baseState, effects: ssDrain.nextEffects},
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10},
    3: {hpCurrent: 1, hpMax: 10, types: 'normal'},
  },
  rollsByEffectId: {'sappy-seed:b2': [6, 6]}, // raw 2, actual loss 1 -> heal only 1
});
const drainEntry = rDrain.journal.find(j => j.kind === 'tick');
assert.equal(drainEntry.applied.delta, -1);
assert.equal(drainEntry.healing.delta, 1);
assert.equal(rDrain.nextCardsByPokemonId[1].hpCurrent, 6);

// 7. Magic Guard prevents tick damage
const rMagicGuard = planV6Round({
  state: {...baseState, effects: ms.nextEffects},
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10},
    2: {hpCurrent: 8, hpMax: 10, types: 'grass', abilities: ['magic-guard']},
  },
  rollsByEffectId: {'magma-storm:b1': [6, 6, 6]},
});
assert.equal(rMagicGuard.journal.length, 0);
assert.equal(rMagicGuard.nextCardsByPokemonId[2].hpCurrent, 8);

// 8. Type immunity (Flash Fire) prevents magma-storm tick
const rImmune = planV6Round({
  state: {...baseState, effects: ms.nextEffects},
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10},
    2: {hpCurrent: 8, hpMax: 10, types: 'normal', abilities: ['flash-fire']},
  },
  rollsByEffectId: {'magma-storm:b1': [6, 6, 6]},
});
assert.equal(rImmune.journal.length, 0);

// Input immutability
assert.deepEqual(baseState.combatEffects, {});
assert.deepEqual(baseState.effects, {});

console.log('battle-v6-periodic smoke OK');
