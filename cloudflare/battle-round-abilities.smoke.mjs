import assert from 'node:assert/strict';
import {
  checkCannotSwitch,
  isTeamProtectedByAbility,
  planExtremeWeatherDamage,
  planRoundAbilityOrder,
  planRoundStatAbilities,
  planTruantTurn
} from './battle-round-abilities.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'){
    Object.freeze(value);
    for(const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const participants=deepFreeze({
  'p:1':{key:'p:1',name:'Glalie',team:'blu',pokemonId:1,active:true},
  'p:2':{key:'p:2',name:'Yanmega',team:'blu',pokemonId:2,active:true},
  'p:3':{key:'p:3',name:'Slaking',team:'rosso',pokemonId:3,active:true},
  'p:4':{key:'p:4',name:'Dugtrio',team:'rosso',pokemonId:4,active:true}
});

const cards=deepFreeze({
  '1':{dbId:1,hpCurrent:10,types:'Ghiaccio',abilities:['Altalena'],stats:{vit:3,dex:3}},
  '2':{dbId:2,hpCurrent:9,types:'Coleottero/Volante',abilities:['Acceleratore'],stats:{vit:3,dex:4}},
  '3':{dbId:3,hpCurrent:12,types:'Normale',abilities:['Pigrone'],loyalty:3,stats:{vit:5,dex:3}},
  '4':{dbId:4,hpCurrent:8,types:'Terra',abilities:['Trappoarena'],stats:{vit:2,dex:5}}
});

// 1. planRoundStatAbilities
const statsPending=planRoundStatAbilities({
  state:deepFreeze({round:2,participants,combatEffects:{'p:2':{speedBoost:2}}}),
  cardsByPokemonId:cards
});
assert.equal(statsPending.pendingDecisions.length,1);
assert.equal(statsPending.pendingDecisions[0].participantKey,'p:1');
assert.equal(statsPending.speedBoostPatches['p:2'],3);

const statsApplied=planRoundStatAbilities({
  state:deepFreeze({round:3,participants,combatEffects:{'p:2':{speedBoost:3}}}),
  cardsByPokemonId:cards,
  moodyChoices:{'p:1':['spe','dex']}
});
assert.deepEqual(statsApplied.moodyPatches['p:1'],{spe:1,dex:-1});
assert.equal(statsApplied.speedBoostPatches['p:2'],undefined); // capped at +3
assert.deepEqual(statsApplied.messages,['Glalie · Altalena']);

// 2. planRoundAbilityOrder
const orderCards=deepFreeze({
  '1':{dbId:1,hpCurrent:10,abilities:['Rallentatore']},
  '2':{dbId:2,hpCurrent:10,abilities:['Lentoinizio']},
  '3':{dbId:3,hpCurrent:10,abilities:['Colpolesto']}
});
const orderPending=planRoundAbilityOrder({
  state:deepFreeze({
    round:2,
    participants:{'p:1':participants['p:1'],'p:2':participants['p:2'],'p:3':participants['p:3']},
    combatEffects:{'p:2':{enteredRound:1}}
  }),
  cardsByPokemonId:orderCards
});
assert.equal(orderPending.initiatives['p:1'],-1);
assert.equal(orderPending.initiatives['p:2'],-1);
assert.equal(orderPending.pendingDecisions.length,1);

const orderResolved=planRoundAbilityOrder({
  state:deepFreeze({
    round:4,
    participants:{'p:1':participants['p:1'],'p:2':participants['p:2'],'p:3':participants['p:3']},
    combatEffects:{'p:2':{enteredRound:1}}
  }),
  cardsByPokemonId:orderCards,
  quickDrawFacesByKey:{'p:3':[6,2,1]}
});
assert.equal(orderResolved.initiatives['p:2'],1);
assert.equal(orderResolved.initiatives['p:3'],1);

// 3. planTruantTurn
const truantPending=planTruantTurn({
  state:deepFreeze({round:2,turnSequence:1,activeKey:'p:3',participants,combatEffects:{}}),
  cardsByPokemonId:cards
});
assert.equal(truantPending.status,'pending_roll');
assert.equal(truantPending.rollRequest.pool,3);
assert.equal(truantPending.rollRequest.difficulty,2);

const truantFail=planTruantTurn({
  state:deepFreeze({round:2,turnSequence:1,activeKey:'p:3',participants,combatEffects:{}}),
  cardsByPokemonId:cards,
  loyaltyRoll:{successes:1,passed:false}
});
assert.equal(truantFail.status,'applied');
assert.equal(truantFail.truantBlocked,true);
assert.equal(truantFail.message,'Slaking · Pigrone · Lealtà 1/2 · si rifiuta di agire');

// Same turn is deduplicated
assert.equal(planTruantTurn({
  state:deepFreeze({round:2,turnSequence:1,activeKey:'p:3',participants,combatEffects:{'p:3':{truantTurn:'2:1',truantCheck:true}}}),
  cardsByPokemonId:cards
}).status,'noop');

// Alternating next turn skips roll
const truantAlt=planTruantTurn({
  state:deepFreeze({round:3,turnSequence:1,activeKey:'p:3',participants,combatEffects:{'p:3':{truantTurn:'2:1',truantCheck:true}}}),
  cardsByPokemonId:cards
});
assert.equal(truantAlt.status,'applied');
assert.equal(truantAlt.truantCheck,false);
assert.equal(truantAlt.truantBlocked,false);

// 4. checkCannotSwitch
assert.equal(checkCannotSwitch({
  state:deepFreeze({round:2,participants,effects:{}}),
  participant:participants['p:1'],
  cardsByPokemonId:cards
}),'Trappoarena');
// Flying is immune to Arena Trap
assert.equal(checkCannotSwitch({
  state:deepFreeze({round:2,participants,effects:{}}),
  participant:participants['p:2'],
  cardsByPokemonId:cards
}),null);
// Run Away escapes Arena Trap & grapple
assert.equal(checkCannotSwitch({
  state:deepFreeze({
    round:2,participants,
    effects:{g1:{grapple:true,owner:'p:4',protectedKey:'p:1',name:'Avvolgibotta'}}
  }),
  participant:participants['p:1'],
  cardsByPokemonId:deepFreeze({...cards,'1':{...cards['1'],abilities:['Fugafacile']}})
}),null);
// Magnet Pull traps Steel
assert.equal(checkCannotSwitch({
  state:deepFreeze({round:2,participants:{'p:1':participants['p:1'],'p:4':participants['p:4']},effects:{}}),
  participant:participants['p:1'],
  cardsByPokemonId:deepFreeze({
    '1':{dbId:1,hpCurrent:10,types:'Acciaio',abilities:[]},
    '4':{dbId:4,hpCurrent:8,types:'Elettro',abilities:['Magnetismo']}
  })
}),'Magnetismo');
// Shadow Tag traps non-Ghost
assert.equal(checkCannotSwitch({
  state:deepFreeze({round:2,participants:{'p:1':participants['p:1'],'p:4':participants['p:4']},effects:{}}),
  participant:participants['p:1'],
  cardsByPokemonId:deepFreeze({
    '1':{dbId:1,hpCurrent:10,types:'Acqua',abilities:[]},
    '4':{dbId:4,hpCurrent:8,types:'Spettro',abilities:['Pedinombra']}
  })
}),'Pedinombra');

// 5. isTeamProtectedByAbility
assert.equal(isTeamProtectedByAbility({
  state:deepFreeze({participants}),
  recipientTeam:'blu',
  rosterAbilities:{'p:1':['Pastelvelo'],'p:3':['Pigrone']},
  abilities:['pastel-veil','pastelvelo']
}),true);
assert.equal(isTeamProtectedByAbility({
  state:deepFreeze({terrainSuppressed:true,participants}),
  recipientTeam:'blu',
  rosterAbilities:{'p:1':['Pastelvelo']},
  abilities:['pastel-veil','pastelvelo']
}),false);

// 6. planExtremeWeatherDamage
const rainState=deepFreeze({
  round:2,
  participants:{
    ...participants,
    't:1':{key:'t:1',name:'Ash',team:'blu',trainerId:9,pokemonId:null,active:true,inArena:true}
  },
  effects:{w1:{kind:'Meteo',name:'Temporale'}}
});
const ewPending=planExtremeWeatherDamage({
  state:rainState,
  cardsByPokemonId:cards,
  trainersByKey:{'t:1':{hpCurrent:6,attributes:{vit:2}}}
});
assert.equal(ewPending.weather,'temporale');
// p:3 has vit=5 (>4) so auto-passes
assert.equal(ewPending.pendingDecisions.some((d)=>d.participantKey==='p:3'),false);
assert.equal(ewPending.pendingDecisions.length,4);

const ewDone=planExtremeWeatherDamage({
  state:rainState,
  cardsByPokemonId:cards,
  trainersByKey:{'t:1':{hpCurrent:6,attributes:{vit:2}}},
  rollsByKey:{
    'p:1':{passed:false},
    'p:2':{passed:true},
    'p:4':{passed:false}, // Ground weak to Water (+2) -> damage = 2+2 = 4
    't:1':{passed:false}
  }
});
const dugChange=ewDone.hpChanges.find((c)=>c.participantKey==='p:4');
assert.equal(dugChange.damage,3);
assert.equal(dugChange.after,5);
const trainerChange=ewDone.hpChanges.find((c)=>c.participantKey==='t:1');
assert.equal(trainerChange.isTrainer,true);
assert.equal(trainerChange.after,4);

console.log('battle-round-abilities smoke OK');
