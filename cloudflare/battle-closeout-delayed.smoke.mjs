import assert from 'node:assert/strict';
import {
  normalizeStagedDamage,
  planCloseoutStartRound,
  planRegisterFutureSight
} from './battle-closeout-delayed.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. normalizeStagedDamage mirrors PHP rules (min damage, weather, screen, shield, moldBreaker, allyProtection, maxDirectDamage)
{
  assert.equal(normalizeStagedDamage(deepFreeze({
    details:{damageRoll:{successes:3,painPenalty:1},effect:1,weatherReduction:1,screenReduction:1}
  })).damage,1); // (3-1)+1=3, weather ->2, screen ->1

  // Zero net successes still gets min 1 before resistance
  assert.equal(normalizeStagedDamage(deepFreeze({
    details:{damageRoll:{successes:0},effect:0}
  })).damage,1);
  assert.equal(normalizeStagedDamage(deepFreeze({
    details:{damageRoll:{successes:0},effect:-1}
  })).damage,0);

  // Mold Breaker prevents ability adjustment from zeroing out positive unadjusted damage
  assert.equal(normalizeStagedDamage(deepFreeze({
    details:{
      damageRoll:{successes:2},effect:0,
      abilityDamageAdjustments:{multiscale:-5},
      moldBreaker:true
    }
  })).damage,2);

  // allyProtection zeroes damage; maxDirectDamage caps it
  assert.equal(normalizeStagedDamage(deepFreeze({
    damage:9,details:{allyProtection:true}
  })).damage,0);
  assert.equal(normalizeStagedDamage(deepFreeze({
    damage:9,details:{maxDirectDamage:4}
  })).damage,4);
}

// 2. planRegisterFutureSight: trainer error, registration, lethal flag, duplicate prevention
{
  const rules=deepFreeze({
    name_it:'Divinazione',
    properties_text:'letale',
    mechanicsProfile:{mechanics:[{kind:'closeoutHit',mode:'futureSight'}]}
  });
  const trainerErr=planRegisterFutureSight({
    round:2,
    victim:deepFreeze({key:'t:1',team:'rossi',pokemonId:null}),
    moveRules:rules,
    stagedDamage:deepFreeze({damage:5})
  });
  assert.equal(trainerErr.status,'error');
  assert.equal(trainerErr.reason,'Danno differito su Allenatore da gestire al tavolo.');

  const reg=planRegisterFutureSight({
    round:2,
    closeoutDelayed:deepFreeze([]),
    victim:deepFreeze({key:'p:2',team:'rossi',active:true,pokemonId:20}),
    moveRules:rules,
    stagedDamage:deepFreeze({details:{damageRoll:{successes:4},effect:1}}),
    actionId:'act-101'
  });
  assert.equal(reg.status,'registered');
  assert.equal(reg.message,'Danno programmato per il prossimo round.');
  assert.deepEqual(reg.entry,{
    round:3,target:'p:2',team:'rossi',id:20,damage:5,name:'Divinazione',lethal:true,actionId:'act-101'
  });

  // Duplicate actionId is rejected cleanly
  const dup=planRegisterFutureSight({
    round:2,
    closeoutDelayed:deepFreeze(reg.nextCloseoutDelayed),
    victim:deepFreeze({key:'p:2',team:'rossi',active:true,pokemonId:20}),
    moveRules:rules,
    stagedDamage:deepFreeze({damage:5}),
    actionId:'act-101'
  });
  assert.equal(dup.status,'already_registered');
  assert.equal(dup.nextCloseoutDelayed.length,1);

  // Non-futureSight move is skipped
  const skip=planRegisterFutureSight({
    round:2,
    victim:deepFreeze({key:'p:2',team:'rossi',pokemonId:20}),
    moveRules:deepFreeze({name_it:'Azione'}),
    stagedDamage:deepFreeze({damage:2})
  });
  assert.equal(skip.status,'skipped');
}

