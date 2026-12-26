import assert from 'node:assert/strict';
import {
  mechanicWeight,
  validateHealMechanic,
  validateDamageWhen,
  evaluateMechanicCondition,
  computeMechanicDamageDice,
  computeMechanicHeal,
  mechanicRequiresCondition,
  accuracyTraitModifier,
  contractEquals,
} from './battle-move-mechanics.ts';

// Weight & ability override
assert.deepEqual(mechanicWeight({weightKg:120}),{ok:true,weight:120});
assert.deepEqual(mechanicWeight({weightKg:120,abilityWeight:240,abilities:['heavy-metal']}),{ok:true,weight:240});
assert.equal(mechanicWeight({weightKg:null}).ok,false);

// Heal mechanic validation & override
assert.equal(validateHealMechanic({
  kind:'heal',
  recipient:'resolved_target',
  amount:3,
  willCost:1,
  healClass:'basic',
  overrides:[{when:{weather:'sun'},amount:5,healClass:'complete'}],
}).ok,true);
assert.equal(validateHealMechanic({kind:'heal',recipient:'resolved_target',amount:2,willCost:1,healClass:'basic'}).ok,false);
assert.deepEqual(
  computeMechanicHeal(
    {mechanicsProfile:{mechanics:[{
      kind:'heal',
      amount:3,
      healClass:'basic',
      overrides:[{when:{weather:'sun'},amount:5,healClass:'complete'}],
    }]}},
    {weather:'sole-cocente'},
    {}
  )?.amount,
  5
);

// Damage when validation
assert.equal(validateDamageWhen({weather:'snow',targetWeakToType:'electric'}).ok,true);
assert.equal(validateDamageWhen({targetHpAtMostFraction:[1,2]}).ok,true);
assert.equal(validateDamageWhen({targetHpAtMostFraction:[3,2]}).ok,false);
assert.equal(validateDamageWhen({}).ok,false);

// Condition evaluation
assert.equal(
  evaluateMechanicCondition(
    {terrain:'grass',userHasHeldItem:true,targetWeakToType:'electric'},
    {terrainType:'grass'},
    {heldItemName:'Baccacedro'},
    {types:'Acqua'}
  ),
  true
);

// Scaled damage dice + trace
const scaled=computeMechanicDamageDice(
  {mechanicsProfile:{mechanics:[
    {kind:'damageDice',when:{targetHasStatusCondition:true},amount:2},
    {kind:'damageDiceScaled',source:'targetWeight50kg',amountPerUnit:1,maxMagnitude:5},
  ]}},
  {},
  {},
  {weightKg:160,statusCondition:'Burn'}
);
assert.equal(scaled.ok,true);
assert.equal(scaled.dice['Meccanica mossa'],5);
assert.deepEqual(scaled.trace,[{label:'Peso del bersaglio',value:3}]);

// Missing happiness returns explicit error
const missingHap=computeMechanicDamageDice(
  {mechanicsProfile:{mechanics:[{kind:'damageDiceScaled',source:'userHappiness',amountPerUnit:1,maxMagnitude:5}]}},
  {},
  {},
  {}
);
assert.equal(missingHap.ok,false);

// requiresCondition with Comatose bypass
assert.equal(mechanicRequiresCondition(
  {mechanicsProfile:{mechanics:[{kind:'requiresCondition',condition:'sleep'}]}},
  {abilities:['comatose']}
),true);
assert.equal(mechanicRequiresCondition(
  {mechanicsProfile:{mechanics:[{kind:'requiresCondition',condition:'sleep'}]}},
  {statusCondition:'Burn'}
),false);

// Accuracy trait & contractEquals
assert.equal(accuracyTraitModifier({statEffects:{p1:{acc:{up:{amount:2},down:{amount:-1}}}}},'p1','acc'),1);
assert.equal(contractEquals({a:1,b:[2,3]},{b:[2,3],a:1}),true);
assert.equal(contractEquals({a:1,b:[2,3]},{a:1,b:[3,2]}),false);
