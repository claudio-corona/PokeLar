import assert from 'node:assert/strict';
import {
  planContactAbility,
  planOnHitAbilities,
} from './battle-on-hit-abilities.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. planContactAbility: wandering-spirit swaps, mummy overwrites target, unique/multitype ignored
{
  const swapped=planContactAbility({
    abilityOverrides:deepFreeze({}),
    sourcePokemonId:1,
    victimPokemonId:2,
    attacker:deepFreeze({abilities:[{slug:'wandering-spirit',name:'Anima Errante',isActive:true}]}),
    target:deepFreeze({abilities:[{slug:'intimidate',name:'Prepotenza',isActive:true}]}),
  });
  assert.equal(swapped.label,'Anima Errante');
  assert.equal(swapped.nextAbilityOverrides[1]?.[0]?.slug,'intimidate');
  assert.equal(swapped.nextAbilityOverrides[2]?.[0]?.slug,'wandering-spirit');

  const mummy=planContactAbility({
    abilityOverrides:deepFreeze({}),
    sourcePokemonId:1,
    victimPokemonId:2,
    attacker:deepFreeze({abilities:[{slug:'blaze',name:'Aiutofuoco',isActive:true}]}),
    target:deepFreeze({abilities:[{slug:'mummy',name:'Mummia',isActive:true}]}),
  });
  assert.equal(mummy.label,'Mummia');
  assert.equal(mummy.nextAbilityOverrides[1]?.[0]?.slug,'mummy');
  assert.equal(mummy.nextAbilityOverrides[2],undefined);

  const blocked=planContactAbility({
    abilityOverrides:deepFreeze({}),
    sourcePokemonId:1,
    victimPokemonId:2,
    attacker:deepFreeze({abilities:[{slug:'multitype',isActive:true}]}),
    target:deepFreeze({abilities:[{slug:'mummy',isActive:true}]}),
  });
  assert.equal(blocked.label,null);
}

// 2. Contact damage, toxic-debris, perish-body, cotton-down, gooey, static, sand-spit, seed-sower
{
  const source={key:'p:1',team:'blu',name:'Attacker',active:true,pokemonId:1};
  const victim={key:'p:2',team:'rossi',name:'Defender',active:true,pokemonId:2};
  const ally={key:'p:3',team:'rossi',name:'Ally',active:true,pokemonId:3};
  const state=deepFreeze({
    round:2,
    effects:{},
    participants:{'p:1':source,'p:2':victim,'p:3':ally},
  });
  const attacker=deepFreeze({
    hpCurrent:10,hpMax:10,types:'Lotta',
    abilities:[{slug:'poison-touch',isActive:true}],
  });
  const target=deepFreeze({
    hpCurrent:6,hpMax:10,types:'Terra/Veleno',
    abilities:[
      {slug:'rough-skin',isActive:true},
      {slug:'toxic-debris',isActive:true},
      {slug:'perish-body',isActive:true},
      {slug:'cotton-down',isActive:true},
      {slug:'gooey',isActive:true},
      {slug:'static',isActive:true},
      {slug:'sand-spit',isActive:true},
      {slug:'seed-sower',isActive:true},
      {slug:'stamina',isActive:true},
    ],
  });
  const cards=deepFreeze({'p:1':attacker,'p:2':target,'p:3':{hpCurrent:8,abilities:[]}});

  const res=planOnHitAbilities({
    state,source,victim,attacker,target,cards,
    move:deepFreeze({id:99,name:'Zuffa',type:'Lotta',category:'physical'}),
    applied:{before:10,after:6},
    critical:0,
    immunity:null,
    rules:deepFreeze({closePhysical:true,properties_text:'contatto'}),
    rollContact:false,
    abilityConditionRolls:{static:[6,1,2],'poison-touch':[1,2]},
  });
  assert.equal(res.heldHitRequest,true);
  assert.equal(res.hpChanges[0]?.delta,-1);
  assert.equal(res.nextEffects['toxic-spikes:blu']?.name,'Fielepunte');
  assert.equal(res.nextCombatEffects['p:1']?.perishBodyRound,4);
  assert.equal(res.nextCombatEffects['p:2']?.gooey,true);
  assert.equal(res.nextCombatEffects['p:2']?.abilityStats?.stamina?.defense,1);
  assert.equal(res.nextEffects['managed-terrain']?.name,'Campo Erboso');
  assert.equal(res.nextEffects['managed-weather']?.name,'Tempesta di Sabbia');
  assert.equal(res.traitChanges.filter((t)=>t.label==='Lanugine').length,2);
  assert.equal(res.traitChanges.some((t)=>t.label==='Viscosità'&&t.participantKey==='p:1'),true);
  assert.equal(res.conditionEdits.some((c)=>c.label==='Statico'&&c.recipientKey==='p:1'),true);
  assert.equal(res.pendingRolls.length,0);
}