// 3. planCloseoutStartRound: future entries kept, exact target hit, replacement on switch-out, sequential virtual HP, lethal & dedupe
{
  const delayed=deepFreeze([
    {round:3,target:'p:2',team:'rossi',id:20,damage:4,name:'Divinazione',lethal:true,actionId:'fs-1'},
    {round:3,target:'p:2',team:'rossi',id:20,damage:4,name:'Divinazione',lethal:true,actionId:'fs-1'}, // duplicate
    {round:3,target:'p:3',team:'blu',id:30,damage:5,name:'Obbliderio',lethal:false,actionId:'dd-1'},
    {round:4,target:'p:4',team:'blu',id:40,damage:3,name:'Divinazione',lethal:false,actionId:'fs-future'}
  ]);
  const participants=deepFreeze({
    'p:2':{key:'p:2',team:'rossi',active:false,pokemonId:20}, // switched out!
    'p:2b':{key:'p:2b',team:'rossi',active:true,pokemonId:21}, // replacement
    'p:3':{key:'p:3',team:'blu',active:true,pokemonId:30}
  });
  const cards=deepFreeze({
    '20':{hpCurrent:10},
    '21':{hpCurrent:3},
    '30':{hpCurrent:8}
  });
  const res=planCloseoutStartRound({
    round:3,
    closeoutDelayed:delayed,
    participants,
    cardsByPokemonId:cards
  });
  // Round 4 entry stays queued
  assert.equal(res.nextCloseoutDelayed.length,1);
  assert.equal(res.nextCloseoutDelayed[0].actionId,'fs-future');

  // 3 outcomes: replacement hit (faints p:2b), duplicate skipped, direct hit on p:3
  assert.equal(res.outcomes.length,3);
  assert.equal(res.outcomes[0].status,'applied');
  assert.equal(res.outcomes[0].replacedTarget,true);
  assert.equal(res.outcomes[0].targetKey,'p:2b');
  assert.equal(res.outcomes[0].applied?.hpBefore,3);
  assert.equal(res.outcomes[0].applied?.hpAfter,0);
  assert.equal(res.outcomes[0].applied?.fainted,true);
  assert.equal(res.outcomes[0].applied?.lethal,true);

  assert.equal(res.outcomes[1].status,'skipped_duplicate');

  assert.equal(res.outcomes[2].status,'applied');
  assert.equal(res.outcomes[2].replacedTarget,false);
  assert.equal(res.outcomes[2].targetKey,'p:3');
  assert.equal(res.outcomes[2].applied?.hpBefore,8);
  assert.equal(res.outcomes[2].applied?.hpAfter,3);
  assert.equal(res.outcomes[2].applied?.fainted,false);
  assert.equal(res.hpChanges.length,2);
  assert.deepEqual(res.processedActionIds,['fs-1','dd-1']);

  // No living teammate when switched out -> skipped_no_target
  const noTarget=planCloseoutStartRound({
    round:3,
    closeoutDelayed:deepFreeze([{round:3,target:'p:2',team:'rossi',id:20,damage:4,name:'Divinazione',lethal:false}]),
    participants:deepFreeze({'p:2':{key:'p:2',team:'rossi',active:false,pokemonId:20}}),
    cardsByPokemonId:deepFreeze({'20':{hpCurrent:10}})
  });
  assert.equal(noTarget.outcomes[0].status,'skipped_no_target');
  assert.equal(noTarget.hpChanges.length,0);

  // Two hits in the same round: first KOs p:2b, second redirects to living teammate p:2c
  const chain=planCloseoutStartRound({
    round:3,
    closeoutDelayed:deepFreeze([
      {round:3,target:'p:2',team:'rossi',id:20,damage:4,name:'Divinazione',lethal:false,actionId:'c1'},
      {round:3,target:'p:2',team:'rossi',id:20,damage:3,name:'Obbliderio',lethal:false,actionId:'c2'}
    ]),
    participants:deepFreeze({
      'p:2':{key:'p:2',team:'rossi',active:false,pokemonId:20},
      'p:2b':{key:'p:2b',team:'rossi',active:true,pokemonId:21},
      'p:2c':{key:'p:2c',team:'rossi',active:true,pokemonId:22}
    }),
    cardsByPokemonId:deepFreeze({'21':{hpCurrent:3},'22':{hpCurrent:7}})
  });
  assert.equal(chain.outcomes[0].targetKey,'p:2b');
  assert.equal(chain.outcomes[0].applied?.fainted,true);
  assert.equal(chain.outcomes[1].targetKey,'p:2c');
  assert.equal(chain.outcomes[1].applied?.hpAfter,4);

  // Zero damage skipped cleanly
  const zero=planCloseoutStartRound({
    round:3,
    closeoutDelayed:deepFreeze([{round:3,target:'p:3',team:'blu',id:30,damage:0,name:'Divinazione',lethal:false}]),
    participants,
    cardsByPokemonId:cards
  });
  assert.equal(zero.outcomes[0].status,'skipped_zero_damage');
  assert.equal(zero.hpChanges.length,0);
}

console.log('battle-closeout-delayed smoke OK');
