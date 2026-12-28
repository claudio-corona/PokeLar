import assert from 'node:assert/strict';
import {
  planApplyDance,
  planLiquidOoze,
  planLiquidOozeRound,
  planLiquidOozeSeed,
  planLiquidOozeStrengthSap,
  planOfferDance
} from './battle-followup-abilities.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'){
    Object.freeze(value);
    for(const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const baseRoll=deepFreeze({
  mode:'digital',
  pool:4,
  difficulty:1,
  automatic:1,
  faces:[6,5,2,1],
  successes:2,
  passed:true,
  formula:'Test',
  painPenalty:1
});

// 1. planOfferDance
const participants=deepFreeze({
  'p:1':{key:'p:1',name:'Oricorio',team:'blu',trainerId:1,pokemonId:1,active:true,isPokemon:true},
  'p:2':{key:'p:2',name:'Kirlia',team:'blu',trainerId:1,pokemonId:2,active:true,isPokemon:true},
  'p:3':{key:'p:3',name:'Volcarona',team:'rosso',trainerId:2,pokemonId:3,active:true,isPokemon:true},
  'p:4':{key:'p:4',name:'Roselia',team:'rosso',trainerId:2,pokemonId:4,active:true,isPokemon:true},
  'p:5':{key:'p:5',name:'Swalot',team:'rosso',trainerId:2,pokemonId:5,active:true,isPokemon:true}
});

const cards=deepFreeze({
  '1':{dbId:1,hpCurrent:10,hpMax:12,types:'Fuoco/Volante',abilities:['Sincrodanza'],derived:{targetLimit:2}},
  '2':{dbId:2,hpCurrent:8,hpMax:10,types:'Psico/Folletto',abilities:['Sincronismo'],derived:{targetLimit:2}},
  '3':{dbId:3,hpCurrent:12,hpMax:12,types:'Coleottero/Fuoco',abilities:['Corpodifuoco'],derived:{targetLimit:2}},
  '4':{dbId:4,hpCurrent:0,hpMax:10,types:'Erba/Veleno',abilities:['Dancer'],derived:{targetLimit:2}},
  '5':{dbId:5,hpCurrent:9,hpMax:12,types:'Veleno',abilities:['Melma'],derived:{targetLimit:2}}
});

const state=deepFreeze({
  round:2,
  official:true,
  participants,
  combatEffects:{
    'p:1':{danceRound:1}
  }
});

// Non-dance move ignored
assert.equal(planOfferDance({
  state,
  pending:{key:'p:3',move:{type:'Fuoco',category:'Speciale'},roll:baseRoll},
  rules:{name_en:'Flamethrower',name_it:'Lanciafiamme',target:'Un nemico'},
  rosterAbilities:{'p:1':['Sincrodanza']},
  cardsByPokemonId:cards
}).triggered,false);

// Dance move: skips same actor, non-dancer, dead/no-live; offers to p:1
const danceOffer=planOfferDance({
  state,
  pending:{
    key:'p:3',
    move:{
      type:'Coleottero',
      category:'Supporto',
      sheerForce:true,
      defeatist:true,
      abilityCannotEvade:true,
      abilityCannotEvadeTargets:['p:1'],
      targetAccuracyPenalties:{'p:1':1},
      chargedAbility:true
    },
    roll:baseRoll
  },
  rules:{slug:'fiery-dance',name_en:'Fiery Dance',name_it:'Voldifuoco',target:'Un nemico'},
  rosterAbilities:deepFreeze({
    'p:3':['Dancer'],
    'p:2':['Sincronismo'],
    'p:1':['Sincrodanza']
  }),
  cardsByPokemonId:cards
});
assert.equal(danceOffer.triggered,true);
assert.deepEqual(Object.keys(danceOffer.offers),['p:1']);
assert.equal(danceOffer.combatEffectPatches['p:1'].danceRound,2);
assert.deepEqual(danceOffer.offers['p:1'].targets,['p:3','p:5']);
assert.deepEqual(danceOffer.offers['p:1'].options,{
  skip:'Rinuncia',
  'p:3':'Volcarona',
  'p:5':'Swalot'
});
assert.deepEqual(danceOffer.skipped,[
  {key:'p:3',reason:'same_actor'},
  {key:'p:2',reason:'no_dancer'}
]);

// Already danced same round -> skipped
const alreadyDanced=planOfferDance({
  state:deepFreeze({...state,combatEffects:{'p:1':{danceRound:2}}}),
  pending:{key:'p:3',move:{type:'Fuoco'},roll:baseRoll},
  rules:{name_en:'Fiery Dance',name_it:'Voldifuoco',target:'Un nemico'},
  rosterAbilities:{'p:1':['Sincrodanza']},
  cardsByPokemonId:cards
});
assert.equal(alreadyDanced.triggered,false);
assert.deepEqual(alreadyDanced.skipped,[{key:'p:1',reason:'already_danced_round'}]);

// Area dance prioritizes enemies and respects targetLimit
const areaOffer=planOfferDance({
  state,
  pending:{key:'p:3',move:{type:'Erba'},roll:baseRoll},
  rules:{slug:'petal-blizzard-dance',name_en:'Petal Dance Area',name_it:'Danza Area',target:'Area'},
  rosterAbilities:{'p:1':['Dancer']},
  cardsByPokemonId:deepFreeze({...cards,'1':{...cards['1'],derived:{targetLimit:2}}})
});
assert.deepEqual(areaOffer.offers['p:1'].targets,['p:3','p:5']);
assert.deepEqual(areaOffer.offers['p:1'].options,{skip:'Rinuncia',all:'Bersagli a portata'});

// Random enemy dance options
const randomOffer=planOfferDance({
  state,
  pending:{key:'p:3',move:{type:'Erba'},roll:baseRoll},
  rules:{slug:'petal-dance',name_en:'Petal Dance',name_it:'Petalodanza',target:'Un nemico casuale'},
  rosterAbilities:{'p:1':['Dancer']},
  cardsByPokemonId:cards
});
assert.deepEqual(randomOffer.offers['p:1'].options,{skip:'Rinuncia',random:'Sorteggia un nemico'});

// 2. planApplyDance
const stateWithDance=deepFreeze({
  ...state,
  combatEffects:{'p:1':danceOffer.combatEffectPatches['p:1']}
});

// Missing dance -> error
assert.equal(planApplyDance({
  state,participant:participants['p:1'],pokemon:cards['1'],
  rules:{name_en:'Fiery Dance',target:'Un nemico'},choice:'p:3',cardsByPokemonId:cards
}).status,'error');

// Skip
assert.deepEqual(planApplyDance({
  state:stateWithDance,participant:participants['p:1'],pokemon:cards['1'],
  rules:{name_en:'Fiery Dance',target:'Un nemico'},choice:'skip',cardsByPokemonId:cards
}),{status:'skipped',clearDanceKey:'p:1'});

// Random without target -> pending_decision
const randomState=deepFreeze({
  ...state,
  combatEffects:{'p:1':randomOffer.combatEffectPatches['p:1']}
});
const randomPending=planApplyDance({
  state:randomState,participant:participants['p:1'],pokemon:cards['1'],
  rules:{slug:'petal-dance',name_en:'Petal Dance',target:'Un nemico casuale'},choice:'random',cardsByPokemonId:cards
});
assert.equal(randomPending.status,'pending_decision');
assert.equal(randomPending.pendingDecisions[0].kind,'randomTarget');
assert.deepEqual(randomPending.pendingDecisions[0].candidates,['p:3','p:5']);

// Random with deterministic randomIndex + pendingId
const randomQueued=planApplyDance({
  state:randomState,participant:participants['p:1'],pokemon:cards['1'],
  rules:{slug:'petal-dance',name_en:'Petal Dance',target:'Un nemico casuale'},
  choice:'random',randomIndex:1,pendingId:'dance-1',cardsByPokemonId:cards
});
assert.equal(randomQueued.status,'queued');
assert.deepEqual(randomQueued.pendingAction.targets,['p:5']);
assert.equal(randomQueued.pendingAction.id,'dance-1');
assert.equal(randomQueued.pendingAction.freeDance,true);
assert.equal(randomQueued.pendingAction.roll.successes,2); // 2 + 1 auto - 1 painPenalty
assert.equal(randomQueued.pendingAction.roll.passed,true);
assert.equal(randomQueued.pendingAction.roll.formula,'Sincrodanza · precisione copiata');
// Stripped 6 fields
for(const field of ['sheerForce','defeatist','abilityCannotEvade','abilityCannotEvadeTargets','targetAccuracyPenalties','chargedAbility']){
  assert.equal(Object.hasOwn(randomQueued.pendingAction.move,field),false,`${field} must be stripped`);
}

// Enemies mode slices to targetLimit
const enemiesOffer=planOfferDance({
  state,
  pending:{key:'p:3',move:{type:'Elettro',category:'Speciale'},roll:baseRoll},
  rules:{name_en:'Thunder Dance',name_it:'Danzatuono',target:'Tutti i nemici'},
  rosterAbilities:{'p:1':['Dancer']},
  cardsByPokemonId:cards
});
const enemiesQueued=planApplyDance({
  state:deepFreeze({...state,combatEffects:{'p:1':enemiesOffer.combatEffectPatches['p:1']}}),
  participant:participants['p:1'],
  pokemon:deepFreeze({...cards['1'],derived:{targetLimit:1}}),
  rules:{name_en:'Thunder Dance',target:'Tutti i nemici'},
  choice:'all',
  pendingId:'dance-2',
  cardsByPokemonId:cards
});
assert.equal(enemiesQueued.status,'queued');
assert.deepEqual(enemiesQueued.pendingAction.targets,['p:3']);

// Dead target -> error
assert.equal(planApplyDance({
  state:stateWithDance,participant:participants['p:1'],pokemon:cards['1'],
  rules:{name_en:'Fiery Dance',target:'Un nemico'},choice:'p:4',cardsByPokemonId:cards
}).status,'error');

// Redirect (Lightning Rod) applied during dance
const redirectCards=deepFreeze({
  ...cards,
  '5':{...cards['5'],abilities:['Parafulmine']}
});
const redirectedDance=planApplyDance({
  state:deepFreeze({...state,combatEffects:{'p:1':enemiesOffer.combatEffectPatches['p:1']}}),
  participant:participants['p:1'],
  pokemon:cards['1'],
  rules:{name_en:'Thunder Dance',target:'Un bersaglio'},
  choice:'p:3',
  pendingId:'dance-redir',
  cardsByPokemonId:redirectCards
});
assert.equal(redirectedDance.status,'queued');
assert.equal(redirectedDance.redirected,true);
assert.deepEqual(redirectedDance.pendingAction.targets,['p:5']);

// Multiple redirectors emit pending_decision (redirectChoice)
const multiRedirectCards=deepFreeze({
  ...cards,
  '2':{...cards['2'],abilities:['Parafulmine']},
  '5':{...cards['5'],abilities:['Parafulmine']}
});
const multiRedirect=planApplyDance({
  state:deepFreeze({...state,combatEffects:{'p:1':enemiesOffer.combatEffectPatches['p:1']}}),
  participant:participants['p:1'],
  pokemon:cards['1'],
  rules:{name_en:'Thunder Dance',target:'Un bersaglio'},
  choice:'p:3',
  pendingId:'dance-redir-multi',
  cardsByPokemonId:multiRedirectCards
});
assert.equal(multiRedirect.status,'pending_decision');
assert.equal(multiRedirect.pendingDecisions[0].kind,'redirectChoice');
assert.deepEqual(multiRedirect.pendingDecisions[0].candidates,['p:2','p:5']);

// 3. planLiquidOoze
assert.equal(planLiquidOoze({
  source:participants['p:1'],target:cards['3'],attacker:cards['1'],
  rules:{mechanicsProfile:{mechanics:[{kind:'drain'}]}},lost:4
}),null);
assert.equal(planLiquidOoze({
  source:participants['p:1'],target:cards['5'],attacker:cards['1'],
  rules:{mechanicsProfile:{mechanics:[{kind:'drain'}]}},lost:1
}),null);
assert.deepEqual(planLiquidOoze({
  source:participants['p:1'],target:cards['5'],attacker:cards['1'],
  rules:{mechanicsProfile:{mechanics:[{kind:'leechSeed'}]}},lost:1
}),{kind:'damage',sourceKey:'p:1',pokemonId:1,delta:-1,ignoreProtection:true,seed:true});
assert.deepEqual(planLiquidOoze({
  source:participants['p:1'],target:cards['5'],attacker:cards['1'],
  rules:{effect_description:'Chi usa recupera metà del danno inflitto.'},lost:5
}),{kind:'damage',sourceKey:'p:1',pokemonId:1,delta:-2,ignoreProtection:true,seed:false});
// Teravolt breaks Liquid Ooze
assert.equal(planLiquidOoze({
  source:participants['p:1'],target:cards['5'],attacker:{abilities:['Teravolt'],hpCurrent:10},
  rules:{mechanicsProfile:{mechanics:[{kind:'drain'}]}},lost:4
}),null);
// Magic Guard blocks damage (returns non-null delta:0 so caller doesn't heal!)
assert.deepEqual(planLiquidOoze({
  source:participants['p:1'],target:cards['5'],attacker:{abilities:['Magicscudo'],hpCurrent:7},
  rules:{mechanicsProfile:{mechanics:[{kind:'drain'}]}},lost:4
}),{
  kind:'blocked',sourceKey:'p:1',pokemonId:1,delta:0,before:7,after:7,
  ignoreProtection:true,seed:false,reason:'magic_or_wonder_guard'
});

// 4. planLiquidOozeStrengthSap
assert.deepEqual(planLiquidOozeStrengthSap({
  source:participants['p:1'],sourceWillCurrent:2,attacker:cards['1'],target:cards['3']
}),{status:'none'});
assert.deepEqual(planLiquidOozeStrengthSap({
  source:participants['p:1'],sourceWillCurrent:2,attacker:{abilities:['Turboblaze']},target:cards['5']
}),{status:'none'});
assert.equal(planLiquidOozeStrengthSap({
  source:participants['p:1'],sourceWillCurrent:0,attacker:cards['1'],target:cards['5']
}).status,'error');
assert.deepEqual(planLiquidOozeStrengthSap({
  source:participants['p:1'],sourceWillCurrent:1,attacker:cards['1'],target:cards['5']
}),{
  status:'applied',
  willChange:{key:'p:1',pokemonId:1,before:1,after:0,spentLast:true},
  amount:1,
  hpChange:{sourceKey:'p:1',pokemonId:1,delta:-1,ignoreProtection:false},
  skipFieldSpend:true,
  message:'Melma · la cura diventa danno'
});
// Magic Guard blocks HP loss but still spends Will
assert.deepEqual(planLiquidOozeStrengthSap({
  source:participants['p:1'],sourceWillCurrent:3,attacker:{abilities:['Wonder Guard']},target:cards['5']
}),{
  status:'applied',
  willChange:{key:'p:1',pokemonId:1,before:3,after:2,spentLast:false},
  amount:0,
  hpChange:null,
  skipFieldSpend:true,
  message:'Melma · la cura diventa danno'
});

// 5. planLiquidOozeSeed
assert.deepEqual(planLiquidOozeSeed({
  state,source:participants['p:1'],sourceWillCurrent:2,victim:participants['p:4'],victimCard:cards['4']
}),{status:'none',reason:'dead_target'});
assert.deepEqual(planLiquidOozeSeed({
  state,source:participants['p:1'],sourceWillCurrent:2,victim:participants['p:3'],victimCard:cards['3']
}),{status:'none',reason:'no_liquid_ooze'});
assert.deepEqual(planLiquidOozeSeed({
  state,source:participants['p:1'],sourceWillCurrent:2,victim:participants['p:5'],
  victimCard:{hpCurrent:9,abilities:['Melma'],types:'Erba/Veleno'}
}),{status:'none',reason:'grass_immune'});
// Already seeded prevents double activation and double Will spend
assert.deepEqual(planLiquidOozeSeed({
  state:deepFreeze({...state,combatEffects:{'p:5':{oozeSeed:{'p:1':true}}}}),
  source:participants['p:1'],sourceWillCurrent:2,victim:participants['p:5'],victimCard:cards['5']
}),{status:'already_seeded'});
assert.equal(planLiquidOozeSeed({
  state,source:participants['p:1'],sourceWillCurrent:0,victim:participants['p:5'],victimCard:cards['5']
}).status,'error');
assert.deepEqual(planLiquidOozeSeed({
  state,source:participants['p:1'],sourceWillCurrent:1,victim:participants['p:5'],victimCard:cards['5']
}),{
  status:'seeded',
  willChange:{key:'p:1',pokemonId:1,before:1,after:0,spentLast:true},
  oozeSeedPatch:{victimKey:'p:5',sourceKey:'p:1',value:true}
});

// 6. planLiquidOozeRound
const roundState=deepFreeze({
  round:2,
  participants:{
    'p:5':participants['p:5'], // Swalot (Melma, 9 HP)
    'p:3':participants['p:3'], // Volcarona (no Melma, 12 HP)
    'p:1':participants['p:1'], // Oricorio (10/12 HP)
    'p:2':participants['p:2']  // Kirlia (8/10 HP)
  },
  combatEffects:{
    'p:5':{oozeSeed:{'p:1':true,'p:2':true}},
    'p:3':{oozeSeed:{'p:1':true}}
  }
});

// Missing roll emits pendingDecisions
const pendingRound=planLiquidOozeRound({
  state:roundState,
  cardsByPokemonId:cards,
  rolls:{'p:5=>p:1':{successes:2}}
});
assert.equal(pendingRound.pendingDecisions.length,2);
assert.equal(pendingRound.pendingDecisions[0].pairKey,'p:5=>p:2');
assert.equal(pendingRound.pendingDecisions[1].pairKey,'p:3=>p:1');

// Full round: Melma backlash on p:1, Magic Guard blocks backlash on p:2, normal heal on p:1 from p:3 clamped to hpMax
const roundCards=deepFreeze({
  ...cards,
  '2':{...cards['2'],abilities:['Magicscudo']}
});
const fullRound=planLiquidOozeRound({
  state:roundState,
  cardsByPokemonId:roundCards,
  rolls:{
    'p:5=>p:1':{successes:2},
    'p:5=>p:2':{successes:2},
    'p:3=>p:1':{successes:5}
  },
  actualLosses:{
    'p:3=>p:1':5
  }
});
assert.equal(fullRound.pendingDecisions.length,0);
assert.deepEqual(fullRound.events,[
  'Oricorio · Melma · -2 PS',
  'Oricorio · Parassiseme · +4 PS'
]);
assert.equal(fullRound.nextHpByPokemonId['5'],5); // 9 - 2 - 2
assert.equal(fullRound.nextHpByPokemonId['3'],7); // 12 - 5
assert.equal(fullRound.nextHpByPokemonId['1'],12); // 10 - 2 + 4 (clamped to hpMax 12)
assert.equal(fullRound.nextHpByPokemonId['2'],8); // untouched by Magic Guard
assert.equal(fullRound.skipped.some((s)=>s.sourceKey==='p:2'&&s.reason==='magic_or_wonder_guard'),true);

// actualLosses=0 skips transfer & event
const shieldedRound=planLiquidOozeRound({
  state:roundState,
  cardsByPokemonId:roundCards,
  rolls:{'p:5=>p:1':{successes:2},'p:5=>p:2':{successes:0},'p:3=>p:1':{successes:0}},
  actualLosses:{'p:5=>p:1':0}
});
assert.deepEqual(shieldedRound.events,[]);
assert.equal(shieldedRound.skipped.some((s)=>s.pairKey===undefined&&s.reason==='zero_actual_loss'),true);

console.log('battle-followup-abilities smoke OK');
