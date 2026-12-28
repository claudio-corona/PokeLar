import assert from 'node:assert/strict';
import {
  isManualDamageAllowed,
  planItemHeldOnHit,
  planItemHeldRound,
  planItemLeftovers,
  planItemRestoreLowered,
} from './battle-item-held-round.ts';

const pA = {key: 'a1', name: 'Snorlax', team: 'A', pokemonId: 1, trainerId: 10, active: true};
const pB = {key: 'b1', name: 'Ferrothorn', team: 'B', pokemonId: 2, trainerId: 20, active: true};

const baseState = {
  round: 3,
  participants: {a1: pA, b1: pB},
  healing: {},
  combatEffects: {},
  heldRoundResolved: {},
  heldOverrides: {},
  statEffects: {},
};

// 1. Manual damage guards (Magic Guard vs Wonder Guard)
assert.equal(isManualDamageAllowed(['magic-guard'], 'indirect'), false);
assert.equal(isManualDamageAllowed(['magic-guard'], 'direct'), true);
assert.equal(isManualDamageAllowed(['wonder-guard'], 'status'), true);
assert.equal(isManualDamageAllowed(['wonder-guard'], 'indirect'), false);

// 2. Leftovers stack split & exhaustion consumption
const leftSplit = planItemLeftovers({
  state: baseState,
  member: pA,
  card: {
    dbId: 1, hpCurrent: 4, hpMax: 10, heldItemName: 'Avanzi', heldItemId: 40,
    heldInventoryId: 500, inventoryOwner: 10,
    _heldEffects: [{kind: 'roundEndHeal', amount: 2, lifetimeHealedLimit: 6}],
  },
  inventoryRow: {id: 500, quantity: 2, used_count: 5, max_uses: 6, units_json: JSON.stringify([{unitIndex: 1, maxUses: 6, usedCount: 5}, {unitIndex: 2, maxUses: 6, usedCount: 0}])},
});
assert.equal(leftSplit.hpDelta, 1); // capped by lifetimeHealedLimit (6 - 5 = 1)
assert.equal(leftSplit.consumeItem, true);
assert.equal(leftSplit.splitPlan.remainingQuantity, 1);
assert.equal(leftSplit.splitPlan.remainingUsed, 0);

// 3. Held round deduplicates by heldIdentity and applies roundEndDamage
const cardDmg = {
  dbId: 1, hpCurrent: 6, hpMax: 10, heldItemName: 'Assorbisfera', heldItemId: 9,
  heldInventoryId: 600, inventoryOwner: 10,
  _heldEffects: [{kind: 'roundEndDamage', amount: 1}],
};
const r1 = planItemHeldRound({state: baseState, cardsByPokemonId: {1: cardDmg}, requireHeldItem: true});
assert.equal(r1.hpDeltas.length, 1);
assert.equal(r1.hpDeltas[0].delta, -1);
const r2 = planItemHeldRound({state: {...baseState, heldRoundResolved: r1.nextHeldRoundResolved}, cardsByPokemonId: {1: cardDmg}, requireHeldItem: true});
assert.equal(r2.hpDeltas.length, 0);

// 4. Rocky Helmet reactiveDamage respects Magic Guard + TransferHeldOnHit
const oh = planItemHeldOnHit({
  state: baseState,
  source: pA,
  victim: pB,
  attacker: {dbId: 1, hpCurrent: 8, hpMax: 10, abilities: []},
  target: {
    dbId: 2, hpCurrent: 8, hpMax: 10, heldItemName: 'Bitorzolelmo', heldItemId: 77,
    _heldEffects: [
      {kind: 'reactiveDamage', amount: 2, requiresNonRanged: true, event: 'damage_received'},
      {kind: 'transferHeldOnHit'},
    ],
  },
  move: {category: 'physical'},
  rules: {properties_text: ''},
  appliedDelta: -3,
});
assert.equal(oh.attackerDamage, 2);
assert.equal(oh.nextHeldOverrides['1'].heldItemName, 'Bitorzolelmo');

// 5. White Herb restores lowered stats only & consumes item
const wh = planItemRestoreLowered({
  state: {...baseState, statEffects: {a1: {str: {down: {amount: 1}, up: {amount: 1}}, dex: {up: {amount: 2}}}}},
  member: pA,
  card: {dbId: 1, hpCurrent: 6, hpMax: 10, heldItemName: 'Erbachiara', _heldEffects: [{kind: 'restoreLoweredTraits'}]},
});
assert.equal(wh.restored, true);
assert.deepEqual(wh.restoredStats, ['str']);
assert.equal(wh.nextStatEffects.a1.str.down, undefined);
assert.equal(wh.nextStatEffects.a1.str.up.amount, 1);
assert.equal(wh.consumedItem.heldItemName, 'Erbachiara');

console.log('battle-item-held-round smoke OK');
