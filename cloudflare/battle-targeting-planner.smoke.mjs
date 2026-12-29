import assert from 'node:assert/strict';
import {
  clashScopeAllows,
  computeAreaTargets,
  isExposedTrainer,
  isMoveRecipient,
  isTargetAllowed,
  validateMoveTargets,
} from './battle-targeting-planner.ts';

const p1 = { key: 'p1', team: 'A', active: true, pokemonId: 1 };
const p2 = { key: 'p2', team: 'A', active: true, pokemonId: 2 };
const e1 = { key: 'e1', team: 'B', active: true, pokemonId: 3 };
const e2 = { key: 'e2', team: 'B', active: true, pokemonId: 4 };
const trExposed = { key: 't1', team: 'B', active: true, trainerId: 9, inArena: true };
const trSafe = { key: 't2', team: 'B', active: true, trainerId: 10, inArena: false };

const state = { official: false, participants: { p1, p2, e1, e2, t1: trExposed, t2: trSafe } };

// 1. isTargetAllowed
assert.equal(isTargetAllowed(p1, p1, 'self'), true);
assert.equal(isTargetAllowed(p1, p2, 'self'), false);
assert.equal(isTargetAllowed(p1, p2, 'ally'), true);
assert.equal(isTargetAllowed(p1, p1, 'ally'), false);
assert.equal(isTargetAllowed(p1, e1, 'singleEnemy'), true);
assert.equal(isTargetAllowed(p1, p2, 'singleEnemy'), false);
assert.equal(isTargetAllowed(p1, p1, 'selfOrAlly'), true);
assert.equal(isTargetAllowed(p1, p2, 'selfOrAlly'), true);
assert.equal(isTargetAllowed(p1, p1, 'area'), false);
assert.equal(isTargetAllowed(p1, p2, 'area'), true);

// 2. validateMoveTargets
assert.equal(validateMoveTargets({ state, source: p1, targets: ['e1'], catalogTarget: 'Un nemico' }).ok, true);
assert.equal(validateMoveTargets({ state, source: p1, targets: ['e1', 'e2'], catalogTarget: 'Un nemico' }).error.code, 'single_target_required');
assert.equal(validateMoveTargets({ state, source: p1, targets: ['p2'], catalogTarget: 'Un nemico' }).error.code, 'invalid_target_scope');
assert.equal(
  validateMoveTargets({ state, source: p1, targets: ['p2'], catalogTarget: 'Chi la usa e gli alleati' }).error.code,
  'must_include_self',
);
assert.equal(
  validateMoveTargets({ state, source: p1, targets: ['p1', 'p2'], catalogTarget: 'Chi la usa e gli alleati' }).ok,
  true,
);
assert.equal(
  validateMoveTargets({ state, source: p1, targets: ['e1'], catalogTarget: 'Un alleato', slug: 'lunar-blessing' }).ok,
  true,
);

// 3. Exposed trainer & move recipient
assert.equal(isExposedTrainer(trExposed), true);
assert.equal(isExposedTrainer(trSafe), false);
assert.equal(isMoveRecipient(state, trExposed, 'singleEnemy'), true);
assert.equal(isMoveRecipient(state, trExposed, 'ally'), false);
assert.equal(isMoveRecipient({ official: true }, trExposed, 'singleEnemy'), false);
assert.equal(isMoveRecipient(state, trSafe, 'singleEnemy'), false);

// 4. computeAreaTargets prioritizes enemies and caps by limit
assert.deepEqual(computeAreaTargets(state, p1, ['p2', 'e1', 'e2', 'e1'], 2), ['e1', 'e2']);
assert.deepEqual(computeAreaTargets(state, p1, ['p2', 'e1'], 3), ['e1', 'p2']);

// 5. clashScopeAllows
assert.equal(clashScopeAllows('Area', 'Area'), true);
assert.equal(clashScopeAllows('Area', 'Un nemico'), false);
assert.equal(clashScopeAllows('Un nemico', 'Area'), true);

console.log('battle-targeting-planner smoke OK');
