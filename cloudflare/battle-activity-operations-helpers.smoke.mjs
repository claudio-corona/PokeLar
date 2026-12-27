import assert from 'node:assert/strict';
import {
  normalizeActivityCommand,
  canonicalActivityCommandJson,
  isValidActivityRequestKey,
  formatActivityReceipt,
  collectForageProfileMaterials,
} from './battle-activity-operations-helpers.ts';

assert.deepEqual(
  normalizeActivityCommand({z:1,a:[true,null,{d:'x',b:2}]}),
  {ok:true,value:{a:[true,null,{b:2,d:'x'}],z:1}}
);
assert.equal(normalizeActivityCommand({x:1.5}).ok,false);

assert.deepEqual(
  canonicalActivityCommandJson('craft',{b:2,a:1}),
  {ok:true,payload:'["craft",{"a":1,"b":2}]'}
);

assert.equal(isValidActivityRequestKey('abc_123-XYZ_0001'),true);
assert.equal(isValidActivityRequestKey('too-short'),false);
assert.equal(isValidActivityRequestKey('invalid key with spaces'),false);

assert.deepEqual(
  formatActivityReceipt({
    id:42,
    request_key:'abc_123-XYZ_0001',
    kind:'forage',
    canonical_day:3,
    status:'succeeded',
    cost_ut:1,
    result_json:'{"items":["bacca-arancia"]}',
  }),
  {
    ok:true,
    receipt:{
      ok:true,
      id:'42',
      requestKey:'abc_123-XYZ_0001',
      kind:'forage',
      day:3,
      status:'succeeded',
      costUT:1,
      result:{items:['bacca-arancia']},
    },
  }
);
assert.equal(
  formatActivityReceipt({
    id:42,
    request_key:'abc_123-XYZ_0001',
    kind:'forage',
    canonical_day:3,
    status:'pending',
    cost_ut:1,
    result_json:null,
  }).ok,
  false
);

assert.deepEqual(
  collectForageProfileMaterials({
    '1':[{quantity:2,members:['legno','bacca']}],
    '3':[{quantity:4,members:['bacca','erba']}],
  }),
  [
    {slug:'bacca',minSuccess:1,maxQuantity:4},
    {slug:'erba',minSuccess:3,maxQuantity:4},
    {slug:'legno',minSuccess:1,maxQuantity:2},
  ]
);
