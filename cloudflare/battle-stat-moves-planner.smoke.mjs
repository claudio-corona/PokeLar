import assert from 'node:assert/strict';
import {
  computeAdjustedStatChange,
  planCopyAbilityIncreases,
  planCopyOpportunist,
  resolveBattleObedience,
} from './battle-stat-moves-planner.ts';

// 1. resolveBattleObedience
assert.equal(resolveBattleObedience({ trainerId: null, pokemonRank: 5, ownerRank: 1 }), 'none');
assert.equal(resolveBattleObedience({ trainerId: 7, pokemonRank: 1, ownerRank: 3 }), 'none');

// 2. computeAdjustedStatChange
assert.equal(computeAdjustedStatChange({ abilities: ['hyper-cutter'] }, 'str', -1, true), 0);
assert.equal(computeAdjustedStatChange({ abilities: ['hyper-cutter'] }, 'str', -1, false), -1);
assert.equal(computeAdjustedStatChange({ abilities: ['full-metal-body'] }, 'dex', -2, true), 0);
assert.equal(computeAdjustedStatChange({ abilities: ['big-pecks'] }, 'defense', -1, false), 0);
assert.equal(computeAdjustedStatChange({ abilities: ['clear-body'] }, 'spe', 2, true), 0);
assert.equal(computeAdjustedStatChange({ abilities: ['white-smoke'] }, 'spe', 2, true), 2);
assert.equal(computeAdjustedStatChange({ abilities: ['white-smoke'] }, 'spe', -2, true), 0);
assert.equal(computeAdjustedStatChange({ abilities: ['contrary'] }, 'str', 1, false), -1);
assert.equal(computeAdjustedStatChange({ abilities: ['simple'] }, 'str', 1, false), 2);
assert.equal(computeAdjustedStatChange({ abilities: ['simple'] }, 'str', -1, false), -2);
assert.equal(computeAdjustedStatChange({ abilities: ['contrary', 'simple'] }, 'str', 1, false), -2);
assert.equal(computeAdjustedStatChange({ abilities: ['simple'] }, 'defense', 1, false), 1);

// 3. planCopyOpportunist
const participants = {
  p1: { key: 'p1', team: 'A', active: true, pokemonId: 1 },
  o1: { key: 'o1', team: 'B', active: true, pokemonId: 2 },
  o2: { key: 'o2', team: 'B', active: true, pokemonId: 3 },
};
const cards = {
  1: { dbId: 1, hpCurrent: 10, abilities: [] },
  2: { dbId: 2, hpCurrent: 10, abilities: ['opportunist'] },
  3: { dbId: 3, hpCurrent: 0, abilities: ['opportunist'] },
};
const opp = planCopyOpportunist({
  participants,
  combatEffects: { o1: { abilityStats: { opportunist: { str: 1 } } } },
  cardsByPokemonId: cards,
  recipient: participants.p1,
  stat: 'str',
  amount: 2,
});
assert.equal(opp.o1.abilityStats.opportunist.str, 2);
assert.equal(opp.o2, undefined);

const oppLower = planCopyOpportunist({
  participants,
  combatEffects: opp,
  cardsByPokemonId: cards,
  recipient: participants.p1,
  stat: 'str',
  amount: 1,
});
assert.equal(oppLower.o1.abilityStats.opportunist.str, 2, 'must keep max');

// 4. planCopyAbilityIncreases (both passive delta and abilityStats delta)
const copied = planCopyAbilityIncreases({
  participants,
  beforeCombatEffects: { p1: { abilityStats: { download: { spe: 1 } } } },
  afterCombatEffects: {
    p1: { abilityStats: { download: { spe: 2 }, opportunist: { vit: 5 } } },
  },
  cardsByPokemonId: cards,
  pastPassives: { p1: { str: 0 } },
  currentPassives: { p1: { str: 3 } },
});
assert.equal(copied.o1.abilityStats.opportunist.spe, 2);
assert.equal(copied.o1.abilityStats.opportunist.str, 3);
assert.equal(copied.o1.abilityStats.opportunist.vit, undefined, 'must not chain-copy opportunist');

console.log('battle-stat-moves-planner smoke OK');
