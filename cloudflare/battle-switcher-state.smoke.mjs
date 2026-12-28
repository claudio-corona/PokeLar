import assert from 'node:assert/strict';
import {
  planSwitcherHit,
  planSwitcherInherit,
  planSwitcherOptions,
} from './battle-switcher-state.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, trainerId: 10, active: true, initiative: 7, turnOrder: 2};
const pA2 = {key: 'a2', team: 'A', pokemonId: 2, trainerId: 10, active: false};
const pB = {key: 'b1', team: 'B', pokemonId: 3, trainerId: 20, active: true};

const baseState = {
  round: 2,
  activeKey: 'a1',
  participants: {a1: pA, a2: pA2, b1: pB},
  pending: {},
  switcherRound: {},
  switcherActions: {},
  statEffects: {},
  batonLocks: {},
  pursuitMarks: {},
  pursuitEvents: {},
};

// 1. Options blocked by suction-cups on forced switch unless breaker
assert.deepEqual(planSwitcherOptions({
  state: baseState,
  member: pB,
  card: {hpCurrent: 6, abilities: ['suction-cups']},
  forced: true,
  breaker: false,
  replacements: {4: 'Bench'},
}), {});

assert.deepEqual(planSwitcherOptions({
  state: baseState,
  member: pB,
  card: {hpCurrent: 6, abilities: ['suction-cups']},
  forced: true,
  breaker: true,
  replacements: {4: 'Bench'},
}), {4: 'Bench'});

// 2. Inherit copies initiative & merges switcherBudgets group
const inh = planSwitcherInherit({
  state: {round: 2, activeKey: 'a1', participants: baseState.participants},
  member: pA,
  enteringKey: 'a2',
});
assert.equal(inh.nextParticipants.a2.initiative, 7);
assert.equal(inh.nextParticipants.a2.readyRound, 2);
assert.equal(inh.nextActiveKey, 'a2');
assert.equal(inh.nextSwitcherBudgets.groups.a1, 'a1');
assert.equal(inh.nextSwitcherBudgets.groups.a2, 'a1');

// 3. Baton Pass transfers attribute increases & records batonLocks + refunds action
const bpRules = {
  mechanicsProfile: {
    version: 1,
    mechanics: [{kind: 'switcher', recipient: 'user', transferAttributeIncreases: true, refundAction: true}],
  },
};
const bp = planSwitcherHit({
  state: {
    ...baseState,
    statEffects: {a1: {str: {up: 2}, defense: {up: 1}}},
  },
  pending: {id: 'act-bp', key: 'a1', targets: ['a1'], counted: true},
  rules: bpRules,
  source: pA,
  victim: pA,
  sourceCard: {hpCurrent: 8},
  victimCard: {hpCurrent: 8},
  options: {'a2': 'Ally 2'},
  switcherChoice: 'a2',
  enteringKey: 'a2',
  breaker: false,
  countsActionIn: true,
});
assert.equal(bp.applied, true);
assert.equal(bp.nextStatEffects.a2.str.up, 2);
assert.equal(bp.nextStatEffects.a1.str.up, undefined);
assert.equal(bp.nextStatEffects.a1.defense.up, 1); // non-attribute NOT transferred
assert.equal(bp.nextBatonLocks[1], 2);
assert.equal(bp.refundCountsAction, false);
assert.deepEqual(bp.locationExits, [{key: 'a1', outcome: 'recalled'}]);
assert.deepEqual(bp.locationEntries, [{key: 'a2'}]);

// 4. Shed Tail KO guard requires Master exception
const stRules = {
  mechanicsProfile: {
    version: 1,
    mechanics: [{kind: 'switcher', recipient: 'user', selfDamage: 4, decoyHp: 2}],
  },
};
const stBlocked = planSwitcherHit({
  state: baseState,
  pending: {id: 'act-st', key: 'a1', targets: ['a1']},
  rules: stRules,
  source: pA,
  victim: pA,
  sourceCard: {hpCurrent: 4},
  options: {a2: 'Ally 2'},
  switcherChoice: 'a2',
  breaker: false,
});
assert.equal(stBlocked.applied, false);
assert.equal(stBlocked.createSubstitute, null);

const stOk = planSwitcherHit({
  state: baseState,
  pending: {id: 'act-st2', key: 'a1', targets: ['a1']},
  rules: stRules,
  source: pA,
  victim: pA,
  sourceCard: {hpCurrent: 4},
  options: {a2: 'Ally 2'},
  switcherChoice: 'a2',
  switcherDecoyException: true,
  breaker: false,
});
assert.equal(stOk.applied, true);
assert.deepEqual(stOk.createSubstitute, {payerKey: 'a1', recipientKey: 'a2', cost: 4, decoyHp: 2, exception: true});

// 5. allowEntryReaction retargets parent pending action to entering ally
const er = planSwitcherHit({
  state: {
    ...baseState,
    pending: {parent: {id: 'parent', key: 'b1', targets: ['a1'], originalTargets: ['a1'], shields: {a1: true}}},
  },
  pending: {id: 'act-er', key: 'a1', targets: ['a1'], reactionTo: 'parent'},
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'switcher', recipient: 'user', allowEntryReaction: true}]}},
  source: pA,
  victim: pA,
  sourceCard: {hpCurrent: 8},
  options: {a2: 'Ally 2'},
  switcherChoice: 'a2',
  breaker: false,
});
assert.deepEqual(er.nextPending.parent.targets, ['a2']);
assert.equal(er.nextPending.parent.shields.a1, undefined);

// 6. Chilly Reception snow weather + Pursuit faint stops switch
const cr = planSwitcherHit({
  state: {...baseState, pursuitMarks: {1: true}},
  pending: {id: 'act-cr', key: 'a1', targets: ['a1']},
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'switcher', recipient: 'user'}, {kind: 'switcherWeather'}]}},
  source: pA,
  victim: pA,
  sourceCard: {hpCurrent: 2}, // Pursuit deals 2 -> faint!
  options: {a2: 'Ally 2'},
  switcherChoice: 'a2',
  breaker: false,
});
assert.equal(cr.setWeatherSnow, true);
assert.equal(cr.pursuitMember.trigger, true);
assert.equal(cr.pursuitMember.delta, -2);
assert.equal(cr.applied, false);

console.log('battle-switcher-state smoke OK');
