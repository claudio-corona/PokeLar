import assert from 'node:assert/strict';
import {
  buildFusionOptions,
  planAbilityInheritance,
  planApplyFusion,
  planEscapeAbilities,
  planEscapeReplacement,
} from './battle-identity-transitions.ts';

const NOW = 1_700_000_000;

// 1. planEscapeReplacement (wild & trainer, scoped validation, wish inheritance)
const state = {
  participants: {
    w1: { key: 'w1', name: 'Golisopod', team: 'A', active: true, pokemonId: 1 },
    w2: { key: 'w2', name: 'Backup', team: 'A', active: false, pokemonId: 2 },
    e1: { key: 'e1', name: 'Foe', team: 'B', active: true, pokemonId: 3 },
  },
  combatEffects: { w1: { escapeOptions: { w2: 'Backup' } } },
  wishes: { wish1: { slot: true, target: "w1", hp: 3, round: 2 } },
};
const cards = {
  1: { dbId: 1, hpCurrent: 4, hpMax: 10, abilities: [{ name: 'Passoindietro', nameEn: 'Emergency Exit', isActive: true }] },
  2: { dbId: 2, hpCurrent: 8, hpMax: 10, abilities: [] },
  3: { dbId: 3, hpCurrent: 0, hpMax: 10, abilities: [{ name: 'Prepotenza', nameEn: 'Intimidate', isActive: true }] },
};
const snap = JSON.stringify(state);
const rep = planEscapeReplacement({
  state,
  participant: state.participants.w1,
  choice: 'w2',
  cardsByPokemonId: cards,
  scoped: true,
});
assert.equal(rep.ok, true);
assert.equal(rep.enteringKey, 'w2');
assert.equal(rep.nextParticipants.w1.active, false);
assert.equal(rep.nextParticipants.w2.active, true);
assert.equal(rep.nextCombatEffects.w1.escapeOptions, undefined);
assert.equal(rep.nextCombatEffects.w2.switchGeneration, 1);
assert.equal(rep.nextWishes.wish1.target, "w2");
assert.equal(JSON.stringify(state), snap, 'Input state must not mutate');

const badTeam = planEscapeReplacement({
  state,
  participant: state.participants.w1,
  choice: 'e1',
  cardsByPokemonId: cards,
  scoped: true,
});
assert.equal(badTeam.ok, false);
assert.equal(badTeam.code, 409);

// 2. planEscapeAbilities auto-switches when only 1 bench option
const escRes = planEscapeAbilities({
  state: {
    ...state,
    combatEffects: { w1: { escapePriorHp: 8 } },
  },
  previousParticipants: { w1: { active: true }, w2: { active: false }, e1: { active: true } },
  cardsByPokemonId: cards,
});
assert.equal(escRes.events.length, 1);
assert.equal(escRes.events[0], 'Golisopod · Passoindietro · rientra nella Poké Ball');
assert.equal(escRes.nextParticipants.w1.active, false);
assert.equal(escRes.nextParticipants.w2.active, true);

// 3. planAbilityInheritance (Receiver & Power of Alchemy with explicit nowUnixSeconds)
const inhState = {
  participants: {
    f1: { key: 'f1', name: 'Fainted', team: 'A', active: true, pokemonId: 10 },
    r1: { key: 'r1', name: 'Passimian', team: 'A', active: true, pokemonId: 20 },
  },
  combatEffects: {},
};
const inhCards = {
  10: {
    dbId: 10,
    hpCurrent: 0,
    abilities: [
      { name: 'Ricezione', nameEn: 'Receiver', isActive: true },
      { name: 'Prepotenza', nameEn: 'Intimidate', isActive: true },
    ],
  },
  20: {
    dbId: 20,
    hpCurrent: 10,
    abilities: [{ name: 'Ricezione', nameEn: 'Receiver', isActive: true }],
    battleProfile: {},
  },
};
const inhRes = planAbilityInheritance({ state: inhState, cardsByPokemonId: inhCards, nowUnixSeconds: NOW });
assert.deepEqual(inhRes.messages, ['Passimian · Ricezione']);
assert.equal(inhRes.profileWrites[0].dbId, 20);
assert.equal(inhRes.profileWrites[0].battleProfile.battleInheritedActive, 'intimidate');
assert.equal(inhRes.profileWrites[0].battleProfile.battleInheritedAbilities.intimidate.expiresAt, NOW + 86400);

// Duplicate run is skipped via inheritanceHandled
const inhDup = planAbilityInheritance({
  state: { ...inhState, combatEffects: inhRes.nextCombatEffects },
  cardsByPokemonId: inhCards,
  nowUnixSeconds: NOW,
});
assert.equal(inhDup.messages.length, 0);

// 4. buildFusionOptions & planApplyFusion (Calyrex + Spectrier)
const fusState = {
  participants: {
    c1: { key: 'c1', name: 'Calyrex', team: 'A', active: true, pokemonId: 898 },
    s1: { key: 's1', name: 'Spectrier', team: 'A', active: true, pokemonId: 897 },
  },
  combatEffects: {},
};
const fusCards = {
  898: {
    dbId: 898,
    dexNumber: '#898',
    hpCurrent: 10,
    abilities: [
      { name: 'Sintonia Equina', nameEn: 'As One', isActive: true },
      { name: 'Agitazione', nameEn: 'Unnerve', isActive: false },
    ],
    moves: [{ id: 1, moveId: 100, name: 'Psichico', isLearned: true }],
  },
  897: {
    dbId: 897,
    dexNumber: 897,
    hpCurrent: 10,
    abilities: [{ name: 'Nitrito Tetro', nameEn: 'Grim Neigh', isActive: true }],
    moves: [
      { id: 2, moveId: 100, name: 'Psichico', isLearned: true },
      { id: 3, moveId: 200, name: 'Palla Ombra', isLearned: true },
    ],
  },
};
const fusOpts = buildFusionOptions({ state: fusState, participant: fusState.participants.c1, pokemon: fusCards[898], cardsByPokemonId: fusCards });
assert.deepEqual(fusOpts, { 's1|1|0': 'Spectrier · Agitazione + Nitrito Tetro' });

const fusRes = planApplyFusion({
  state: fusState,
  participant: fusState.participants.c1,
  pokemon: fusCards[898],
  choice: 's1|1|0',
  cardsByPokemonId: fusCards,
});
assert.equal(fusRes.ok, true);
assert.equal(fusRes.form, 'calyrex-shadow-rider');
assert.equal(fusRes.nextParticipants.s1.active, false);
assert.equal(fusRes.nextCombatEffects.c1.fusionUsed, true);
assert.equal(fusRes.nextTransformations['898'].moves.length, 2, 'Shared learned moves deduplicated');
assert.equal(fusRes.nextAbilityOverrides['898'].length, 2);

console.log('battle-identity-transitions smoke OK');
