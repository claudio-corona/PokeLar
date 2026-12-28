import assert from 'node:assert/strict';
import {
  countBattlePendingActions,
  countBattleResolution,
  listPendingResponses,
  planDefenseOptions,
} from './battle-routes-helpers.ts';

// 1. Resolution counting (standard & multi-slot actionCharges)
assert.deepEqual(
  countBattleResolution({a1: 1}, {kind: 'resolve', key: 'a1', decision: 'confirm', countsAction: true, actionCost: 1}),
  {a1: 2}
);
assert.deepEqual(
  countBattleResolution({a1: 1}, {kind: 'resolve', key: 'a1', decision: 'cancel', countsAction: true}),
  {a1: 1}
);
assert.deepEqual(
  countBattleResolution({a1: 1}, {kind: 'resolve', decision: 'confirm', actionCharges: {a1: 1, a2: 2}}),
  {a1: 2, a2: 2}
);

// 2. Pending counting & Switcher group aggregation
const totals = countBattlePendingActions({
  state: {
    round: 2,
    pending: {
      p1: {key: 'a1', kind: 'move', roll: {pool: 3}},
      p2: {key: 'a2', kind: 'move'}, // no roll yet -> ignored
      p3: {key: 'a1', kind: 'pass'}, // ignored
    },
    switcherBudgets: {round: 2, groups: {a1: 'g1', a2: 'g1'}},
  },
  counts: {a2: 1},
  additionalCharges: {a1: 1},
});
assert.deepEqual(totals, {a1: 3, a2: 3});

// 3. Defense options (ordinary, never-miss, shadow-force, social, support)
assert.deepEqual(planDefenseOptions({move: {category: 'physical'}, rules: {}}), ['evade', 'clash', 'specialClash']);
assert.deepEqual(planDefenseOptions({move: {category: 'physical'}, rules: {properties_text: 'Infallibile'}}), ['clash', 'specialClash']);
assert.deepEqual(planDefenseOptions({move: {category: 'physical'}, rules: {slug: 'shadow-force', mechanicsProfile: {mechanics: [{kind: 'phaseSix', move: 'shadow-force'}]}}}), ['evade']);
assert.deepEqual(planDefenseOptions({move: {category: 'support'}, rules: {}}), ['evade']);
assert.deepEqual(planDefenseOptions({move: {category: 'physical', accuracyFormula: 'Classe + Fascino'}, rules: {}}), []);

// 4. Pending responses filters by timing
const pr = listPendingResponses({
  pending: {
    r1: {key: 'b1', kind: 'evade', reactionTo: 'atk', reactionRule: {timing: 'early', number: 6}},
    r2: {key: 'b1', kind: 'move', reactionTo: 'atk', reactionRule: {timing: 'late', number: 2}},
    r3: {key: 'b2', kind: 'evade', reactionTo: 'atk'},
  },
}, 'atk', 'b1', false);
assert.deepEqual(Object.keys(pr), ['r1']);

console.log('battle-routes-helpers smoke OK');
