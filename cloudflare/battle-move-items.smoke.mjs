import assert from 'node:assert/strict';
import {
  heldItemIdentity,
  heldMoveDamageDice,
  isBerryItem,
  isItemMoveManaged,
  isItemMoveProtected,
  prepareItemMove
} from './battle-move-items.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

assert.equal(heldItemIdentity({ heldItemId: 5, heldInventoryId: 12, dbId: 99 }), '5:12:99');
assert.equal(heldItemIdentity({ heldItemId: 5, heldInventoryId: 12, originalHolder: 7, dbId: 99 }), '5:12:7');

assert.equal(isItemMoveManaged({ mechanicsProfile: { mechanics: [{ kind: 'heldThrow' }] } }), true);
assert.equal(isItemMoveManaged({ mechanicsProfile: { mechanics: [{ kind: 'other' }] } }), false);
assert.equal(isBerryItem({ heldItemName: 'Baccarancia' }), true);
assert.equal(isBerryItem({ heldItemName: 'Avanzi' }), false);

assert.equal(isItemMoveProtected({ card: { abilities: [] }, item: { heldItemName: 'Avanzi' }, isMegaEquipment: true }), true);
assert.equal(isItemMoveProtected({ card: { abilities: ['Antifurto'] }, item: { heldItemName: 'Avanzi' }, breaker: false }), true);
assert.equal(isItemMoveProtected({ card: { abilities: ['Antifurto'] }, item: { heldItemName: 'Avanzi' }, breaker: true }), false);
assert.equal(isItemMoveProtected({ card: { abilities: [] }, item: { heldItemName: 'Lastra Fiamma' } }), true);
assert.equal(isItemMoveProtected({ card: { abilities: [] }, item: { heldItemName: 'Cristallo Z' }, categories: ['Cristalli Z'] }), true);
assert.equal(isItemMoveProtected({ card: { abilities: [] }, item: { heldItemName: 'Avanzi' }, categories: ['Strumento'] }), false);

const diceRules = deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'heldDamageDice', itemFilter: 'berry', amount: 2 }] } });
assert.equal(heldMoveDamageDice(diceRules, { heldItemName: 'Baccarancia' }), 2);
assert.equal(heldMoveDamageDice(diceRules, { heldItemName: 'Avanzi' }), 0);

const throwRules = deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'heldThrow', damageDiceByClass: { heldItem: 2, common: 1, rare: 3 } }] } });
const giftRules = deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'naturalGift', flavorTypes: { dolce: 'fairy', piccante: 'fire' } }] } });
const baseMove = deepFreeze({ id: 50, name: 'Lancio' });
const card = deepFreeze({ heldItemId: 4, heldInventoryId: 8, dbId: 2 });

assert.equal(prepareItemMove(baseMove, throwRules, card, null).status, 'decision_needed');
assert.equal(prepareItemMove(baseMove, throwRules, card, { heldItemName: 'Baccacedro' }).status, 'decision_needed');
assert.equal(prepareItemMove(baseMove, throwRules, card, { heldItemName: 'Baccacedro' }, { berryClass: 'heldItem' }).status, 'decision_needed');
assert.deepEqual(
  prepareItemMove(baseMove, throwRules, card, { heldItemName: 'Baccacedro' }, { berryClass: 'rare' }),
  { status: 'ok', move: { id: 50, name: 'Lancio', moveHeldIdentity: '4:8:2', throwDice: 3 } }
);
assert.deepEqual(
  prepareItemMove(baseMove, throwRules, card, { heldItemName: 'Ferropalla' }),
  { status: 'ok', move: { id: 50, name: 'Lancio', moveHeldIdentity: '4:8:2', throwDice: 2 } }
);
assert.equal(prepareItemMove(baseMove, giftRules, card, { heldItemName: 'Avanzi' }, { flavor: 'dolce' }).status, 'decision_needed');
assert.equal(prepareItemMove(baseMove, giftRules, card, { heldItemName: 'Baccarancia' }).status, 'decision_needed');
assert.deepEqual(
  prepareItemMove(baseMove, giftRules, card, { heldItemName: 'Baccarancia' }, { flavor: 'piccante' }),
  { status: 'ok', move: { id: 50, name: 'Lancio', moveHeldIdentity: '4:8:2', naturalGiftType: 'fire' } }
);
assert.equal(baseMove.throwDice, undefined); // Input untouched.
