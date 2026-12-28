import assert from 'node:assert/strict';
import {
  planCoverTurnClear,
  planManeuverInput,
  planManeuverResolve,
} from './battle-maneuvers-planner.ts';

const pA = {key: 'a1', name: 'Lucario', team: 'A', pokemonId: 1, trainerId: 10, active: true, kind: 'pokemon'};
const pA2 = {key: 'a2', name: 'Riolu', team: 'A', pokemonId: 2, trainerId: 10, active: true, kind: 'pokemon'};
const pB = {key: 'b1', name: 'Gengar', team: 'B', pokemonId: 3, trainerId: 20, active: true, kind: 'pokemon'};

const baseState = {
  round: 1,
  activeKey: 'a1',
  participants: {a1: pA, a2: pA2, b1: pB},
  pending: {},
  maneuverUses: {},
  combatEffects: {},
  effects: {},
};

// 1. cover-an-ally loyalty check & resolution redirecting parent target
assert.equal(planManeuverInput({
  kind: 'cover-an-ally',
  state: {...baseState, pending: {atk: {key: 'b1', kind: 'move', targets: ['a2'], move: {category: 'physical'}}}},
  source: pA,
  card: {loyalty: 2, stats: {will: 3}},
  targets: ['a2'],
  parentId: 'atk',
}).status, 'error');

const covOk = planManeuverInput({
  kind: 'cover-an-ally',
  state: {...baseState, pending: {atk: {key: 'b1', kind: 'move', targets: ['a2'], move: {category: 'physical'}}}},
  source: pA,
  card: {loyalty: 4, stats: {will: 3}},
  targets: ['a2'],
  parentId: 'atk',
});
assert.equal(covOk.status, 'ready');
assert.equal(covOk.pool, 3);

const covRes = planManeuverResolve({
  state: {...baseState, pending: {atk: {key: 'b1', kind: 'move', targets: ['a2'], originalTargets: ['a2'], move: {category: 'physical'}}}},
  source: pA,
  pending: {key: 'a1', kind: 'cover-an-ally', targets: ['a2'], maneuverParent: 'atk', roll: {pool: 3, faces: [5], successes: 1, difficulty: 1, passed: true}},
  decision: 'confirm',
});
assert.equal(covRes.status, 'resolved');
assert.deepEqual(covRes.nextPending.atk.targets, ['a1']);
assert.equal(covRes.nextCombatEffects.a2.maneuverCover, 'a1');

// Clear cover on arriving turn
const cleared = planCoverTurnClear(covRes.nextCombatEffects, 'a1');
assert.equal(cleared.a2.maneuverCover, undefined);

// 2. help-another grants max 6 dice and counts zero-die helper
const helpRes = planManeuverResolve({
  state: {...baseState, pending: {atk: {key: 'a2', kind: 'move', maneuverHelp: {a3: 5}}}},
  source: pA,
  pending: {key: 'a1', kind: 'help-another', targets: ['a2'], maneuverParent: 'atk', roll: {pool: 3, faces: [6, 6, 4], successes: 3, difficulty: 1, passed: false}},
  decision: 'confirm',
});
assert.equal(helpRes.helpDice, 1); // capped at 6 total (5 + 1)
assert.equal(helpRes.passed, true);
assert.equal(helpRes.nextPending.atk.maneuverHelp.a1, 1);

// 3. grapple applies timingBlock effect & checks opposition
const grpRes = planManeuverResolve({
  state: baseState,
  source: pA,
  pending: {key: 'a1', kind: 'grapple', targets: ['b1'], roll: {pool: 4, successes: 2, difficulty: 1, passed: true}},
  decision: 'confirm',
  oppositionRolls: {b1: {pool: 3, successes: 1, difficulty: 1, passed: true}},
  hpByKey: {b1: 6},
});
assert.equal(grpRes.passed, true);
assert.equal(grpRes.nextEffects['grapple:a1'].grapple, true);

// 4. ambush blocked after initiative
assert.equal(planManeuverInput({
  kind: 'ambush',
  state: {...baseState, participants: {a1: {...pA, initiative: 5}, b1: pB}},
  source: pA,
  card: {stats: {dex: 3}},
  targets: ['b1'],
}).status, 'error');

// 5. flee by Pokemon withdraws cleanly when >2 active
const fl = planManeuverResolve({
  state: baseState,
  source: pA,
  pending: {key: 'a1', kind: 'flee', targets: [], roll: {pool: 4, successes: 2, difficulty: 1, passed: true}},
  decision: 'confirm',
  oppositionRolls: {b1: 'pass'},
  fleeOutcome: 'withdraw',
});
assert.equal(fl.passed, true);
assert.equal(fl.nextParticipants.a1.active, false);
assert.deepEqual(fl.locationExits, [{key: 'a1', outcome: 'fled'}]);

console.log('battle-maneuvers-planner smoke OK');
