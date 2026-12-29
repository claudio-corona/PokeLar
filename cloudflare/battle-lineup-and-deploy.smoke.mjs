import assert from 'node:assert/strict';
import {
  computeTurnOrder,
  findLineupTrainer,
  hasOrdinaryTurn,
  planApplyZoneBoundary,
  planDeployQuote,
  planLineupCost,
  planRequestDeploy,
  planRequestRecall,
  validateOfficialLineup,
  validateRecallMember,
} from './battle-lineup-and-deploy.ts';

const trainer = { key: 't1', name: 'Ash', kind: 'trainer', team: 'A', active: true, trainerId: 7, inArena: false };
const p1 = { key: 'p1', name: 'Pikachu', kind: 'pokemon', team: 'A', active: true, pokemonId: 10, trainerId: 7, initiative: 8 };
const p2 = { key: 'p2', name: 'Charizard', kind: 'pokemon', team: 'A', active: true, pokemonId: 11, trainerId: 7, initiative: 6 };
const p3 = { key: 'p3', name: 'Bulbasaur', kind: 'pokemon', team: 'A', active: true, pokemonId: 12, trainerId: 7, initiative: 4 };

// 1. validateOfficialLineup
assert.equal(validateOfficialLineup({ official: false, participants: { t1: { ...trainer, inArena: true }, p1, p2, p3 } }).ok, true);
assert.equal(
  validateOfficialLineup({ official: true, participants: { t1: { ...trainer, inArena: true }, p1 } }).error.code,
  'official_trainer_in_arena',
);
assert.equal(
  validateOfficialLineup({ official: true, participants: { t1: trainer, p1, p2, p3 } }).error.code,
  'official_pokemon_limit',
);
assert.equal(
  validateOfficialLineup({ official: true, participants: { t1: trainer, p1, p2 } }).ok,
  true,
);

// 2. planLineupCost (first 2 free outside arena, charged in arena)
const c1 = planLineupCost({ participants: { t1: trainer }, lineupChanges: {} }, 7, 1);
assert.equal(c1.cost, 0);
assert.equal(c1.nextLineupChanges['7'], 1);
const c2 = planLineupCost({ participants: { t1: trainer }, lineupChanges: { 7: 2 } }, 7, 2);
assert.equal(c2.cost, 2);
const cArena = planLineupCost({ participants: { t1: { ...trainer, inArena: true } }, lineupChanges: {} }, 7, 1);
assert.equal(cArena.cost, 1);

// 3. planDeployQuote & planRequestDeploy
const state = {
  round: 1,
  activeKey: 't1',
  participants: { t1: trainer, p1 },
  lineupChanges: { 7: 2 },
  pending: {},
};
assert.deepEqual(planDeployQuote({ state, trainer, operations: 1 }), {
  ok: true,
  charges: [{ key: 't1', cost: 1 }],
});
const dep = planRequestDeploy({
  state,
  roundEvents: [],
  trainerId: 7,
  trainerHpCurrent: 6,
  pokemonId: 12,
  pokemonName: 'Bulbasaur',
  requestId: 'd1',
});
assert.equal(dep.ok, true);
assert.equal(dep.event.label, 'Metti in campo · Bulbasaur');
assert.equal(dep.nextPending.d1.lineupOperations, 1);
assert.equal(
  planRequestDeploy({
    state: { ...state, pending: dep.nextPending },
    roundEvents: [],
    trainerId: 7,
    trainerHpCurrent: 6,
    pokemonId: 12,
    pokemonName: 'Bulbasaur',
    requestId: 'd2',
  }).error.code,
  'duplicate_deploy',
);

// 4. validateRecallMember, findLineupTrainer & planRequestRecall (switch)
assert.equal(findLineupTrainer(state, p1).trainer.key, 't1');
assert.equal(
  validateRecallMember({ state, trainer, key: 'p1', switchBlockReason: 'Bloccocampo' }).error.code,
  'switch_blocked',
);
const sw = planRequestRecall({
  state,
  roundEvents: [],
  source: p1,
  trainerHpCurrent: 6,
  kind: 'switch',
  deployPokemonId: 12,
  deployPokemonName: 'Bulbasaur',
  requestId: 's1',
});
assert.equal(sw.ok, true);
assert.equal(sw.nextPending.s1.lineupOperations, 2);
assert.equal(sw.event.label, 'Cambio · Pikachu → Bulbasaur');
assert.equal(
  planRequestRecall({
    state,
    roundEvents: [],
    source: p1,
    trainerHpCurrent: 6,
    kind: 'withdraw',
    reactionTo: 'atk1',
    requestId: 's2',
  }).error.code,
  'reaction_not_allowed',
);

// 5. hasOrdinaryTurn, planApplyZoneBoundary & computeTurnOrder
assert.equal(hasOrdinaryTurn(trainer), false);
assert.equal(hasOrdinaryTurn({ ...trainer, inArena: true }), true);
assert.equal(hasOrdinaryTurn({ ...trainer, inArena: true, coverTurnDeferred: true }), false);

const zb = planApplyZoneBoundary({
  official: false,
  participants: {
    t1: { ...trainer, pendingArena: true, coverRef: 'rock', coverLocated: 'rock', coverTurnDeferred: true },
  },
});
assert.equal(zb.t1.inArena, true);
assert.equal(zb.t1.coverRef, undefined);
assert.equal(zb.t1.coverTurnDeferred, undefined);

const order = computeTurnOrder({ p1, p2, p3, t1: trainer });
assert.deepEqual(order, ['p1', 'p2', 'p3']);
assert.deepEqual(computeTurnOrder({ p1, p2, p3, t1: trainer }, true), ['p3', 'p2', 'p1']);

console.log('battle-lineup-and-deploy smoke OK');
