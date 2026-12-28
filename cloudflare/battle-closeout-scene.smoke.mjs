import assert from 'node:assert/strict';
import {
  planCloseoutRoundLifecycle,
  planCloseoutScene
} from './battle-closeout-scene.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

const source=deepFreeze({key:'p:1',team:'blu',active:true,pokemonId:10});
const target=deepFreeze({key:'p:2',team:'rossi',active:true,pokemonId:20});
const user=deepFreeze({
  dbId:10,hpCurrent:10,types:'Fuoco/Elettro',
  abilities:[{slug:'blaze',name:'Aiutofuoco',isActive:true}],
  stats:{str:4,spe:3},derived:{defense:2,specialDefense:2}
});
const card=deepFreeze({
  dbId:20,hpCurrent:8,types:'Acqua/Erba',
  abilities:[{slug:'levitate',name:'Levitazione',isActive:true}],
  stats:{str:2,spe:5},derived:{defense:4,specialDefense:1}
});

// 1. moveRestriction: knownByOpponent, support, previousRound (respects allyStatusBlocked)
{
  const imprison=planCloseoutScene({
    state:deepFreeze({round:2}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'moveRestriction',mode:'knownByOpponent'}]}}),
    source,target,user,card
  });
  assert.equal(imprison.applied,true);
  assert.equal(imprison.nextCloseout['10'].imprison,true);

  const taunt=planCloseoutScene({
    state:deepFreeze({round:2}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'moveRestriction',mode:'support'}]}}),
    source,target,user,card
  });
  assert.equal(taunt.nextCloseout['20'].supportUntil,5);
  assert.equal(taunt.notes[0],'Uso delle mosse limitato per quattro round');

  const blocked=planCloseoutScene({
    state:deepFreeze({round:2}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'moveRestriction',mode:'previousRound'}]}}),
    source,target,user,card,allyStatusBlocked:true
  });
  assert.equal(blocked.nextCloseout['20']?.previousRoundUntil,undefined);
}

