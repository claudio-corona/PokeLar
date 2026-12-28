import assert from 'node:assert/strict';
import {
  areBattleAbilitiesReady,
  buildAbilitySelectionView,
  getSelectedAbilities,
  planSelectAbility,
  requireBattleAbility,
} from './battle-ability-selection-planner.ts';

const baseState = {
  participants: {
    a1: {pokemonId: 1, trainerId: 10},
    b1: {pokemonId: 2, trainerId: null},
  },
  abilitySelections: {},
};

const pgPokemon = {
  id: 1,
  name: 'Pikachu',
  trainer_id: 10,
  trainer_type: 'PG',
  options: [{id: 101, name: 'Statico'}, {id: 102, name: 'Parafulmine'}],
};
const wildPokemon = {
  id: 2,
  name: 'Geodude',
  trainer_id: null,
  trainer_type: null,
  options: [{id: 201, name: 'Testadura'}, {id: 202, name: 'Vigore'}],
};

// 1. Not ready initially
assert.equal(areBattleAbilitiesReady(baseState), false);
assert.equal(requireBattleAbility(baseState, 1).ok, false);

// 2. Master cannot choose for PG Pokemon; player can
assert.equal(planSelectAbility({
  state: baseState,
  actor: {id: 99, role: 'master', trainer_id: null},
  status: 'draft',
  pokemonId: 1,
  abilityId: 101,
  pokemon: pgPokemon,
}).code, 403);

assert.equal(planSelectAbility({
  state: baseState, actor: {role:'master',trainer_id:10}, status:'draft',
  pokemonId:1, abilityId:101, pokemon:pgPokemon,
}).code,403);
assert.equal(planSelectAbility({
  state: baseState, actor: {role:'player',trainer_id:10}, status:'draft',
  pokemonId:2, abilityId:101, pokemon:pgPokemon,
}).code,404);

const sel1 = planSelectAbility({
  state: baseState,
  actor: {id: 1, role: 'player', trainer_id: 10},
  status: 'draft',
  pokemonId: 1,
  abilityId: 102,
  pokemon: pgPokemon,
});
assert.equal(sel1.status, 'selected');
assert.equal(getSelectedAbilities({abilitySelections: sel1.nextAbilitySelections}, 1)[0].name, 'Parafulmine');

// 3. Locked during active battle (cannot change, re-selecting same is ok)
assert.equal(planSelectAbility({
  state: {...baseState, abilitySelections: sel1.nextAbilitySelections},
  actor: {id: 1, role: 'player', trainer_id: 10},
  status: 'active',
  pokemonId: 1,
  abilityId: 101,
  pokemon: pgPokemon,
}).code, 409);

assert.equal(planSelectAbility({
  state: {...baseState, abilitySelections: sel1.nextAbilitySelections},
  actor: {id: 1, role: 'player', trainer_id: 10},
  status: 'active',
  pokemonId: 1,
  abilityId: 102,
  pokemon: pgPokemon,
}).status, 'selected');

// 4. Master chooses for wild Pokemon -> battle ready
const sel2 = planSelectAbility({
  state: {...baseState, abilitySelections: sel1.nextAbilitySelections},
  actor: {id: 99, role: 'master'},
  status: 'active',
  pokemonId: 2,
  abilityId: 202,
  pokemon: wildPokemon,
});
assert.equal(sel2.status, 'selected');
assert.equal(areBattleAbilitiesReady({...baseState, abilitySelections: sel2.nextAbilitySelections}), true);

// 5. View exposes options only to authorized selector
const playerView = buildAbilitySelectionView({
  state: {...baseState, abilitySelections: sel2.nextAbilitySelections},
  master: false,
  trainerId: 10,
  status: 'active',
  rows: [pgPokemon, wildPokemon],
});
assert.equal(playerView.length, 1);
assert.equal(playerView[0].locked, true);
assert.equal(playerView[0].options.length, 2);

const masterView = buildAbilitySelectionView({
  state: {...baseState, abilitySelections: sel2.nextAbilitySelections},
  master: true,
  trainerId: 0,
  status: 'active',
  rows: [pgPokemon, wildPokemon],
});
assert.equal(masterView.find((r) => r.pokemonId === 1).canSelect, false);
assert.equal(masterView.find((r) => r.pokemonId === 1).options.length, 0);
assert.equal(masterView.find((r) => r.pokemonId === 2).canSelect, true);

console.log('battle-ability-selection-planner smoke OK');
