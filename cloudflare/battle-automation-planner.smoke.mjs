import assert from 'node:assert/strict';
import {
  actionLimitForKey,
  isBattleCarried,
  planAutoDefenses,
  planAutoFate,
  planAutoMoveStep,
  previewFateOutcome,
  sanitizeDigitalCommand,
} from './battle-automation-planner.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};

const baseState = {
  round: 2,
  participants: {a1: pA, b1: pB},
  pending: {},
  combatRules: {actionLimit: 4, autoRoll: true, autoPass: true},
  combatEffects: {},
};

// 1. Action limit & carried
assert.equal(actionLimitForKey(baseState, 'a1'), 4);
assert.equal(actionLimitForKey({...baseState, finishedActions: {a1: true}}, 'a1'), 0);
assert.equal(isBattleCarried({combatEffects: {a1: {charge: {slug: 'sky-drop', targets: ['b1']}}}}, 'b1'), true);
assert.equal(isBattleCarried(baseState, 'b1'), false);

// 2. Digital command strips manual roll faces/successes
const cmd = sanitizeDigitalCommand({
  action: 'submit',
  kind: 'move',
  roll: {mode: 'manual', faces: [6, 6], successes: 2, jumpFly: true},
  damageRoll: {mode: 'manual', automatic: true, faces: [5]},
});
assert.equal(cmd.roll.mode, 'digital');
assert.equal(cmd.roll.jumpFly, true);
assert.equal(cmd.roll.faces, undefined);
assert.equal(cmd.damageRoll.automatic, undefined);

// 3. Auto defenses allows evade & early reaction moves, blocks asleep except snore/sleep-talk
const defs = planAutoDefenses({
  state: baseState,
  attack: {id: 'atk', key: 'a1', kind: 'move', move: {category: 'physical'}},
  attackRules: {},
  key: 'b1',
  card: {hpCurrent: 6, statusCondition: 'Sano', moves: [{id: 1, isLearned: true, category: 'physical'}]},
  defenseOptions: ['evade', 'clash'],
});
assert.deepEqual(defs, ['evade', 'clash']);

const asleepDefs = planAutoDefenses({
  state: baseState,
  attack: {id: 'atk', key: 'a1', kind: 'move', move: {category: 'physical'}},
  attackRules: {},
  key: 'b1',
  card: {hpCurrent: 6, statusCondition: 'Sonno', moves: [{id: 2, isLearned: true, slug: 'snore', category: 'special'}]},
  defenseOptions: ['evade'],
  moveReactionRule: () => ({timing: 'early', number: 6}),
});
assert.deepEqual(asleepDefs, ['move']);

// 4. Fate preview detects accuracy flip & critical flip
assert.equal(previewFateOutcome({
  pending: {id: 'p1', key: 'a1', kind: 'move', targets: ['b1'], roll: {pool: 3, faces: [1, 2, 3], automatic: 0, successes: 0, difficulty: 1, passed: false}},
  targetAccuracy: (p) => p.roll.effectiveSuccesses ?? p.roll.successes,
}), 'Precisione riuscita');

assert.equal(planAutoFate({
  state: baseState,
  pending: {id: 'p1', key: 'a1', kind: 'move', targets: ['b1'], roll: {pool: 3, faces: [1, 2, 3], automatic: 0, successes: 0, difficulty: 1, passed: false}},
  vitals: {hpCurrent: 5, willCurrent: 2},
  fateOutcome: 'Precisione riuscita',
}), true);

assert.equal(planAutoFate({
  state: {...baseState, will: {a1: {round: 2, roundMode: 'reroll'}}},
  pending: {id: 'p1', key: 'a1', kind: 'move', targets: ['b1'], roll: {pool: 3, faces: [1, 2, 3], automatic: 0, successes: 0, difficulty: 1, passed: false}},
  vitals: {hpCurrent: 5, willCurrent: 2},
  fateOutcome: 'Precisione riuscita',
}), false);

// 5. Auto move step resolves miss, asks fate, rolls damage
const miss = planAutoMoveStep({
  state: {
    ...baseState,
    pending: {p1: {id: 'p1', key: 'a1', kind: 'move', targets: ['b1'], move: {category: 'physical'}, roll: {pool: 3, faces: [1, 2, 3], automatic: 0, successes: 0, difficulty: 1, passed: false}}},
  },
  inspectPending: () => ({targetAccuracy: () => 0}),
});
assert.deepEqual(miss, {action: 'resolve', pendingId: 'p1', targetKey: 'b1', decision: 'fail'});

const dmg = planAutoMoveStep({
  state: {
    ...baseState,
    pending: {p1: {id: 'p1', key: 'a1', kind: 'move', targets: ['b1'], move: {category: 'physical'}, roll: {pool: 3, successes: 2, difficulty: 1, passed: true}}},
  },
  inspectPending: () => ({targetAccuracy: () => 2, hasComputableDamage: true}),
});
assert.deepEqual(dmg, {action: 'roll_damage', pendingId: 'p1', targetKey: 'b1', roll: {mode: 'digital'}});

console.log('battle-automation-planner smoke OK');
