import assert from 'node:assert/strict';
import {
  SKY_DROP_STR_LIMITS,
  planV6EvolutionCheck,
  planV6Prepare,
  validateV6ResourceAndTarget,
} from './battle-v6-preparation.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};
const baseState = {
  environment: {v6: ['forest', 'electric']}, // 'electric' is legacy terrain, filtered out
  effects: {
    't1': {kind: 'terrain', presetId: 'terrain-grass', name: 'Campo Erboso', secret: false},
  },
  participants: {a1: pA, b1: pB},
  combatEffects: {},
};

const makeRules = (slug) => ({
  slug,
  mechanicsProfile: {version: 1, mechanics: [{kind: 'phaseSix', move: slug}]},
});

// 1. Evolution checks
assert.equal(planV6EvolutionCheck({
  card: {species: 'Eevee', speciesId: 133},
  species: {name: 'Eevee', isCustom: false, evolution: {isFinal: false}},
}).ok, true);

assert.equal(planV6EvolutionCheck({
  card: {species: 'Vaporeon', speciesId: 134},
  species: {name: 'Vaporeon', isCustom: false, evolution: {isFinal: true}},
}).ok, false);

const hasEvoFalse = planV6EvolutionCheck({
  card: {species: 'Tauros', speciesId: 128},
  species: {name: 'Tauros', isCustom: false, evolution: {hasEvolution: false}},
});
assert.equal(hasEvoFalse.ok, false);

// Custom / unverified species requires Master decision
const needDec = planV6EvolutionCheck({
  card: {species: 'CustomMon', speciesId: 999},
  species: {name: 'CustomMon', isCustom: true, evolution: {isFinal: false}},
});
assert.equal(needDec.ok, false);
assert.equal(needDec.needsDecision, 'evolutionStage');

assert.equal(planV6EvolutionCheck({
  card: {species: 'CustomMon', speciesId: 999},
  species: {name: 'CustomMon', isCustom: true, evolution: {isFinal: false}},
  decision: 'not-final',
}).ok, true);

// Non-master cannot pass evolutionStage decision via planV6Prepare
const evoNonMaster = planV6Prepare({
  state: baseState,
  source: pA,
  card: {species: 'CustomMon', speciesId: 999},
  move: {},
  rules: makeRules('sappy-seed'),
  targets: ['b1'],
  body: {evolutionStage: 'not-final'},
  master: false,
  species: {name: 'CustomMon', isCustom: true, evolution: {isFinal: false}},
});
assert.equal(evoNonMaster.ok, false);
assert.equal(evoNonMaster.needsDecision, 'evolutionStage');

// 2. Stockpile prerequisite
assert.equal(planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {},
  rules: makeRules('swallow'),
  targets: ['a1'],
  master: false,
}).ok, false);

assert.equal(planV6Prepare({
  state: {...baseState, combatEffects: {a1: {stockpile: true}}},
  source: pA,
  card: {},
  move: {},
  rules: makeRules('swallow'),
  targets: ['a1'],
  master: false,
}).ok, true);

// 3. secret-power environment selection (natural + active terrain only for player; legacy terrain ignored)
const spOk = planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {name: 'Forzasegreta'},
  rules: makeRules('secret-power'),
  targets: ['b1'],
  body: {environment: 'grass'},
  master: false,
});
assert.equal(spOk.ok, true);
assert.equal(spOk.move.v6Environment, 'grass');

const spLegacyBlocked = planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {},
  rules: makeRules('secret-power'),
  targets: ['b1'],
  body: {environment: 'electric'},
  master: false,
});
assert.equal(spLegacyBlocked.ok, false);
assert.equal(spLegacyBlocked.needsDecision, 'environment');

// Master can override with any valid V6_ENVIRONMENTS key
const spMaster = planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {},
  rules: makeRules('nature-s-power'),
  targets: ['b1'],
  body: {environment: 'snow'},
  master: true,
});
assert.equal(spMaster.ok, true);
assert.equal(spMaster.move.v6Environment, 'snow');

