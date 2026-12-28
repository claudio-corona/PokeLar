import assert from 'node:assert/strict';
import {
  planCommander,
  planFormRound,
  planIceWeather,
  planPairCommander,
  planReleaseCommander,
  planSchoolingArrival
} from './battle-form-abilities.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'){
    Object.freeze(value);
    for(const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const participants=deepFreeze({
  'p:1':{key:'p:1',name:'Tatsugiri',team:'blu',pokemonId:1,active:true},
  'p:2':{key:'p:2',name:'Dondozo',team:'blu',pokemonId:2,active:true},
  'p:3':{key:'p:3',name:'Dondozo-B',team:'blu',pokemonId:3,active:true},
  'p:4':{key:'p:4',name:'Eiscue',team:'rosso',pokemonId:4,active:true}
});

const cards=deepFreeze({
  '1':{dbId:1,dexNumber:978,species:'Tatsugiri',hpCurrent:8,hpMax:10,abilities:['Torre di Comando']},
  '2':{dbId:2,dexNumber:977,species:'Dondozo',hpCurrent:14,hpMax:16,abilities:['Imprudenza'],battleProfile:{}},
  '3':{dbId:3,dexNumber:977,species:'Dondozo',hpCurrent:12,hpMax:16,abilities:['Imprudenza'],battleProfile:{commanderScene:77}},
  '4':{dbId:4,dexNumber:875,species:'Eiscue No-Ice',hpCurrent:7,hpMax:12,abilities:['Gelofaccia']}
});

// 1 & 2. planCommander / planPairCommander
const multiCmd=planCommander({
  state:deepFreeze({round:1,sceneBattleId:77,participants:{'p:1':participants['p:1'],'p:2':participants['p:2'],'p:3':participants['p:3']}}),
  rosterAbilities:deepFreeze({'p:1':['Torre di Comando']}),
  cardsByPokemonId:cards
});
assert.equal(multiCmd.pairings.length,0);
assert.equal(multiCmd.pendingDecisions.length,1);
assert.deepEqual(multiCmd.pendingDecisions[0].options,{'p:2':'Dondozo','p:3':'Dondozo-B'});

const singleCmd=planCommander({
  state:deepFreeze({round:1,sceneBattleId:77,participants:{'p:1':participants['p:1'],'p:2':participants['p:2']}}),
  rosterAbilities:deepFreeze({'p:1':['Torre di Comando']}),
  cardsByPokemonId:cards
});
assert.equal(singleCmd.pairings.length,1);
assert.equal(singleCmd.pairings[0].commanderTarget,'p:2');
assert.deepEqual(singleCmd.pairings[0].commanderScenePatch,{pokemonId:2,sceneBattleId:77});
assert.equal(singleCmd.pairings[0].abilityStatsPatch.str,2);
assert.equal(singleCmd.pairings[0].abilityStatsPatch.specialDefense,2);
assert.deepEqual(singleCmd.messages,['Tatsugiri · Torre di Comando · Dondozo']);

// Incompatible scene rejected
assert.equal(planPairCommander({
  state:deepFreeze({round:1,sceneBattleId:88,participants:{'p:1':participants['p:1'],'p:3':participants['p:3']}}),
  commanderKey:'p:1',dondozoKey:'p:3',cardsByPokemonId:cards
}).status,'error');

// 3. planReleaseCommander
assert.deepEqual(planReleaseCommander({
  state:deepFreeze({participants}),
  battleId:77,
  cardsByPokemonId:cards
}),[3]);

// 4. planIceWeather
const iceSet=planIceWeather({
  state:deepFreeze({
    round:2,
    turnSequence:1,
    effects:{w1:{kind:'Meteo',name:'Neve'}},
    participants:{'p:4':participants['p:4'],'p:2':participants['p:2']},
    combatEffects:{}
  }),
  cardsByPokemonId:cards
});
assert.equal(iceSet.cold,true);
assert.equal(iceSet.setIceColdSince['p:4'],3); // turnSequence != 0 adds +1
assert.deepEqual(iceSet.clearIceColdSince,['p:2']);

// 5. planSchoolingArrival
assert.deepEqual(
  planSchoolingArrival({key:'p:w',pokemonId:10},{dbId:10,rank:'Advanced'}),
  {
    ok:true,
    participantKey:'p:w',
    pokemonId:10,
    targetForm:'wishiwashi-school',
    nextRank:'Ace',
    restoreHp:true,
    clearKeys:['schoolingDue','schoolingCancelled']
  }
);
assert.equal(planSchoolingArrival({key:'p:w',pokemonId:10},{dbId:10,rank:'Unknown'}).ok,false);

// 6. planFormRound (all 5 form abilities)
const formState=deepFreeze({
  round:3,
  participants:{
    w:{key:'w',name:'Wishiwashi',team:'blu',pokemonId:10,active:true},
    d:{key:'d',name:'Darmanitan',team:'blu',pokemonId:11,active:true},
    e:{key:'e',name:'Eiscue',team:'rosso',pokemonId:4,active:true},
    m:{key:'m',name:'Morpeko',team:'rosso',pokemonId:12,active:true},
    z:{key:'z',name:'Zygarde',team:'blu',pokemonId:13,active:true}
  },
  combatEffects:{
    w:{schoolingDue:4},
    e:{iceColdSince:3}
  },
  battleForms:{
    '12':{slug:'morpeko-hangry'}
  }
});
const formCards=deepFreeze({
  ...cards,
  '10':{dbId:10,dexNumber:746,species:'Wishiwashi',rank:'Master',hpCurrent:4,hpMax:8,abilities:['Banco']},
  '11':{dbId:11,dexNumber:555,species:'Darmanitan Galarian',hpCurrent:5,hpMax:12,abilities:['Stato Zen']},
  '12':{dbId:12,dexNumber:877,species:'Morpeko',hpCurrent:9,hpMax:10,abilities:['Pancialterna']},
  '13':{dbId:13,dexNumber:718,species:'Zygarde',catalogFormKey:'',hpCurrent:6,hpMax:12,abilities:['Sciamefusione']}
});
const formRes=planFormRound({state:formState,cardsByPokemonId:formCards});
assert.equal(formRes.actions.length,5);
assert.equal(formRes.actions[0].nextRank,'Champion'); // Master (+2 capped at Champion)
assert.equal(formRes.actions[1].form,'darmanitan-galarian-zen');
assert.equal(formRes.actions[2].iceFaceHp,2);
assert.equal(formRes.actions[3].form,''); // hangry -> full belly
assert.equal(formRes.actions[4].form,'zygarde-100');

console.log('battle-form-abilities smoke OK');
