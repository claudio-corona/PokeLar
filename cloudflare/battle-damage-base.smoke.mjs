import assert from 'node:assert/strict';
import {computeDamageBase} from './battle-damage-base.ts';

// Standard base + trace
const std=computeDamageBase({
  state:{round:1},
  move:{type:'Fuoco',category:'Speciale',damageFormula:'Speciale + Potenza'},
  rules:{power:3},
  attacker:{stats:{spe:4}},
});
assert.equal(std.base,7);
assert.equal(std.lucky,null);
assert.deepEqual(std.baseTrace,[
  {label:'Speciale',value:4},
  {label:'Potenza effettiva',value:3},
]);

// Misty Terrain suppresses Dragon power
const suppressed=computeDamageBase({
  state:{round:1,effects:{t1:{kind:'Terreno',name:'Campo Nebbioso'}}},
  move:{type:'Drago',category:'Speciale',damageFormula:'Speciale + 4'},
  rules:{power:4},
  attacker:{stats:{spe:4}},
});
assert.equal(suppressed.base,4);
const luckyMisty=computeDamageBase({
  state:{damageMode:'lucky',effects:{field:{kind:'terrain',presetId:'terrain-fairy'}}},
  move:{type:'Drago',category:'Speciale',damageFormula:'Speciale + Potenza'},
  rules:{power:4},attacker:{stats:{spe:4}},
});
assert.equal(luckyMisty.base,4);
assert.deepEqual(luckyMisty.lucky,{power:0,included:0});

// Lucky mode strips power
const lucky=computeDamageBase({
  state:{round:1,damageMode:'lucky'},
  move:{type:'Acqua',category:'Speciale',damageFormula:'Speciale + Potenza'},
  rules:{power:3},
  attacker:{stats:{spe:4}},
});
assert.equal(lucky.base,7);
assert.deepEqual(lucky.lucky,{power:3,included:3});

// Held power needs Master returns null
assert.deepEqual(
  computeDamageBase({
    state:{round:1},
    move:{type:'Normale',category:'Fisica',damageFormula:'Forza + Potenza'},
    rules:{power:2,heldPowerNeedsMaster:true},
    attacker:{stats:{str:3}},
  }),
  {base:null,lucky:null,baseTrace:[]}
);