// 3. KO triggers: aftermath (blocked by damp), innards-out, beast-boost, moxie
{
  const source={key:'p:1',team:'blu',active:true,pokemonId:1};
  const victim={key:'p:2',team:'rossi',active:true,pokemonId:2};
  const dampAlly={key:'p:3',team:'rossi',active:true,pokemonId:3};
  const attacker=deepFreeze({
    hpCurrent:10,types:'Normale',stats:{str:3,dex:5,vit:2,spe:1,ins:2},
    abilities:[{slug:'beast-boost',isActive:true},{slug:'moxie',isActive:true}],
  });
  const target=deepFreeze({
    hpCurrent:4,types:'Spettro',
    abilities:[{slug:'aftermath',isActive:true},{slug:'innards-out',isActive:true}],
  });
  const resNoDamp=planOnHitAbilities({
    state:deepFreeze({round:1,effects:{},participants:{'p:1':source,'p:2':victim}}),
    source,victim,attacker,target,
    cards:deepFreeze({'p:1':attacker,'p:2':target}),
    move:deepFreeze({id:1,name:'Sgranocchio',type:'Buio',category:'physical'}),
    applied:{before:4,after:0},
    critical:0,immunity:null,
    rules:deepFreeze({closePhysical:true,properties_text:'contatto'}),
  });
  assert.equal(resNoDamp.hpChanges[0]?.delta,-6); // 2 aftermath + 4 innards-out
  assert.deepEqual(resNoDamp.nextCombatEffects['p:1']?.abilityStats?.['beast-boost'],{dex:1});
  assert.deepEqual(resNoDamp.nextCombatEffects['p:1']?.abilityStats?.moxie,{str:1});

  const resDamp=planOnHitAbilities({
    state:deepFreeze({round:1,effects:{},participants:{'p:1':source,'p:2':victim,'p:3':dampAlly}}),
    source,victim,attacker,target,
    cards:deepFreeze({'p:1':attacker,'p:2':target,'p:3':{hpCurrent:5,abilities:[{slug:'damp',isActive:true}]}}),
    move:deepFreeze({id:1,name:'Sgranocchio',type:'Buio',category:'physical'}),
    applied:{before:4,after:0},
    critical:0,immunity:null,
    rules:deepFreeze({closePhysical:true,properties_text:'contatto'}),
  });
  assert.equal(resDamp.hpChanges[0]?.delta,-4); // aftermath blocked by damp!
}

// 4. Justified, Anger Point, Flash Fire, Cursed Body, Gulp Missile (load + retaliate)
{
  const source={key:'p:1',team:'blu',active:true,pokemonId:1};
  const victim={key:'p:2',team:'rossi',active:true,pokemonId:2};
  const attacker=deepFreeze({
    dbId:1,hpCurrent:8,hpMax:10,types:'Acqua',
    abilities:[{slug:'gulp-missile',isActive:true}],
  });
  const target=deepFreeze({
    dbId:2,hpCurrent:10,hpMax:10,types:'Buio',
    abilities:[{slug:'justified',isActive:true},{slug:'anger-point',isActive:true},{slug:'cursed-body',isActive:true}],
  });
  const res=planOnHitAbilities({
    state:deepFreeze({round:1,effects:{},participants:{'p:1':source,'p:2':victim}}),
    source,victim,attacker,target,
    cards:deepFreeze({'p:1':attacker,'p:2':target}),
    move:deepFreeze({id:77,name:'Sgranocchio',type:'Buio',category:'physical'}),
    applied:{before:10,after:5},
    critical:1,immunity:null,
    rules:deepFreeze({slug:'surf',closePhysical:false}),
    cursedBodyRollFaces:[2,6,1],
  });
  assert.equal(res.opportunistCopies.length,1);
  assert.equal(res.nextCombatEffects['p:2']?.abilityStats?.justified?.str,1);
  assert.equal(res.nextCombatEffects['p:2']?.abilityStats?.['anger-point']?.str,3);
  assert.deepEqual(res.nextCombatEffects['p:2']?.cursedMoves,[77]);
  assert.equal(res.nextCombatEffects['p:1']?.gulpMissile,'Inghiottitutto');
  assert.equal(res.nextBattleForms[1],'cramorant-gulping');

  // Gulp Missile retaliation with explicit roll
  const retal=planOnHitAbilities({
    state:deepFreeze({
      round:2,effects:{},
      participants:{'p:1':source,'p:2':victim},
      combatEffects:{'p:2':{gulpMissile:'Inghiottintero'}},
      battleForms:{2:'cramorant-gorging'},
    }),
    source,victim,
    attacker:deepFreeze({dbId:1,hpCurrent:10,types:'Normale',abilities:[]}),
    target:deepFreeze({dbId:2,hpCurrent:10,types:'Acqua/Volante',abilities:[{slug:'gulp-missile',isActive:true}]}),
    cards:deepFreeze({'p:1':{hpCurrent:10,types:'Normale'},'p:2':{hpCurrent:10}}),
    move:deepFreeze({id:12,name:'Azione',type:'Normale',category:'physical'}),
    applied:{before:10,after:8},
    critical:0,immunity:null,
    rules:deepFreeze({closePhysical:false}),
    gulpMissileRollSuccesses:2,
  });
  assert.equal(retal.nextCombatEffects['p:2']?.gulpMissile,undefined);
  assert.equal(retal.nextBattleForms[2],undefined);
  assert.equal(retal.hpChanges[0]?.delta,-2);
  assert.equal(retal.conditionEdits[0]?.payload?.condition,'paralysis');

  // Flash Fire immunity flag
  const ff=planOnHitAbilities({
    state:deepFreeze({round:1,effects:{},participants:{'p:1':source,'p:2':victim}}),
    source,victim,
    attacker:deepFreeze({hpCurrent:10,abilities:[]}),
    target:deepFreeze({hpCurrent:10,abilities:[{slug:'flash-fire',isActive:true}]}),
    cards:deepFreeze({}),
    move:deepFreeze({id:5,name:'Lanciafiamme',type:'Fuoco',category:'special'}),
    applied:{before:10,after:10},
    critical:0,immunity:'Fuocardore',
    rules:deepFreeze({}),
  });
  assert.equal(ff.nextCombatEffects['p:2']?.flashFire,true);
}

console.log('battle-on-hit-abilities smoke OK');