// Secret terrain hidden from player
const spSecret = planV6Prepare({
  state: {
    ...baseState,
    effects: {t1: {kind: 'terrain', presetId: 'terrain-grass', name: 'Campo Erboso', secret: true}},
  },
  source: pA,
  card: {},
  move: {},
  rules: makeRules('secret-power'),
  targets: ['b1'],
  body: {environment: 'grass'},
  master: false,
});
assert.equal(spSecret.ok, false);

// 4. sky-drop validation
assert.equal(SKY_DROP_STR_LIMITS[1], 18);
assert.equal(SKY_DROP_STR_LIMITS[10], 680);

// Flying target rejected
assert.equal(planV6Prepare({
  state: baseState,
  source: pA,
  card: {stats: {str: 5}, hpCurrent: 10, hpMax: 10},
  move: {},
  rules: makeRules('sky-drop'),
  targets: ['b1'],
  master: false,
  targetCardsByPokemonId: {2: {speciesId: 16, types: 'normal/flying', weightKg: 1.8}},
}).ok, false);

// Overweight target rejected (str=1 limit 18 + 4*1 athletics = 22)
assert.equal(planV6Prepare({
  state: baseState,
  source: pA,
  card: {stats: {str: 1}, skills: {atletica: 1}, hpCurrent: 10, hpMax: 10},
  move: {},
  rules: makeRules('sky-drop'),
  targets: ['b1'],
  master: false,
  targetCardsByPokemonId: {2: {speciesId: 143, types: 'normal', weightKg: 30}},
}).ok, false);

// Pain penalty requires Master carryAllowed
const sdPain = planV6Prepare({
  state: baseState,
  source: pA,
  card: {stats: {str: 3}, skills: {atletica: 1}, hpCurrent: 4, hpMax: 10},
  move: {},
  rules: makeRules('sky-drop'),
  targets: ['b1'],
  master: false,
  targetCardsByPokemonId: {2: {speciesId: 25, types: 'electric', weightKg: 6}},
});
assert.equal(sdPain.ok, false);
assert.equal(sdPain.needsDecision, 'carryAllowed');

const sdPainMaster = planV6Prepare({
  state: baseState,
  source: pA,
  card: {stats: {str: 3}, skills: {atletica: 1}, hpCurrent: 4, hpMax: 10},
  move: {},
  rules: makeRules('sky-drop'),
  targets: ['b1'],
  body: {carryAllowed: true},
  master: true,
  targetCardsByPokemonId: {2: {speciesId: 25, types: 'electric', weightKg: 6}},
});
assert.equal(sdPainMaster.ok, true);

// Release skips grab validation
assert.equal(planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {},
  rules: makeRules('sky-drop'),
  targets: ['b1'],
  master: false,
  release: true,
}).ok, true);

// 5. shadow-force prerequisites
assert.equal(planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {},
  rules: makeRules('shadow-force'),
  targets: ['b1'],
  master: true,
  shadowWoundsTableReady: false,
  campaignHour: 12,
}).ok, false);

assert.equal(planV6Prepare({
  state: baseState,
  source: pA,
  card: {},
  move: {},
  rules: makeRules('shadow-force'),
  targets: ['b1'],
  master: true,
  shadowWoundsTableReady: true,
  campaignHour: 12,
}).ok, true);

// 6. Resource & target preflight helper
assert.equal(validateV6ResourceAndTarget({
  slug: 'wish',
  source: pA,
  sourceCard: {hpCurrent: 5, willCurrent: 0},
  target: pA,
  activateHealing: true,
}).ok, false);

assert.equal(validateV6ResourceAndTarget({
  slug: 'lunar-blessing',
  source: pA,
  sourceCard: {hpCurrent: 5, willCurrent: 1},
  target: pA,
  activateHealing: true,
}).ok, false);

console.log('battle-v6-preparation smoke OK');
