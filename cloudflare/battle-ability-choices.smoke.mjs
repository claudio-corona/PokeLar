import assert from 'node:assert/strict';
import {
  planAbilityChoices,
  planChooseAbility,
} from './battle-ability-choices.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. planAbilityChoices covers entry, form, numeric and conditional options
{
  const state=deepFreeze({
    round:2,
    turnSequence:0,
    effects:{},
    participants:{
      'p:1':{key:'p:1',name:'Arceus',team:'blu',active:true,pokemonId:1,trainerId:9},
      'p:2':{key:'p:2',name:'Ally',team:'blu',active:true,pokemonId:2},
      'p:3':{key:'p:3',name:'Enemy',team:'rossi',active:true,pokemonId:3},
    },
    combatEffects:{
      'p:1':{enteredRound:2},
    },
    conditions:{
      'p:1':{sleep:{origin:'ipnosi'}},
    },
  });
  const pokemon=deepFreeze({
    dbId:1,dexNumber:'#493',hpCurrent:10,hpMax:10,weightKg:320,
    abilities:[
      'no-guard','early-bird','run-away','ripen','heavy-metal',
      'download','costar','frisk','forewarn','snow-warning','multitype',
    ],
    moves:[{id:10,name:'Giudizio',isLearned:true,category:'special',rules:{power:4}}],
  });
  const opts=planAbilityChoices({state,participant:state.participants['p:1'],pokemon});
  for(const k of ['no-guard','early-bird','run-away','ripen','heavy-metal','download','costar','frisk','forewarn','snow-warning','multitype']){
    assert.ok(opts[k],`Missing choice ${k}`);
  }
  assert.equal(opts.multitype.options.dragon,'Drago');
  assert.equal(opts.costar.options['p:2'],'Ally');
  assert.equal(opts.frisk.options['p:3'],'Enemy');
}

// 2. planChooseAbility: early-bird, costar, download, frisk, forewarn, snow-warning, healer (pending_roll -> applied)
{
  const p1={key:'p:1',name:'Meow',team:'blu',active:true,pokemonId:1,trainerId:7};
  const p2={key:'p:2',name:'Ally',team:'blu',active:true,pokemonId:2};
  const p3={key:'p:3',name:'Foe',team:'rossi',active:true,pokemonId:3};
  const state=deepFreeze({
    round:1,turnSequence:0,
    effects:{'managed-weather':{key:'managed-weather',kind:'Meteo',name:'Neve',owner:'p:1',rounds:null,team:'',secret:false}},
    participants:{'p:1':p1,'p:2':p2,'p:3':p3},
    combatEffects:{
      'p:1':{enteredRound:1,healerRound:1,healerOptions:{'p:2|poison':'Ally · Avvelenamento'}},
      'p:2':{abilityStats:{moxie:{str:2}},defiant:true},
    },
    conditions:{'p:1':{sleep:{origin:'ipnosi'}}},
  });
  const c1=deepFreeze({
    dbId:1,hpCurrent:10,hpMax:10,willCurrent:4,weightKg:50,
    abilities:['early-bird','costar','download','frisk','forewarn','snow-warning','healer','heavy-metal'],
  });
  const c2=deepFreeze({
    dbId:2,hpCurrent:6,hpMax:10,statusCondition:'Avvelenamento',abilities:[],
  });
  const c3=deepFreeze({
    dbId:3,hpCurrent:10,hpMax:10,species:'Garchomp',types:'Drago/Terra',heldItemName:'Baccacedro',
    abilities:[],
    moves:[
      {id:1,name:'Terremoto',isLearned:true,category:'physical',rules:{power:4}},
      {id:2,name:'Dragobolide',isLearned:true,category:'special',rules:{power:5}},
      {id:3,name:'Danzaspada',isLearned:true,category:'support',rules:{power:10}},
    ],
  });
  const cards=deepFreeze({'p:1':c1,'p:2':c2,'p:3':c3});

  const eb=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'early-bird',value:'5'});
  assert.equal(eb.status,'applied');
  assert.equal(eb.nextConditions['p:1'].sleep.earlyBirdTurns,3);

  const cs=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'costar',value:'p:2'});
  assert.equal(cs.status,'applied');
  assert.deepEqual(cs.nextCombatEffects['p:1'].abilityStats.costar,{str:4});

  const dl=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'download',value:'spe'});
  assert.equal(dl.status,'applied');
  assert.match(dl.event.label,/Garchomp/);

  const fr=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'frisk',value:'p:3'});
  assert.equal(fr.status,'applied');
  assert.equal(fr.event.label,'Indagine · Baccacedro');

  const fw=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'forewarn',value:'p:3'});
  assert.equal(fw.status,'applied');
  assert.equal(fw.event.label,'Premonizione · Dragobolide');

  const sw=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'snow-warning',value:'hail'});
  assert.equal(sw.status,'applied');
  assert.equal(sw.nextEffects['managed-weather'].name,'Bufera');

  const badWeight=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'heavy-metal',value:'10'});
  assert.equal(badWeight.status,'error');

  const healPending=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'healer',value:'p:2|poison'});
  assert.equal(healPending.status,'pending_roll');
  assert.equal(healPending.pool,3);

  const healOk=planChooseAbility({state,participant:p1,pokemon:c1,cards,ability:'healer',value:'p:2|poison',healerRollFaces:[2,6,1]});
  assert.equal(healOk.status,'applied');
  assert.equal(healOk.externalActions[0].kind,'remove-condition');
  assert.equal(healOk.externalActions[0].condition,'poison');
}

// 3. Auratetra blocks hospitality; hospitality succeeds otherwise
{
  const p1={key:'p:1',name:'Sinistcha',team:'blu',active:true,pokemonId:1};
  const p2={key:'p:2',name:'Ally',team:'blu',active:true,pokemonId:2};
  const p3={key:'p:3',name:'Yveltal',team:'rossi',active:true,pokemonId:3};
  const baseState=deepFreeze({
    round:1,effects:{},
    participants:{'p:1':p1,'p:2':p2,'p:3':p3},
    combatEffects:{'p:1':{enteredRound:1,hospitalityOptions:{'p:2|2':'Ally · +2 PS'}}},
  });
  const c1=deepFreeze({dbId:1,hpCurrent:10,hpMax:10,willCurrent:2,abilities:['hospitality']});
  const c2=deepFreeze({dbId:2,hpCurrent:5,hpMax:10,abilities:[]});
  const blocked=planChooseAbility({
    state:baseState,participant:p1,pokemon:c1,
    cards:deepFreeze({'p:1':c1,'p:2':c2,'p:3':{hpCurrent:10,abilities:['dark-aura']}}),
    ability:'hospitality',value:'p:2|2',
  });
  assert.equal(blocked.status,'error');
  assert.match(blocked.reason,/Auratetra/);

  const ok=planChooseAbility({
    state:baseState,participant:p1,pokemon:c1,
    cards:deepFreeze({'p:1':c1,'p:2':c2,'p:3':{hpCurrent:10,abilities:[]}}),
    ability:'hospitality',value:'p:2|2',
  });
  assert.equal(ok.status,'applied');
  assert.equal(ok.externalActions.length,2);
  assert.equal(ok.externalActions[0].kind,'apply-will');
  assert.equal(ok.externalActions[1].kind,'apply-hp');
}

console.log('battle-ability-choices smoke OK');
