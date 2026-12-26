import assert from 'node:assert/strict';
import {
  applyFateRoll,
  battlePainPenaltyFromVitals,
  planSpendWill,
  readWillState
} from './battle-will-helpers.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

assert.equal(battlePainPenaltyFromVitals({ hpCurrent: 1, hpMax: 8 }), 3);
assert.equal(battlePainPenaltyFromVitals({ hpCurrent: 4, hpMax: 8 }), 1);
assert.equal(battlePainPenaltyFromVitals({ hpCurrent: 5, hpMax: 8 }), 0);

const state = deepFreeze({
  round: 2,
  will: { 'p:1': { round: 2, painIgnored: 0, spentLast: false, roundMode: null } }
});
assert.deepEqual(readWillState(state, 'p:1'), { painIgnored: 0, spentLast: false, roundMode: null });
assert.deepEqual(readWillState({ round: 3, will: state.will }, 'p:1'), { painIgnored: 0, spentLast: false, roundMode: null });

const member = deepFreeze({ key: 'p:1', name: 'Pikachu', trainerId: 2, active: true });
const vitals = deepFreeze({ hpCurrent: 4, hpMax: 8, willCurrent: 1, willMax: 3 });

const painPlan = planSpendWill(state, member, vitals, 'pain');
assert.equal(painPlan.status, 'ok');
assert.equal(painPlan.willAfter, 0);
assert.equal(painPlan.nextWillEntry.spentLast, true);
assert.equal(painPlan.nextWillEntry.painIgnored, 1);

const rerollState = deepFreeze({ round: 2, will: { 'p:1': { round: 2, painIgnored: 0, spentLast: false, roundMode: 'reroll' } } });
assert.equal(planSpendWill(rerollState, member, vitals, 'fate').status, 'blocked');
assert.equal(planSpendWill(state, member, { ...vitals, hpCurrent: 0 }, 'fate').status, 'blocked');
assert.equal(planSpendWill(state, member, vitals, 'invalid').status, 'blocked');

const baseRoll = deepFreeze({
  mode: 'digital',
  pool: 3,
  faces: [1, 2, 4],
  successes: 1,
  automatic: 0,
  difficulty: 1,
  painPenalty: 1,
  passed: false
});
const fateRoll = applyFateRoll(baseRoll);
assert.equal(fateRoll.willFate, true);
assert.equal(fateRoll.automatic, 1);
assert.equal(fateRoll.effectiveSuccesses, 1); // Protected from pain penalty!
assert.equal(fateRoll.passed, true);
assert.equal(baseRoll.automatic, 0); // Input untouched.
