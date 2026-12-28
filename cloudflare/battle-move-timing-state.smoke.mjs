import assert from 'node:assert/strict';
import {
  planActionWillCost,
  planChainAttempt,
  planChainHit,
  planChargeOnHit,
  planChargePrepare,
  planOngoingTick,
  planTimingCleanup,
} from './battle-move-timing-state.ts';

const baseState = {
  round: 2,
  turnSequence: 3,
  participants: {
    a1: {key: 'a1', team: 'A', pokemonId: 1, active: true},
    b1: {key: 'b1', team: 'B', pokemonId: 2, active: true},
  },
  combatEffects: {},
  effects: {},
};

// 1. Chain attempt & hit with repeatConditionLimit and chainReward
const chainRules = {
  slug: 'triple-axel',
  mechanicsProfile: {
    version: 1,
    mechanics: [
      {kind: 'recordMoveSuccess'},
      {kind: 'repeatConditionLimit', chanceDice: 2},
      {kind: 'chainReward', successfulHits: 2, effect: {kind: 'grantMoveProperty'}},
    ],
  },
};

const a1 = planChainAttempt({
  state: baseState,
  pending: {key: 'a1', move: {id: 55}, targets: ['b1']},
  rules: chainRules,
});
assert.equal(a1.applied, true);
assert.equal(a1.nextPending.move.repeatAttempt, 1);

const h1 = planChainHit({
  state: {...baseState, combatEffects: a1.nextCombatEffects},
  pending: a1.nextPending,
  rules: chainRules,
  faces: [6, 2],
});
assert.equal(h1.nextCombatEffects.a1.recordedMoves['triple-axel'], 2);
assert.equal(h1.events[0].applied, true);

const h2 = planChainHit({
  state: {...baseState, combatEffects: h1.nextCombatEffects},
  pending: a1.nextPending,
  rules: chainRules,
  faces: [6, 6],
});
assert.equal(h2.events[0].applied, false); // repeatConditionLimit blocks 2nd flinch
assert.equal(h2.nextCombatEffects.a1.highCriticalScene, true); // chainReward at 2 hits

// 2. Charge prepare + on-hit retaliation
const chargeRules = {
  slug: 'beak-blast',
  name_it: 'Cannonbecco',
  mechanicsProfile: {
    version: 1,
    mechanics: [
      {
        kind: 'charge',
        chargeActions: 2,
        onChargeStart: {effects: [{kind: 'stat', stat: 'spe', amount: 1}]},
        whileCharging: {kind: 'contactRetaliation'},
      },
    ],
  },
};
const cp = planChargePrepare({
  state: baseState,
  pending: {key: 'a1', move: {id: 99}, targets: ['b1']},
  sourceKey: 'a1',
  rules: chargeRules,
});
assert.equal(cp.nextCombatEffects.a1.charge.remaining, 1);
assert.equal(cp.startEffects.length, 1);

const ret = planChargeOnHit({
  state: {combatEffects: cp.nextCombatEffects},
  targetKey: 'a1',
  move: {category: 'physical'},
  rules: {slug: 'tackle', properties_text: 'contatto'},
  attacker: {},
});
assert.equal(ret.apply, true);
assert.equal(ret.condition, 'Scottatura II');
assert.equal(ret.recipient, 'attacker');

// 3. Action Will cost (Roar of Time / Fragortempo)
const willState = {
  round: 2,
  combatEffects: {a1: {actionWillCost: {amount: 2, untilRound: 3}}},
};
assert.equal(planActionWillCost({state: willState, participantKey: 'a1', pokemonId: 1, actionKind: 'pass', willCurrent: 0}).status, 'noop');
assert.equal(planActionWillCost({state: willState, participantKey: 'a1', pokemonId: 1, actionKind: 'move', willCurrent: 1}).status, 'error');
const sp = planActionWillCost({state: willState, participantKey: 'a1', pokemonId: 1, actionKind: 'move', willCurrent: 2});
assert.equal(sp.status, 'spend');
assert.equal(sp.spentLast, true);

// 4. Ongoing tick with extraFlatDamage, dedupe, and pending_roll
const ogState = {
  round: 2,
  combatEffects: {
    b1: {ongoingDamage: {sourceKey: 'a1', move: 'g-max-wildfire', dice: 3, remaining: 1, damageType: 'fire', extraFlatDamage: {types: ['grass'], amount: 2}}},
  },
};
assert.equal(planOngoingTick({state: ogState, participantKey: 'b1'}).status, 'pending_roll');
const og = planOngoingTick({state: ogState, participantKey: 'b1', pokemonTypes: 'grass', roll: [4, 5, 1]});
assert.equal(og.status, 'applied');
assert.equal(og.amount, 4); // 2 successes + 2 extra grass damage
assert.equal(og.nextCombatEffects.b1.ongoingDamage, undefined); // removed at remaining=0

// 5. Cleanup on faint & sceneEnded
const clean = planTimingCleanup({
  state: {
    ...baseState,
    sceneEnded: true,
    batonLocks: {1: 2},
    combatEffects: {
      a1: {charge: {remaining: 1}, highCriticalScene: true, moveChains: {'1:0:55:b1': {attempts: 1}}},
    },
    effects: {
      'ongoing-block:b1': {timingBlock: true, linkedTarget: 'b1', protectedKey: 'b1'},
      'keep': {timingBlock: false},
    },
  },
  cardsByPokemonId: {1: {hpCurrent: 5}, 2: {hpCurrent: 0}},
});
assert.equal(clean.nextEffects['ongoing-block:b1'], undefined);
assert.ok(clean.nextEffects.keep);
assert.equal(clean.nextCombatEffects.a1.charge, undefined);
assert.equal(clean.nextCombatEffects.a1.highCriticalScene, undefined);
assert.ok(clean.clearSceneKeys.includes('rechargeDebts'));

// Input immutability
assert.deepEqual(baseState.combatEffects, {});

console.log('battle-move-timing-state smoke OK');
