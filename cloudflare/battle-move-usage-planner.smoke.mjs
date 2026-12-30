import assert from 'node:assert/strict';
import {
  computeTechnicianDice,
  planCheckMoveUsage,
} from './battle-move-usage-planner.ts';

const baseState = {
  round: 2,
  turnSequence: 3,
  participants: {
    p1: { key: 'p1', team: 'A', active: true, pokemonId: 10 },
  },
  pending: {},
  closeout: {},
  combatEffects: {},
};

// 1. Ordinary move allowed
const ok = planCheckMoveUsage({
  state: baseState,
  roundEvents: [],
  key: 'p1',
  kind: 'move',
  move: { id: 101 },
  rules: { slug: 'tackle' },
  targets: ['p2'],
});
assert.equal(ok.ok, true);
assert.equal(ok.maxRepeats, 1);
assert.equal(ok.successive, false);

// 2. Recharge debt blocks item
const rech = planCheckMoveUsage({
  state: {
    ...baseState,
    rechargeDebts: { 10: { 2: 1 } },
  },
  roundEvents: [],
  key: 'p1',
  kind: 'item',
});
assert.equal(rech.ok, false);
assert.equal(rech.error.code, 'recharge_required');

// 3. A pending move is queued, not blocked here. The Worker enforces the round
//    budget through reservedActions/assertActionCapacity at roll/resolve time
//    (commit 0b2a098), so PHP's submit-time pending_action guard
//    (battle_routes.php:248-252) is intentionally not ported into the planner.
//    See the "Action ledger" scenario in smoke.mjs for the tested behaviour.
const pend = planCheckMoveUsage({
  state: { ...baseState, pending: { a1: { key: 'p1', kind: 'move' } } },
  roundEvents: [],
  key: 'p1',
  kind: 'move',
  move: { id: 101 },
});
assert.equal(pend.ok, true);

// 4. Successive move (azione-doppia) allows repeat same turn & same target, blocks 3rd
const usedOnce = [
  {
    key: 'p1',
    countsAction: true,
    decision: 'approve',
    actionKind: 'move',
    actionTurn: 3,
    actionMoveId: 202,
    actionTargets: ['p2'],
    actionReaction: false,
  },
];
const doubleRules = { slug: 'double-kick', properties_text: 'Azione doppia' };
const repOk = planCheckMoveUsage({
  state: baseState,
  roundEvents: usedOnce,
  key: 'p1',
  kind: 'move',
  move: { id: 202 },
  rules: doubleRules,
  targets: ['p2'],
});
assert.equal(repOk.ok, true);
assert.equal(repOk.maxRepeats, 2);
assert.equal(repOk.successive, true);

const repDiffTarget = planCheckMoveUsage({
  state: baseState,
  roundEvents: usedOnce,
  key: 'p1',
  kind: 'move',
  move: { id: 202 },
  rules: doubleRules,
  targets: ['p3'],
});
assert.equal(repDiffTarget.ok, false);
assert.equal(repDiffTarget.error.code, 'move_already_used');

const repThird = planCheckMoveUsage({
  state: baseState,
  roundEvents: [...usedOnce, ...usedOnce],
  key: 'p1',
  kind: 'move',
  move: { id: 202 },
  rules: doubleRules,
  targets: ['p2'],
});
assert.equal(repThird.ok, false);
assert.equal(repThird.error.code, 'move_already_used');

// 5. Evade limit 1 normally, 5 with sand-veil in sandstorm
const evadedOnce = [
  { key: 'p1', countsAction: true, decision: 'approve', actionKind: 'evade', actionTurn: 1 },
];
const evBlock = planCheckMoveUsage({
  state: baseState,
  roundEvents: evadedOnce,
  key: 'p1',
  kind: 'evade',
  pokemon: { dbId: 10, abilities: [] },
});
assert.equal(evBlock.ok, false);
assert.equal(evBlock.error.code, 'evade_exhausted');

const evSand = planCheckMoveUsage({
  state: { ...baseState, weather: 'sandstorm' },
  roundEvents: evadedOnce,
  key: 'p1',
  kind: 'evade',
  pokemon: { dbId: 10, abilities: [{ name: 'Sabbiavelo', isActive: true }] },
});
assert.equal(evSand.ok, true);
assert.equal(evSand.evadeLimit, 5);

// 6. Furious chain ended
const furyErr = planCheckMoveUsage({
  state: { ...baseState, closeout: { 10: { furyEnded: { 'fury-cutter': 2 } } } },
  roundEvents: [],
  key: 'p1',
  kind: 'move',
  move: { id: 303 },
  rules: { slug: 'fury-cutter', mechanicsProfile: { mechanics: [{ kind: 'furiousChain' }] } },
});
assert.equal(furyErr.ok, false);
assert.equal(furyErr.error.code, 'fury_ended');

// 7. computeTechnicianDice
assert.equal(
  computeTechnicianDice({ category: 'Fisico' }, { power: '2' }, { abilities: [{ name: 'Tecnico', isActive: true }] }),
  1,
);
assert.equal(
  computeTechnicianDice({ category: 'Fisico' }, { power: '3' }, { abilities: [{ name: 'Tecnico', isActive: true }] }),
  0,
);
assert.equal(
  computeTechnicianDice({ category: 'Supporto' }, { power: '1' }, { abilities: [{ name: 'Tecnico', isActive: true }] }),
  0,
);
assert.equal(
  computeTechnicianDice({ category: 'Speciale' }, { power: '1' }, { abilities: [{ nameEn: 'Technician', isActive: false }] }),
  0,
);

console.log('battle-move-usage-planner smoke OK');
