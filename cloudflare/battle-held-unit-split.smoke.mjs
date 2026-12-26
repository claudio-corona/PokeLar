import assert from 'node:assert/strict';
import {heldItemFromCard,splitScopedHeldUnit} from './battle-held-unit-split.ts';

assert.equal(heldItemFromCard({}),null);
assert.deepEqual(
  heldItemFromCard({heldItemName:'Avanzi',heldItemId:5,heldInventoryId:9,trainerId:2,dbId:10}),
  {heldItemName:'Avanzi',heldItemId:5,heldInventoryId:9,inventoryOwner:2,originalHolder:10}
);

assert.deepEqual(
  splitScopedHeldUnit({quantity:2,used_count:0,max_uses:4,units_json:null}),
  {ok:true,unit:null,remaining:[],movedUsed:0,remainingUsed:0}
);
assert.equal(
  splitScopedHeldUnit({quantity:2,used_count:1,max_uses:4,units_json:null}).code,
  503
);

const split=splitScopedHeldUnit({
  quantity:2,
  used_count:3,
  max_uses:4,
  units_json:JSON.stringify([
    {unitIndex:1,maxUses:4,usedCount:2},
    {unitIndex:2,maxUses:4,usedCount:1},
  ]),
});
assert.equal(split.ok,true);
assert.deepEqual(split.unit,[{unitIndex:1,maxUses:4,usedCount:2}]);
assert.equal(split.movedUsed,2);
assert.equal(split.remainingUsed,1);
assert.equal(split.remaining.length,1);

assert.equal(
  splitScopedHeldUnit({
    quantity:2,
    used_count:99,
    max_uses:4,
    units_json:JSON.stringify([
      {unitIndex:1,maxUses:4,usedCount:2},
      {unitIndex:2,maxUses:4,usedCount:1},
    ]),
  }).code,
  503
);
