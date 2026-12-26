import assert from 'node:assert/strict';
import {
  applyFlinchState,
  canAttemptAttractionRecovery,
  isConditionBlockingAction,
  isInfatuatedAgainst
} from './battle-conditions-helpers.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const state = deepFreeze({
  round: 2,
  turnSequence: 5,
  participants: {
    'p:1': { key: 'p:1', team: 'blu', active: true },
    'p:2': { key: 'p:2', team: 'rosso', active: true },
    'p:3': { key: 'p:3', team: 'rosso', active: true }
  },
  conditions: {
    'p:1': { attraction: { sourceKey: 'p:2', clearTurn: 4, lastTest: '2:5' } },
    'p:3': { sleep: { origin: 'Ipnosi' } }
  },
  flinchRound: {},
  combatEffects: {}
});

assert.equal(isInfatuatedAgainst(state, 'p:1', 'p:2'), true);
assert.equal(isInfatuatedAgainst(state, 'p:1', 'p:3'), true); // Same team as loved.
assert.equal(isInfatuatedAgainst(state, 'p:1', 'p:1'), false);
assert.equal(isInfatuatedAgainst({ ...state, turnSequence: 4 }, 'p:1', 'p:2'), false); // Cleared this turn.

const flinch = applyFlinchState(state, 'p:1', ['Cuordeciso']);
assert.equal(flinch.flinchRound['p:1'], 2);
assert.equal(flinch.steadfastBoosted, true);
assert.deepEqual(flinch.abilityStats.steadfast, { dex: 1 });
assert.equal(state.flinchRound['p:1'], undefined); // Input untouched.

assert.equal(isConditionBlockingAction(state, 'p:3', 'move', () => false), 'sleep');
assert.equal(isConditionBlockingAction(state, 'p:3', 'move', () => true), null);
assert.equal(isConditionBlockingAction(state, 'p:3', 'pass', () => false), null);

assert.equal(canAttemptAttractionRecovery(state, 'p:1').allowed, false);
assert.equal(canAttemptAttractionRecovery({ ...state, turnSequence: 6 }, 'p:1').allowed, true);
assert.equal(canAttemptAttractionRecovery(state, 'p:2').allowed, false);
