import assert from 'node:assert/strict';
import {
  planCreateSubstitute,
  planFieldCleanup,
  planFieldRemove,
  planFieldTick,
} from './battle-field-state.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};

const baseState = {
  round: 1,
  participants: {a1: pA, b1: pB},
  effects: {},
  combatEffects: {},
  healing: {},
};

// 1. Substitute creation guards
const subFail = planCreateSubstitute({
  state: baseState,
  payer: pA,
  payerHpCurrent: 2,
  recipient: pA,
  recipientDerived: {defense: 3, specialDefense: 4},
});
assert.equal(subFail.status, 'error');
assert.equal(subFail.needsMasterException, true);

const subOk = planCreateSubstitute({
  state: baseState,
  payer: pA,
  payerHpCurrent: 6,
  recipient: pA,
  recipientDerived: {defense: 3, specialDefense: 4},
});
assert.equal(subOk.status, 'applied');
assert.equal(subOk.effectKey, 'substitute:a1');
assert.deepEqual(subOk.nextEffects['substitute:a1'].defenses, {defense: 3, specialDefense: 4});

// 2. Field remove requires Master confirmation for global terrain on userAndUserSide
const remNeed = planFieldRemove({
  state: {
    ...baseState,
    effects: {
      'managed-terrain': {kind: 'Terreno', team: '', fieldRule: {effect: 'terrain'}},
      'spikes:A': {kind: 'Pericolo', team: 'A', fieldRule: {effect: 'entryHazard'}},
    },
  },
  rule: {scope: 'userAndUserSide', remove: ['terrain', 'entryHazard']},
  source: pA,
  target: pB,
});
assert.equal(remNeed.status, 'error');
assert.equal(remNeed.needsDecision, 'removeGlobalTerrain');

const remOk = planFieldRemove({
  state: {
    ...baseState,
    effects: {
      'managed-terrain': {kind: 'Terreno', team: '', fieldRule: {effect: 'terrain'}},
      'spikes:A': {kind: 'Pericolo', team: 'A', fieldRule: {effect: 'entryHazard'}},
      'spikes:B': {kind: 'Pericolo', team: 'B', fieldRule: {effect: 'entryHazard'}},
    },
    combatEffects: {a1: {ongoingDamage: {remaining: 2}}},
  },
  rule: {scope: 'userAndUserSide', remove: ['terrain', 'entryHazard', 'ongoingDamage']},
  source: pA,
  target: pB,
  choices: {removeGlobalTerrain: true},
});
assert.equal(remOk.status, 'applied');
assert.equal(remOk.nextEffects['managed-terrain'], undefined);
assert.equal(remOk.nextEffects['spikes:A'], undefined);
assert.ok(remOk.nextEffects['spikes:B']);
assert.equal(remOk.nextCombatEffects.a1.ongoingDamage, undefined);

// 3. Field cleanup restores turnOrder on switch-out and removes fainted personal effects
const cl = planFieldCleanup({
  state: {
    ...baseState,
    participants: {
      a1: {...pA, active: false, turnOrder: -100000, fieldPlacement: {position: 'first', persistOnSwitch: false, prior: 3}},
      b1: pB,
    },
    effects: {
      'leech-seed:b1': {protectedKey: 'b1', targetPokemonId: 2, fieldRule: {kind: 'leechSeed'}},
    },
  },
  cardsByPokemonId: {1: {hpCurrent: 5}, 2: {hpCurrent: 0}},
});
assert.equal(cl.nextParticipants.a1.turnOrder, 3);
assert.equal(cl.nextParticipants.a1.fieldPlacement, undefined);
assert.equal(cl.nextEffects['leech-seed:b1'], undefined);

// 4. Field tick: Grassy Terrain heals team + Leech Seed drains actual HP (and Liquid Ooze reverses it)
const tState = {
  ...baseState,
  effects: {
    'managed-terrain': {
      kind: 'Terreno', name: 'Campo Erboso', team: 'A', healingActive: true,
      fieldRule: {effect: 'terrain', terrain: 'grass'},
    },
    'leech-seed:b1': {
      kind: 'Altro', name: 'Parassiseme', team: 'B', protectedKey: 'b1',
      targetPokemonId: 2, sourcePokemonId: 1,
      fieldRule: {kind: 'leechSeed', effect: 'leechSeed', damageType: 'typeless', damageDice: 2},
    },
  },
};
const tick = planFieldTick({
  state: tState,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, types: 'grass'},
    2: {hpCurrent: 1, hpMax: 10, types: 'normal'},
  },
  rollsByEffectKey: {'leech-seed:b1': [6, 6]},
});
assert.equal(tick.results.find(r => r.kind === 'terrainHeal').healing.delta, 1);
const ls = tick.results.find(r => r.kind === 'periodic');
assert.equal(ls.damage, 1); // clamped to 1 HP remaining
assert.equal(ls.healing.delta, 1);
assert.equal(tick.nextCardsByPokemonId[1].hpCurrent, 7);
// b1 fainted so leech-seed cleaned up at end
assert.equal(tick.nextEffects['leech-seed:b1'], undefined);

// Liquid Ooze damages source instead of healing
const tickOoze = planFieldTick({
  state: {
    ...baseState,
    effects: {
      'leech-seed:b1': {
        kind: 'Altro', name: 'Parassiseme', team: 'B', protectedKey: 'b1',
        targetPokemonId: 2, sourcePokemonId: 1,
        fieldRule: {kind: 'leechSeed', effect: 'leechSeed', damageType: 'typeless', damageDice: 2},
      },
    },
  },
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, types: 'grass'},
    2: {hpCurrent: 6, hpMax: 10, types: 'poison', abilities: ['liquid-ooze']},
  },
  rollsByEffectKey: {'leech-seed:b1': [6, 6]},
});
const oozeEntry = tickOoze.results.find(r => r.kind === 'periodic');
assert.ok(oozeEntry.liquidOoze);
assert.equal(oozeEntry.healing, undefined);
assert.equal(tickOoze.nextCardsByPokemonId[1].hpCurrent, 3);

console.log('battle-field-state smoke OK');
