import assert from 'node:assert/strict';
import {
  V6_AILMENTS,
  battleHealingRule,
  guardedItemEffect,
  doseMedicineFromProfile,
  potionCapacity,
  itemMedicine,
  isItemOutsideOnly,
  itemActionCategory,
  planSpendPotion,
} from './battle-medicine-rules.ts';

// Guarded effects
assert.equal(guardedItemEffect({type:'healing',amount:3}).status,'none');
assert.equal(guardedItemEffect({type:'campaignFlag',flag:'repelWildPokemon',durationHours:8}).status,'valid');
assert.equal(guardedItemEffect({type:'campaignFlag',flag:'repelWildPokemon',durationHours:4}).status,'invalid');
assert.equal(guardedItemEffect({type:'healingUnits',capacity:4}).status,'valid');
assert.equal(guardedItemEffect({type:'healingUnits',capacity:6}).status,'invalid');
assert.equal(guardedItemEffect({type:'revive',mode:'oneHp',outsideBattleOnly:true}).status,'valid');
assert.equal(guardedItemEffect({
  type:'healing',
  amount:4,
  delayHours:1,
  requiresRest:true,
  normalDamageOnly:true,
  outsideBattleOnly:true,
  requireConscious:true,
}).status,'valid');
assert.equal(guardedItemEffect({type:'healing',amount:4,requiresRest:true}).status,'invalid');
assert.equal(guardedItemEffect({type:'healing',amount:9,outsideBattleOnly:true}).status,'invalid');

// Healing & medicine catalog
assert.equal(potionCapacity('Pozione'),2);
assert.equal(potionCapacity('Superpozione'),4);
assert.equal(potionCapacity('Iper-Pozione'),14);
assert.equal(potionCapacity('Acqua Fresca'),0);
assert.deepEqual(battleHealingRule('Ricarica Totale').conditions,[...V6_AILMENTS]);
assert.equal(battleHealingRule('Revitalizzante').revive,true);
assert.equal(itemMedicine('Revitalizzante'),null);
assert.equal(itemMedicine('Pozione Max')?.kind,'full');
assert.equal(itemMedicine('Antidoto')?.kind,'cure');
assert.equal(itemMedicine('Latte Mumu')?.kind,'drink');
assert.equal(isItemOutsideOnly('Acqua Fresca','STRUMENTI'),true);
assert.equal(isItemOutsideOnly('Pozione','Dolci'),true);
assert.equal(isItemOutsideOnly('Pozione','STRUMENTI'),false);
assert.equal(itemActionCategory('Bacche'),'Mangia');
assert.equal(itemActionCategory('Bevande Energetiche'),'Bevi');
assert.equal(itemActionCategory('Strumenti'),null);

assert.deepEqual(
  doseMedicineFromProfile({target:'pokemon',effects:[{type:'healingUnits',capacity:4}]}),
  {kind:'potion',capacity:4,target:'pokemon'}
);
assert.equal(doseMedicineFromProfile({target:'pokemon',effects:[{type:'healing',amount:2}]}),null);

// Spend potion (aggregate stock)
const agg=planSpendPotion({quantity:2,usedCount:1},3,4);
assert.equal(agg.ok,true);
assert.equal(agg.quantity,1);
assert.equal(agg.usedCount,0);
assert.equal(agg.depleted,false);

const deplete=planSpendPotion({quantity:1,usedCount:0},2,2);
assert.equal(deplete.ok,true);
assert.equal(deplete.quantity,0);
assert.equal(deplete.depleted,true);

// Spend potion (tracked units, no input mutation)
const originalUnits=[{usedCount:2},{usedCount:1}];
const tracked=planSpendPotion({quantity:2,units:originalUnits},4,4);
assert.equal(tracked.ok,true);
assert.equal(tracked.quantity,1);
assert.equal(tracked.usedCount,3);
assert.deepEqual(originalUnits,[{usedCount:2},{usedCount:1}]);

// Reserved guard
const blocked=planSpendPotion({quantity:2,usedCount:0,reservedCount:2},2,2);
assert.equal(blocked.ok,false);
assert.match(blocked.reason,/equipaggiato/);
