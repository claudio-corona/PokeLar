import assert from 'node:assert/strict';
import {
  appendItemHistoryEvent,
  findLastFoodEventIndex,
  hasBattleItemPresence,
  isBattleItemRestricted,
  recycleOptions,
  buildTeaPreview,
  serializeTeaPreview,
  planTeaUse,
} from './battle-item-history.ts';

const baseState={round:2,itemHistory:[]};
const user={key:'p1',team:'A',pokemonId:10,trainerId:1};
const target={key:'p2',team:'B',pokemonId:20,trainerId:2};

const s1=appendItemHistoryEvent(baseState,user,user,'Baccacedro','eaten',1,{berryRule:{hp:2}});
assert.equal(baseState.itemHistory.length,0);
assert.equal(s1.itemHistory.length,1);
assert.equal(findLastFoodEventIndex(s1,user),0);
assert.equal(hasBattleItemPresence(s1,{team:'A'},false),true);
assert.equal(hasBattleItemPresence(s1,{team:'B'},false),false);
assert.equal(hasBattleItemPresence(s1,{team:'B'},true),true);

// Recycle options
const s2=appendItemHistoryEvent(s1,user,user,'Pozione','used',1,{potionUnits:2,recycled:true});
const opts=recycleOptions(s2,user);
assert.equal(opts['0'],'Baccacedro · round 2');
assert.equal(opts['1'],'Pozione · round 2 · già riutilizzato');
assert.deepEqual(recycleOptions({...s2,recycleUses:{'10':3}},user),{});
assert.deepEqual(recycleOptions({...s2,fieldHasItemRestriction:true},user),{});

// Embargo checks
assert.equal(isBattleItemRestricted({itemEmbargo:{pokemon:{'10':true}}},user),true);
assert.equal(isBattleItemRestricted({itemEmbargo:{trainer:{'1':true}}},user),false);
assert.equal(isBattleItemRestricted({itemEmbargo:{trainer:{'1':true}}},{key:'t1',team:'A',trainerId:1}),true);

// Tea preview & planning
const preview=buildTeaPreview(
  {p2:{heldItemName:'Baccacedro',heldInventoryId:5}},
  [
    {id:5,trainerId:2,itemName:'Baccacedro',quantity:2},
    {id:6,trainerId:2,itemName:'Baccapesca',quantity:1},
  ],
  {'5':1,'6':1}
);
assert.equal(preview.bag['5'].quantity,1);
assert.equal(preview.bag['6'],undefined);
assert.equal(serializeTeaPreview(preview).includes('Baccacedro'),true);

const badQty=planTeaUse({
  state:baseState,
  actionId:'a1',
  source:user,
  victim:target,
  preview,
  expectedToken:'tok',
  providedToken:'tok',
  quantities:{'5':2},
});
assert.equal(badQty.ok,false);

const okTea=planTeaUse({
  state:baseState,
  actionId:'a1',
  source:user,
  victim:target,
  preview,
  expectedToken:'tok',
  providedToken:'tok',
  quantities:{'5':1},
});
assert.equal(okTea.ok,true);
assert.equal(okTea.discardedHeld.length,1);
assert.equal(okTea.discardedBag.length,1);
assert.equal(okTea.markOwner,2);
