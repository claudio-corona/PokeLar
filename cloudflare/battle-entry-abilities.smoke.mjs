import assert from 'node:assert/strict';
import {
  planAbilityCondition,
  planApplyTerrainConditions,
  planEntryAbilities,
  planSyncGas,
} from './battle-entry-abilities.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. planAbilityCondition: pending_roll, missed, pending_choice, blocked, applied
{
  const origin={key:'p:1',team:'blu',name:'Pikachu',active:true,pokemonId:1};
  const recipient={key:'p:2',team:'rossi',name:'Bulbasaur',active:true,pokemonId:2};
  const state=deepFreeze({
    round:2,
    effects:{},
    participants:{'p:1':origin,'p:2':recipient},
  });
  const cards=deepFreeze({
    'p:1':{hpCurrent:10,abilities:[{slug:'static',isActive:true}]},
    'p:2':{hpCurrent:10,types:'Erba/Veleno',abilities:[]},
  });

  const pendingRoll=planAbilityCondition({
    state,origin,recipient,card:cards['p:2'],cards,
    dice:2,conditions:['paralysis'],label:'Statico',
  });
  assert.equal(pendingRoll.status,'pending_roll');
  assert.equal(pendingRoll.opportunityDice,2);

  const missed=planAbilityCondition({
    state,origin,recipient,card:cards['p:2'],cards,
    dice:2,conditions:['paralysis'],label:'Statico',rollFaces:[1,5],
  });
  assert.equal(missed.status,'missed');
  assert.equal(missed.applied,false);

  const pendingChoice=planAbilityCondition({
    state,origin,recipient,card:cards['p:2'],cards,
    dice:2,conditions:['paralysis','poison'],label:'Spargispora',rollFaces:[6,2],
  });
  assert.equal(pendingChoice.status,'pending_choice');
  assert.deepEqual(pendingChoice.candidates,['paralysis','poison']);

  const blockedPoison=planAbilityCondition({
    state,origin,recipient,card:cards['p:2'],cards,
    dice:0,conditions:['poison'],label:'Spargispora',
  });
  assert.equal(blockedPoison.status,'blocked');
  assert.equal(blockedPoison.blockedReason,'condition_immune');

  const applied=planAbilityCondition({
    state,origin,recipient,card:cards['p:2'],cards,
    dice:2,conditions:['paralysis','sleep'],label:'Spargispora',
    rollFaces:[3,6],chosenCondition:'paralysis',
  });
  assert.equal(applied.status,'applied');
  assert.equal(applied.applied,true);
  assert.deepEqual(applied.conditionEdit?.payload,{condition:'paralysis',loved:'p:1'});

  // Blocked by rain for majorBurn
  const rainState=deepFreeze({
    round:2,
    effects:{weather:{key:'weather',kind:'Meteo',name:'Pioggia'}},
    participants:{'p:1':origin,'p:2':recipient},
  });
  const blockedRain=planAbilityCondition({
    state:rainState,origin,recipient,card:cards['p:2'],cards,
    dice:0,conditions:['majorBurn'],label:'Corpodifuoco',
  });
  assert.equal(blockedRain.status,'blocked');

  // Blocked by ally sweet-veil for sleep
  const ally={key:'p:3',team:'rossi',name:'Alcremie',active:true,pokemonId:3};
  const veilState=deepFreeze({
    round:2,
    effects:{},
    participants:{'p:1':origin,'p:2':recipient,'p:3':ally},
  });
  const veilCards=deepFreeze({
    ...cards,
    'p:3':{hpCurrent:10,abilities:[{slug:'sweet-veil',isActive:true}]},
  });
  const blockedVeil=planAbilityCondition({
    state:veilState,origin,recipient,card:veilCards['p:2'],cards:veilCards,
    dice:0,conditions:['sleep'],label:'Spargispora',
  });
  assert.equal(blockedVeil.status,'blocked');
  assert.equal(blockedVeil.blockedReason,'ally_status_blocked');
}

