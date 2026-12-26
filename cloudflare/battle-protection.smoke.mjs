import assert from 'node:assert/strict';
import {
  battleBreaksEffects,
  battleCloseoutMode,
  battleIsClosePhysical,
  battleMechanics,
  battlePiercesLayer,
  bypassesProtection,
  damageSubstitute,
  fieldProtection,
  substituteKey,
  transferSubstitute
} from './battle-protection.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// 1. Mechanics & bypass predicates.
const pierceRules = deepFreeze({
  slug: 'phantom-force',
  mechanicsProfile: {
    mechanics: [
      { kind: 'charge', ignoreProtection: true },
      { kind: 'pierceBattleProtection', layers: ['forceField'] }
    ]
  }
});
assert.equal(battleMechanics(pierceRules).length, 2);
assert.equal(battlePiercesLayer(pierceRules, 'forceField'), true);
assert.equal(battlePiercesLayer(pierceRules, 'cover'), false);
assert.equal(battleCloseoutMode(deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'closeoutHit', mode: 'futureSight' }] } }), 'closeoutHit'), 'futureSight');
assert.equal(battleBreaksEffects({ abilities: ['Turboblaze'] }), true);
assert.equal(battleBreaksEffects({ abilities: ['Blaze'] }), false);
assert.equal(battleIsClosePhysical({ category: 'Fisico' }, { properties_text: 'Contatto' }, { abilities: [] }), true);
assert.equal(battleIsClosePhysical({ category: 'Fisico' }, { properties_text: 'A distanza' }, { abilities: [] }), false);
assert.equal(battleIsClosePhysical({ category: 'Fisico' }, { properties_text: '' }, { abilities: ['long-reach'] }), false);

// bypassesProtection cases.
assert.equal(bypassesProtection({ abilities: [] }, { category: 'Speciale' }, { slug: 'sonic-boom' }, false), true);
assert.equal(bypassesProtection({ abilities: [] }, { category: 'Speciale' }, { properties_text: 'Sonora' }, false), true);
assert.equal(bypassesProtection({ abilities: [] }, { chargeRelease: true }, pierceRules, false), true);
assert.equal(bypassesProtection({ abilities: ['Infiltrator'] }, { category: 'Fisico' }, {}, false), false);
assert.equal(bypassesProtection({ abilities: ['Infiltrator'] }, { category: 'Fisico' }, {}, true), true);
assert.equal(bypassesProtection({ abilities: ['pugni-invisibili'] }, { category: 'Fisico' }, { properties_text: 'Contatto' }, true), true);
assert.equal(bypassesProtection({ abilities: ['pugni-invisibili'] }, { category: 'Fisico' }, { properties_text: 'Ranged' }, true), false);

// 2. fieldProtection.
const state = deepFreeze({
  terrainSuppressed: false,
  effects: {
    barrier: { kind: 'Barriera', name: 'Schermoluce', team: 'blu', protectionStage: 'damage' },
    sub: { kind: 'Sostituto', name: 'Sostituto', team: 'blu', protectionStage: 'hit', protectedKey: 'p:1', hp: 3 },
    guard: { kind: 'Protezione', name: 'Protezione', team: 'blu', protectionStage: 'hit', protectedKey: 'p:1' }
  }
});
assert.equal(fieldProtection(state, { key: 'p:1', team: 'blu' }, { abilities: [] }, { category: 'Speciale' }, {}, 'damage'), 'Schermoluce');
assert.equal(fieldProtection(state, { key: 'p:1', team: 'blu' }, { abilities: [] }, { category: 'Speciale' }, pierceRules, 'damage'), null);
assert.equal(fieldProtection(state, { key: 'p:1', team: 'blu' }, { abilities: ['infiltrator'] }, { category: 'Speciale' }, {}, 'damage'), null);
assert.equal(fieldProtection({ ...state, terrainSuppressed: true }, { key: 'p:1', team: 'blu' }, { abilities: [] }, {}, {}, 'damage'), null);
assert.equal(fieldProtection(state, { key: 'p:2', team: 'blu' }, { abilities: [] }, {}, {}, 'hit'), null);
assert.equal(fieldProtection(state, { key: 'p:1', team: 'blu' }, { abilities: ['turboblaze'] }, {}, {}, 'hit'), null);

// 3. Substitute lookup, damage, and transfer (non-mutating).
assert.equal(substituteKey(state, { key: 'p:1' }), 'sub');
assert.equal(substituteKey(state, { key: 'p:2' }), null);
assert.equal(substituteKey({ ...state, terrainSuppressed: true }, { key: 'p:1' }), null);

const partialDmg = damageSubstitute(state.effects, 'sub', 2);
assert.equal(partialDmg.before, 3);
assert.equal(partialDmg.after, 1);
assert.equal(partialDmg.delta, -2);
assert.equal(partialDmg.broken, false);
assert.equal(state.effects.sub.hp, 3); // Input untouched.

const breakDmg = damageSubstitute(state.effects, 'sub', 5);
assert.equal(breakDmg.after, 0);
assert.equal(breakDmg.broken, true);
assert.equal(breakDmg.effects.sub, undefined);

const transferState = deepFreeze({
  effects: {
    'substitute:p:1': { kind: 'Sostituto', name: 'Sostituto', team: 'blu', protectedKey: 'p:1', hp: 2 },
    'substitute:p:2': { kind: 'Sostituto', name: 'Vecchio', team: 'blu', protectedKey: 'p:2', hp: 1 }
  }
});
const moved = transferSubstitute(transferState, { key: 'p:1' }, { key: 'p:2', team: 'blu', pokemonId: 42 }, { defense: 4, specialDefense: 3 });
assert.equal(moved.transferred, true);
assert.equal(moved.key, 'substitute:p:2');
assert.equal(moved.effects['substitute:p:1'], undefined);
assert.equal(moved.effects['substitute:p:2'].hp, 2);
assert.equal(moved.effects['substitute:p:2'].targetPokemonId, 42);
assert.deepEqual(moved.effects['substitute:p:2'].defenses, { defense: 4, specialDefense: 3 });
assert.equal(transferState.effects['substitute:p:1'].hp, 2); // Input untouched.
