import assert from 'node:assert/strict';
import {
  closeoutCounterPool,
  enforceCloseoutEncore,
  findCloseoutPartner,
  planCloseoutArm,
  planCloseoutEncore,
  planCloseoutLifeDewRound,
  planCloseoutSleepTalk,
  planCloseoutTrigger,
  planCloseoutVenomDrench,
} from './battle-closeout-runtime.ts';

const pA = {key: 'a1', name: 'Wobbuffet', team: 'A', pokemonId: 1, active: true};
const pA2 = {key: 'a2', name: 'Plusle', team: 'A', pokemonId: 2, active: true};
const pB = {key: 'b1', name: 'Machamp', team: 'B', pokemonId: 3, active: true};

const baseState = {
  round: 2,
  participants: {a1: pA, a2: pA2, b1: pB},
  pending: {},
  closeout: {},
  combatEffects: {a1: {switchGeneration: 1}},
  statEffects: {},
};

// 1. Counter pool
assert.equal(closeoutCounterPool({pool: 5, special: false}, 'lastPhysical'), 7);
assert.equal(closeoutCounterPool({pool: 5, special: true}, 'lastPhysical'), null);
assert.equal(closeoutCounterPool({pool: 4, special: true}, 'lastSpecial'), 6);

// 2. Venom Drench lowers str/spe/dex only if poisoned/toxic
const vd = planCloseoutVenomDrench({
  state: {...baseState, closeout: {3: {venomDrench: {round: 2, source: 'a1'}}}},
  member: pB,
  card: {statusCondition: 'Avvelenamento'},
});
assert.equal(vd.triggered, true);
assert.equal(vd.statChanges.length, 3);
assert.equal(vd.nextStatEffects.b1.str.down, -1);
assert.equal(vd.nextCloseout['3'].venomDrench, undefined);

// 3. Life Dew round healing & expiry
const ld = planCloseoutLifeDewRound({
  ...baseState,
  closeout: {1: {lifeDew: 2}, 2: {lifeDew: 3}},
});
assert.equal(ld.healTargets.length, 2);
assert.equal(ld.nextCloseout['1'].lifeDew, undefined);
assert.equal(ld.nextCloseout['2'].lifeDew, 3);

// 4. Synchronized partner (Pledges)
assert.equal(findCloseoutPartner({
  ...baseState,
  pending: {p1: {id: 'p1', key: 'a2', move: {closeoutRound: true}}},
}, pA), 'p1');

// 5. Bide arm & 2-hit trigger with 2x loss pool
const armed = planCloseoutArm({
  state: baseState,
  source: pA,
  pending: {id: 'bide1', key: 'a1', targets: ['b1'], move: {closeoutPreparation: true}},
  mode: 'bide',
});
const t1 = planCloseoutTrigger({
  state: {...baseState, closeout: armed},
  source: pB,
  victim: pA,
  impact: {id: 'hit1', key: 'b1', move: {category: 'physical'}},
  rules: {},
  loss: 2,
  hpByKey: {a1: 6, b1: 8},
});
assert.equal(t1.triggered, false);
const t2 = planCloseoutTrigger({
  state: {...baseState, closeout: t1.nextCloseout},
  source: pB,
  victim: pA,
  impact: {id: 'hit2', key: 'b1', move: {category: 'physical'}},
  rules: {},
  loss: 3,
  hpByKey: {a1: 3, b1: 8},
});
assert.equal(t2.triggered, true);
assert.equal(t2.nextPending['bide1-rilascio'].move.closeoutBidePool, 10);

// 6. Encore capture & enforcement
const enc = planCloseoutEncore({
  state: baseState,
  target: pB,
  previousRoundEvents: [
    {key: 'b1', countsAction: true, decision: 'confirm', actionKind: 'move', actionMoveId: 77, actionReaction: false},
  ],
});
assert.equal(enc.applied, true);
assert.equal(enforceCloseoutEncore({
  state: {...baseState, closeout: enc.nextCloseout},
  member: pB,
  kind: 'move',
  moveId: 88,
  reaction: false,
}).ok, false);
assert.equal(enforceCloseoutEncore({
  state: {...baseState, closeout: enc.nextCloseout},
  member: pB,
  kind: 'move',
  moveId: 77,
  reaction: false,
}).ok, true);

// 7. Sleep Talk deterministic selection
const st = planCloseoutSleepTalk({
  state: baseState,
  member: pA,
  card: {moves: [{id: 1, name: 'Sonnolalia', isLearned: true}, {id: 2, name: 'Specchiovelo', isLearned: true}]},
  sleepTalkMoveId: 1,
  hpByKey: {b1: 5},
  moveIndex: 0,
  targetIndex: 0,
});
assert.deepEqual(st, {status: 'selected', move: 'Specchiovelo', target: 'Machamp'});

console.log('battle-closeout-runtime smoke OK');