// 2. sceneAbility: insomnia, suppress, conditionalSuppress, copy, give, swap
{
  const ins=planCloseoutScene({
    state:deepFreeze({round:2}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneAbility',mode:'insomnia'}]}}),
    source,target,user,card
  });
  assert.equal(ins.syncGasRequired,true);
  assert.equal(ins.nextAbilityOverrides[20]?.[0]?.nameEn,'Insomnia');

  const sup=planCloseoutScene({
    state:deepFreeze({round:2}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneAbility',mode:'suppress'}]}}),
    source,target,user,card
  });
  assert.deepEqual(sup.nextAbilityOverrides[20],[]);

  const condMiss=planCloseoutScene({
    state:deepFreeze({round:2,combatEffects:{'p:1':{damageThisTurn:{'20':{round:1}}}}}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneAbility',mode:'conditionalSuppress'}]}}),
    source,target,user,card
  });
  assert.equal(condMiss.nextAbilityOverrides[20],undefined);

  const condHit=planCloseoutScene({
    state:deepFreeze({round:2,combatEffects:{'p:1':{damageThisTurn:{'20':{round:2}}}}}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneAbility',mode:'conditionalSuppress'}]}}),
    source,target,user,card
  });
  assert.deepEqual(condHit.nextAbilityOverrides[20],[]);

  const swap=planCloseoutScene({
    state:deepFreeze({round:2}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneAbility',mode:'swap'}]}}),
    source,target,user,card
  });
  assert.equal(swap.nextAbilityOverrides[10]?.[0]?.slug,'levitate');
  assert.equal(swap.nextAbilityOverrides[20]?.[0]?.slug,'blaze');
}

// 3. sceneTypeExchange: copy, randomPrimary (pending vs explicit), dropFire, dropElectric
{
  const copied=planCloseoutScene({
    state:deepFreeze({round:1}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneTypeExchange',mode:'copy'}]}}),
    source,target,user,card
  });
  assert.deepEqual(copied.nextMoveTypeChanges[10],{replace:'water/grass',allowTypeless:true});

  const randPending=planCloseoutScene({
    state:deepFreeze({round:1}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneTypeExchange',mode:'randomPrimary'}]}}),
    source,target,user,card
  });
  assert.equal(randPending.pendingDecisions.length,1);
  assert.equal(randPending.pendingDecisions[0].candidates.includes('fire'),false);
  assert.equal(randPending.pendingDecisions[0].candidates.includes('electric'),false);

  const randChosen=planCloseoutScene({
    state:deepFreeze({round:1}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneTypeExchange',mode:'randomPrimary'}]}}),
    source,target,user,card,selectedPrimaryType:'dragon'
  });
  assert.deepEqual(randChosen.nextMoveTypeChanges[10],{replace:'dragon/electric',allowTypeless:true});

  const dropFire=planCloseoutScene({
    state:deepFreeze({round:1}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneTypeExchange',mode:'dropFire'}]}}),
    source,target,user,card
  });
  assert.deepEqual(dropFire.nextMoveTypeChanges[10],{replace:'electric',allowTypeless:true});
  assert.equal(dropFire.nextCloseout['10'].powerZero?.fire,true);

  const dropElec=planCloseoutScene({
    state:deepFreeze({round:1}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneTypeExchange',mode:'dropElectric'}]}}),
    source,target,user,card
  });
  assert.deepEqual(dropElec.nextMoveTypeChanges[10],{replace:'fire',allowTypeless:true});
  assert.equal(dropElec.nextCloseout['10'].powerZero?.electric,true);
}

// 4. sceneStatExchange delegates cleanly (and skips stealIncreases per PHP line 225)
{
  const pSwap=planCloseoutScene({
    state:deepFreeze({round:1}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneStatExchange',mode:'powerSwap'}]}}),
    source,target,user,card
  });
  assert.deepEqual(pSwap.nextCloseout['10'].statOffsets,{str:-2,spe:2});
  assert.deepEqual(pSwap.nextCloseout['20'].statOffsets,{str:2,spe:-2});

  const stealSkipped=planCloseoutScene({
    state:deepFreeze({round:1,statEffects:{'p:2':{str:{up:{amount:2}}}}}),
    rules:deepFreeze({mechanicsProfile:{mechanics:[{kind:'sceneStatExchange',mode:'stealIncreases'}]}}),
    source,target,user,card
  });
  assert.equal(stealSkipped.nextStatEffects['p:2'].str.up.amount,2);
}

// 5. planCloseoutRoundLifecycle: perishAt, venomDrench, lifeDew
{
  const res=planCloseoutRoundLifecycle({
    state:deepFreeze({
      round:3,
      participants:{
        'p:1':{key:'p:1',active:true,pokemonId:10},
        'p:2':{key:'p:2',active:false,pokemonId:20},
        'p:3':{key:'p:3',active:true,pokemonId:30}
      },
      closeout:{
        '10':{perishAt:4,venomDrench:{round:3,source:'p:3'},lifeDew:3},
        '20':{perishAt:4,lifeDew:5},
        '30':{lifeDew:4}
      }
    }),
    cardsByPokemonId:deepFreeze({'10':{hpCurrent:6},'20':{hpCurrent:8},'30':{hpCurrent:5}})
  });
  assert.equal(res.perishSacrifices.length,1);
  assert.equal(res.perishSacrifices[0].pokemonId,10);
  assert.equal(res.perishSacrifices[0].delta,-6);
  assert.equal(res.nextCloseout['10'].perishAt,undefined);
  assert.equal(res.nextCloseout['20'].perishAt,undefined); // cleared because inactive
  assert.equal(res.venomDrenchTriggers.length,1);
  assert.equal(res.nextCloseout['10'].venomDrench,undefined);
  assert.equal(res.lifeDewHeals.length,2); // p:1 (lifeDew===3) and p:3 (lifeDew===4); p:2 inactive
  assert.equal(res.nextCloseout['10'].lifeDew,undefined); // cleared because <= 3
  assert.equal(res.nextCloseout['30'].lifeDew,4);
}

console.log('battle-closeout-scene smoke OK');
