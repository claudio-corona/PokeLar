import assert from 'node:assert/strict';
import {
  planBerryMoveHit,
  planDisplaceItem,
  planItemMoveHit,
  planRecoverFieldItem,
} from './battle-move-items-state.ts';
import {heldItemIdentity} from './battle-move-items.ts';

const pA = {key: 'a1', name: 'Weavile', team: 'A', pokemonId: 1, trainerId: 10, active: true};
const pB = {key: 'b1', name: 'Snorlax', team: 'B', pokemonId: 2, trainerId: 20, active: true};

const baseState = {
  heldOverrides: {},
  displacedHeld: {},
  combatEffects: {},
  healing: {},
  usedBerries: {},
  statEffects: {},
};

// 1. Knock Off (heldLoss) displaces target item & honors lostItemOnField
const ko = planItemMoveHit({
  state: baseState,
  pendingId: 'p1',
  rules: {name_it: 'Privazione', mechanicsProfile: {mechanics: [{kind: 'heldLoss', disposition: 'lost'}]}},
  source: pA,
  victim: pB,
  attacker: {dbId: 1, hpCurrent: 8, hpMax: 10},
  target: {dbId: 2, hpCurrent: 8, hpMax: 10, heldItemName: 'Avanzi', heldItemId: 40, heldInventoryId: 50, inventoryOwner: 20, originalHolder: 2},
  lostItemOnField: true,
});
assert.equal(ko.status, 'displaced');
assert.equal(ko.disposition, 'field');
assert.match(ko.message, /recuperabile sul campo/);

// 2. Recover field item marks disposition recovered
const rec = planRecoverFieldItem({
  state: {...baseState, displacedHeld: ko.nextDisplacedHeld, heldOverrides: ko.nextHeldOverrides},
  event: 'p1:b1',
});
assert.equal(rec.status, 'recovered');
assert.equal(rec.restoreToOwnerInventory, true);
assert.equal(rec.nextDisplacedHeld['p1:b1'].disposition, 'recovered');

// 3. Trick/Switcheroo swaps held items unless Sticky Hold blocks
const sw = planItemMoveHit({
  state: baseState,
  pendingId: 'p2',
  rules: {name_it: 'Raggiro', mechanicsProfile: {mechanics: [{kind: 'heldTransfer', mode: 'swap'}]}},
  source: pA,
  victim: pB,
  attacker: {dbId: 1, hpCurrent: 8, hpMax: 10, heldItemName: 'Stolascelta', heldItemId: 9},
  target: {dbId: 2, hpCurrent: 8, hpMax: 10, heldItemName: 'Baccacedro', heldItemId: 5},
});
assert.equal(sw.status, 'transferred');
assert.equal(sw.nextHeldOverrides['1'].heldItemName, 'Baccacedro');
assert.equal(sw.nextHeldOverrides['2'].heldItemName, 'Stolascelta');

assert.equal(planItemMoveHit({
  state: baseState,
  pendingId: 'p3',
  rules: {name_it: 'Raggiro', mechanicsProfile: {mechanics: [{kind: 'heldTransfer', mode: 'swap'}]}},
  source: pA,
  victim: pB,
  attacker: {dbId: 1, hpCurrent: 8, hpMax: 10, heldItemName: 'Stolascelta', heldItemId: 9},
  target: {dbId: 2, hpCurrent: 8, hpMax: 10, heldItemName: 'Baccacedro', heldItemId: 5, abilities: ['sticky-hold']},
}).status, 'noop');

// 4. Displace Mega equipment rejected
assert.equal(planDisplaceItem({
  state: baseState,
  holder: pB,
  item: {heldItemName: 'Lucarite', heldItemId: 1, heldInventoryId: null, inventoryOwner: 20, originalHolder: 2},
  disposition: 'destroyed',
  event: 'mega-1',
  isMegaEquipment: true,
}).status, 'error');

// 5. Fling (heldThrow) drops non-berry to field, or Cud Chew eats berry
const flungItemCard = {dbId: 1, hpCurrent: 8, hpMax: 10, heldItemName: 'Baccacedro', heldItemId: 5, originalHolder: 1};
const id = heldItemIdentity(flungItemCard);
const flingField = planBerryMoveHit({
  state: baseState,
  pendingId: 'f1',
  moveHeldIdentity: id,
  rules: {name_it: 'Lancio', mechanicsProfile: {mechanics: [{kind: 'heldThrow'}]}},
  source: pA,
  victim: pB,
  sourceCard: flungItemCard,
  victimCard: {dbId: 2, hpCurrent: 5, hpMax: 10},
});
assert.equal(flingField.status, 'field');

const flingCud = planBerryMoveHit({
  state: baseState,
  pendingId: 'f2',
  moveHeldIdentity: id,
  rules: {name_it: 'Lancio', mechanicsProfile: {mechanics: [{kind: 'heldThrow'}]}},
  source: pA,
  victim: pB,
  sourceCard: flungItemCard,
  victimCard: {dbId: 2, hpCurrent: 5, hpMax: 10, abilities: ['cud-chew']},
});
assert.equal(flingCud.status, 'eaten');
assert.equal(flingCud.healing, 3);
assert.equal(flingCud.nextCombatEffects.b1.cudChew.length, 1);

console.log('battle-move-items-state smoke OK');
