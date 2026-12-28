import assert from 'node:assert/strict';
import {
  planAbilityWeather,
  planApplyMoveEffect,
  planEntryHazards,
  planSetWeather,
  planSynchronize
} from './battle-field-events.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'){
    Object.freeze(value);
    for(const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// 1. planSetWeather
assert.equal(planSetWeather({
  state:deepFreeze({airLock:true,effects:{}}),
  weather:'Pioggia',rounds:4,owner:null
}).status,'blocked');
assert.equal(planSetWeather({
  state:deepFreeze({terrainSuppressed:true,effects:{}}),
  weather:'Pioggia',rounds:4,owner:null
}).status,'blocked');
assert.equal(planSetWeather({
  state:deepFreeze({effects:{w1:{kind:'Meteo',name:'Pioggia'}}}),
  weather:'Pioggia',rounds:4,owner:null
}).status,'unchanged');
assert.equal(planSetWeather({
  state:deepFreeze({effects:{w1:{kind:'Meteo',name:'Temporale'}}}),
  weather:'Pioggia',rounds:4,owner:null
}).status,'blocked');
assert.equal(planSetWeather({
  state:deepFreeze({effects:{w1:{kind:'Meteo',name:'Temporale'}}}),
  weather:'Desertico',rounds:null,owner:'p:2'
}).status,'set');
assert.equal(planSetWeather({
  state:deepFreeze({effects:{w1:{kind:'Meteo',name:'Vento Misterioso'}}}),
  weather:'Desertico',rounds:null,owner:'p:2'
}).status,'blocked');

const setSun=planSetWeather({
  state:deepFreeze({effects:{old:{kind:'Meteo',name:'Pioggia'}}}),
  weather:'Sole Cocente',rounds:4,owner:null
});
assert.equal(setSun.status,'set');
assert.deepEqual(setSun.removeEffectKeys,['old']);
assert.equal(setSun.effect.name,'Sole Cocente');

// 2. planAbilityWeather
const participants=deepFreeze({
  'p:1':{key:'p:1',name:'Pelipper',team:'blu',pokemonId:1,active:true},
  'p:2':{key:'p:2',name:'Groudon',team:'rosso',pokemonId:2,active:true},
  'p:3':{key:'p:3',name:'Rayquaza',team:'blu',pokemonId:3,active:false}
});
const cards=deepFreeze({
  '1':{dbId:1,hpCurrent:10,willMax:5,types:'Acqua/Volante',abilities:['Piovischio']},
  '2':{dbId:2,hpCurrent:14,willMax:7,types:'Terra/Fuoco',abilities:['Terra Estrema']},
  '3':{dbId:3,hpCurrent:12,willMax:8,types:'Drago/Volante',abilities:['Riparo']}
});

// Extreme weather beats regular weather
const aw1=planAbilityWeather({
  state:deepFreeze({round:1,participants,effects:{}}),
  previousParticipants:{},
  cardsByPokemonId:cards
});
assert.equal(aw1.winnerKey,'p:2');
assert.equal(aw1.weather,'Desertico');
assert.equal(aw1.messages[0],'Groudon · Desertico finché resta in campo');

// Air Lock suppresses ability weather
const awAir=planAbilityWeather({
  state:deepFreeze({
    round:1,
    participants:{...participants,'p:3':{...participants['p:3'],active:true}},
    effects:{}
  }),
  previousParticipants:{},
  cardsByPokemonId:cards
});
assert.equal(awAir.airLock,true);
assert.equal(awAir.setWeather,null);

// Owner leaving clears managed weather and promotes remaining weather setter
const awLeave=planAbilityWeather({
  state:deepFreeze({
    round:2,
    participants:{'p:1':participants['p:1'],'p:2':{...participants['p:2'],active:false}},
    effects:{'managed-weather':{kind:'Meteo',name:'Desertico',owner:'p:2'}}
  }),
  previousParticipants:deepFreeze({'p:1':{active:true,pokemonId:1},'p:2':{active:true,pokemonId:2}}),
  cardsByPokemonId:cards
});
assert.equal(awLeave.clearManagedWeather,true);
assert.equal(awLeave.winnerKey,'p:1');
assert.equal(awLeave.weather,'Pioggia');

// 3. planEntryHazards
const hazardState=deepFreeze({
  round:2,
  participants:{
    'p:10':{key:'p:10',name:'Charizard',team:'rosso',pokemonId:10,active:true},
    'p:11':{key:'p:11',name:'Nidoking',team:'rosso',pokemonId:11,active:true},
    'p:12':{key:'p:12',name:'Booted',team:'rosso',pokemonId:12,active:true}
  },
  effects:{
    'sr:rosso':{kind:'Pericolo',name:'Levitoroccia',team:'rosso',fieldRule:{hazard:'stealth-rock'}},
    'spikes:rosso':{kind:'Pericolo',name:'Punte',team:'rosso'},
    'toxic-spikes:rosso':{kind:'Pericolo',name:'Fielepunte',team:'rosso'}
  }
});
const hazardCards=deepFreeze({
  '10':{dbId:10,hpCurrent:10,types:'Fuoco/Volante',abilities:['Aiutofuoco']},
  '11':{dbId:11,hpCurrent:10,types:'Veleno/Terra',abilities:['Velenopunto']},
  '12':{dbId:12,hpCurrent:10,types:'Normale',abilities:[],heldEffects:[{kind:'entryHazardImmunity'}]}
});

// Missing Toxic Spikes roll emits pendingDecision
const hazPending=planEntryHazards({
  state:hazardState,previousParticipants:{},cardsByPokemonId:hazardCards
});
assert.equal(hazPending.pendingDecisions.length,1);
assert.equal(hazPending.pendingDecisions[0].targetKey,'p:11');
assert.equal(hazPending.ingressGenerations['p:10'],1);

// Full hazard resolution
const hazDone=planEntryHazards({
  state:hazardState,
  previousParticipants:{},
  cardsByPokemonId:hazardCards,
  toxicSpikesFacesByKey:{
    'p:11:toxic-spikes:rosso':[6],
    'p:10:toxic-spikes:rosso':[2]
  }
});
// Charizard is Flying -> immune to Spikes & Toxic Spikes, weak x2 (+2) to Stealth Rock -> 1+2=3
const charRock=hazDone.actions.find((a)=>a.targetKey==='p:10'&&a.kind==='hpDamage');
assert.equal(charRock.damage,3);
assert.equal(hazDone.skipped.some((s)=>s.targetKey==='p:12'&&s.reason==='hazard_item_immunity'),true);
assert.equal(hazDone.skipped.some((s)=>s.targetKey==='p:10'&&s.reason==='ground_immune'),true);
assert.equal(hazDone.skipped.some((s)=>s.targetKey==='p:11'&&s.reason==='condition_blocked'),true);

// 4. planSynchronize
const syncState=deepFreeze({
  round:3,
  participants:{
    'p:a':{key:'p:a',name:'Pikachu',team:'blu',pokemonId:1,active:true},
    'p:b':{key:'p:b',name:'Umbreon',team:'rosso',pokemonId:2,active:true}
  },
  effects:{},
  lastMove:{'p:a':99},
  flinchRound:{}
});
assert.deepEqual(planSynchronize({
  state:syncState,
  source:syncState.participants['p:a'],
  target:syncState.participants['p:b'],
  sourceCard:{dbId:1,hpCurrent:8,types:'Normale',abilities:[],statusCondition:'Sano'},
  targetCard:{dbId:2,hpCurrent:10,types:'Buio',abilities:['Sincronismo']},
  conditionLabel:'Avvelenamento'
}),{
  triggered:true,
  targetKey:'p:a',
  condition:'poison',
  loved:'p:b',
  moveId:99,
  origin:'Sincronismo'
});
// Electric immune to paralysis
assert.equal(planSynchronize({
  state:syncState,
  source:syncState.participants['p:a'],
  target:syncState.participants['p:b'],
  sourceCard:{dbId:1,hpCurrent:8,types:'Elettro',abilities:[],statusCondition:'Sano'},
  targetCard:{dbId:2,hpCurrent:10,types:'Buio',abilities:['Sincronismo']},
  conditionLabel:'Paralisi'
}).triggered,false);
// Disable requires learned lastMove
assert.equal(planSynchronize({
  state:syncState,
  source:syncState.participants['p:a'],
  target:syncState.participants['p:b'],
  sourceCard:{dbId:1,hpCurrent:8,types:'Normale',abilities:[],moves:[{id:99,isLearned:false}]},
  targetCard:{dbId:2,hpCurrent:10,types:'Buio',abilities:['Sincronismo']},
  conditionLabel:'Inibizione'
}).triggered,false);

// 5. planApplyMoveEffect
const moveState=deepFreeze({
  round:2,
  participants:syncState.participants,
  pending:{atk1:{kind:'move',targets:['p:a']}}
});
assert.equal(planApplyMoveEffect({
  state:moveState,pending:{reactionTo:'atk1'},
  rules:{slug:'protect',name_it:'Protezione'},
  source:{key:'p:a',team:'blu'},target:{key:'p:b',team:'rosso'}
}).pendingShieldPatch.pendingId,'atk1');
assert.equal(planApplyMoveEffect({
  state:deepFreeze({...moveState,terrainSuppressed:true}),pending:{},
  rules:{slug:'trick-room',name_it:'Distortozona'},
  source:{key:'p:a',team:'blu'},target:{key:'p:b',team:'rosso'}
}).message,'Zeroformazione · effetto sul campo annullato');
assert.equal(planApplyMoveEffect({
  state:moveState,pending:{},
  rules:{slug:'helping-hand',name_it:'Altruismo'},
  source:{key:'p:a',team:'blu'},target:{key:'p:b',team:'blu'}
}).combatEffectPatch.field,'help');
assert.equal(planApplyMoveEffect({
  state:moveState,pending:{},
  rules:{slug:'reflect',name_it:'Riflesso',mechanicsProfile:{mechanics:[{kind:'fieldEffect'}]}},
  source:{key:'p:a',team:'blu'},target:{key:'p:b',team:'rosso'}
}).applied,false);

console.log('battle-field-events smoke OK');