// 2. planApplyTerrainConditions: electric clears sleep only for grounded; fairy clears all known conditions
{
  const participants={
    'p:1':{key:'p:1',team:'blu',active:true,pokemonId:1},
    'p:2':{key:'p:2',team:'rossi',active:true,pokemonId:2},
  };
  const cards=deepFreeze({
    'p:1':{hpCurrent:10,types:'Normale',statusCondition:'Sonno, Paralisi'},
    'p:2':{hpCurrent:10,types:'Volante',statusCondition:'Sonno'},
  });
  const elec=planApplyTerrainConditions({
    state:deepFreeze({
      effects:{t:{kind:'Terreno',name:'Campo Elettrico'}},
      participants,
    }),
    cards,
  });
  assert.equal(elec.terrain,'electric');
  assert.equal(elec.statusUpdates.length,1);
  assert.equal(elec.statusUpdates[0].key,'p:1');
  assert.equal(elec.statusUpdates[0].after,'Paralisi');

  const fairy=planApplyTerrainConditions({
    state:deepFreeze({
      effects:{t:{kind:'Terreno',name:'Campo Nebbioso'}},
      participants,
    }),
    cards,
  });
  assert.equal(fairy.terrain,'fairy');
  assert.equal(fairy.statusUpdates.length,2);
  assert.equal(fairy.statusUpdates[0].after,'');
  assert.equal(fairy.statusUpdates[1].after,'');
}

// 3. planEntryAbilities: surge, screen-cleaner, supreme-overlord, trace, anticipation, pressure, unburden, defiant, curious-medicine
{
  const state=deepFreeze({
    round:3,
    effects:{
      b1:{key:'b1',kind:'Barriera',name:'Riflesso'},
    },
    participants:{
      'p:1':{key:'p:1',team:'blu',name:'Kingambit',active:true,pokemonId:10},
      'p:2':{key:'p:2',team:'blu',name:'FaintedAlly',active:false,pokemonId:11},
      'p:3':{key:'p:3',team:'rossi',name:'TapuKoko',active:true,pokemonId:20},
      'p:4':{key:'p:4',team:'rossi',name:'Incineroar',active:true,pokemonId:21},
    },
    combatEffects:{
      'p:1':{heldItemObserved:true},
      'p:2':{hasEntered:true},
    },
    statEffects:{
      'p:1':{str:-1},
    },
  });
  const previousParticipants=deepFreeze({
    'p:4':{active:true},
  });
  const cards=deepFreeze({
    'p:1':{
      hpCurrent:10,willCurrent:6,willMax:6,types:'Buio/Acciaio',
      abilities:[
        {slug:'supreme-overlord',isActive:true},
        {slug:'defiant',isActive:true},
        {slug:'unburden',isActive:true},
        {slug:'screen-cleaner',isActive:true},
        {slug:'pressure',isActive:true},
        {slug:'anticipation',isActive:true},
        {slug:'dauntless-shield',isActive:true},
        {slug:'intrepid-sword',isActive:true},
        {slug:'slow-start',isActive:true},
      ],
    },
    'p:2':{hpCurrent:0,willCurrent:0,willMax:4,types:'Normale',abilities:[]},
    'p:3':{
      hpCurrent:10,willCurrent:5,willMax:8,types:'Elettro/Folletto',
      abilities:[{slug:'electric-surge',isActive:true}],
      moves:[{id:1,name:'Zuffa',isLearned:true,category:'physical',type:'Lotta',rules:{}}],
    },
    'p:4':{
      hpCurrent:10,willCurrent:1,willMax:5,types:'Fuoco/Buio',
      abilities:[{slug:'intimidate',isActive:true}],
      moves:[],
    },
  });

  const res=planEntryAbilities({state,previousParticipants,cards});
  assert.equal(res.effectsChanged,true);
  assert.equal(res.nextEffects.b1,undefined);
  assert.equal(res.nextEffects['managed-terrain']?.name,'Campo Elettrico');
  assert.equal(res.terrainOwner,'p:3');
  assert.deepEqual(res.nextCombatEffects['p:1']?.abilityStats?.['supreme-overlord'],{str:1,spe:1});
  assert.deepEqual(res.nextCombatEffects['p:1']?.abilityStats?.unburden,{dex:2});
  assert.deepEqual(res.nextCombatEffects['p:1']?.abilityStats?.['dauntless-shield'],{defense:2});
  assert.deepEqual(res.nextCombatEffects['p:1']?.abilityStats?.['intrepid-sword'],{str:2});
  assert.equal(res.nextCombatEffects['p:1']?.anticipation,true);
  assert.equal(res.nextCombatEffects['p:1']?.defiant,true);
  assert.equal(res.nextStatEffects['p:1']?.str,-1);
  assert.equal(res.initiativeChanges['p:1'],-1);
  assert.equal(res.nextFirstPokemonRound[10],3);
  assert.equal(res.willChanges.length,2);
  assert.deepEqual(res.willChanges[0],{
    participantKey:'p:3',pokemonId:20,before:5,after:2,spentLast:false,reason:'pressure',
  });
  assert.deepEqual(res.willChanges[1],{
    participantKey:'p:4',pokemonId:21,before:1,after:0,spentLast:true,reason:'pressure',
  });

  // Trace with 2 enemies -> pending_decision, then resolved with explicit traceChoices
  const traceState=deepFreeze({
    round:1,
    effects:{},
    participants:{
      'p:1':{key:'p:1',team:'blu',name:'Porygon',active:true,pokemonId:30},
      'p:2':{key:'p:2',team:'rossi',name:'A',active:true,pokemonId:31},
      'p:3':{key:'p:3',team:'rossi',name:'B',active:true,pokemonId:32},
    },
  });
  const traceCards=deepFreeze({
    'p:1':{hpCurrent:10,willMax:5,abilities:[{slug:'trace',isActive:true}]},
    'p:2':{hpCurrent:10,willMax:5,abilities:[{slug:'levitate',name:'Levitazione',isActive:true}]},
    'p:3':{hpCurrent:10,willMax:5,abilities:[{slug:'flash-fire',name:'Fuocardore',isActive:true}]},
  });
  const tracePending=planEntryAbilities({state:traceState,previousParticipants:{},cards:traceCards});
  assert.equal(tracePending.pendingDecisions.length,1);
  assert.equal(tracePending.pendingDecisions[0].type,'traceChoice');
  assert.equal(tracePending.pendingDecisions[0].candidates.length,2);
  const traceChosen=planEntryAbilities({
    state:traceState,previousParticipants:{},cards:traceCards,traceChoices:{'p:1':1},
  });
  assert.equal(traceChosen.pendingDecisions.length,0);
  assert.equal(traceChosen.nextAbilityOverrides[30]?.[0]?.slug,'flash-fire');
}

// 3b. curious-medicine resets ally statEffects, abilityStats attributes, defiant/competitive/speedBoost
{
  const cmState=deepFreeze({
    round:2,
    effects:{},
    participants:{
      'p:1':{key:'p:1',team:'blu',name:'Slowking',active:true,pokemonId:40},
      'p:2':{key:'p:2',team:'blu',name:'Ally',active:true,pokemonId:41},
    },
    combatEffects:{
      'p:2':{
        abilityStats:{'supreme-overlord':{str:2,spe:2},'dauntless-shield':{defense:2}},
        defiant:true,competitive:true,speedBoost:true,
      },
    },
    statEffects:{'p:2':{str:1,dex:2,vit:1,ins:1,spe:1}},
  });
  const cmCards=deepFreeze({
    'p:1':{hpCurrent:10,willMax:5,abilities:[{slug:'curious-medicine',isActive:true}]},
    'p:2':{hpCurrent:10,willMax:5,abilities:[]},
  });
  const cmRes=planEntryAbilities({state:cmState,previousParticipants:{'p:2':{active:true}},cards:cmCards});
  assert.deepEqual(cmRes.nextStatEffects['p:2'],{});
  assert.deepEqual(cmRes.nextCombatEffects['p:2']?.abilityStats?.['supreme-overlord'],{});
  assert.deepEqual(cmRes.nextCombatEffects['p:2']?.abilityStats?.['dauntless-shield'],{defense:2});
  assert.equal(cmRes.nextCombatEffects['p:2']?.defiant,undefined);
  assert.equal(cmRes.nextCombatEffects['p:2']?.competitive,undefined);
  assert.equal(cmRes.nextCombatEffects['p:2']?.speedBoost,undefined);
}

// 4. planSyncGas
{
  const gas=planSyncGas({
    participants:deepFreeze({
      'p:1':{key:'p:1',team:'blu',active:true,pokemonId:1},
      'p:2':{key:'p:2',team:'rossi',active:true,pokemonId:2},
    }),
    cards:deepFreeze({
      'p:1':{hpCurrent:10,abilities:[{slug:'neutralizing-gas',isActive:true}]},
      'p:2':{hpCurrent:0,abilities:[{slug:'neutralizing-gas',isActive:true}]},
    }),
  });
  assert.deepEqual(gas.gasTeams,['blu']);
}

console.log('battle-entry-abilities smoke OK');
