import assert from 'node:assert/strict';
import {
  planEntryIdentityChoices,
  planEscapeAbilities,
  planImposter,
  planInheritance
} from './battle-identity-abilities.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. Entry identity choices: illusion, hospitality, imposter
const choices=planEntryIdentityChoices({
  participant:deepFreeze({key:'p:1',name:'Ditto',team:'blu',active:true,pokemonId:1,trainerId:7}),
  pokemon:deepFreeze({dbId:1,hpCurrent:10,hpMax:10,abilities:['illusion','hospitality','imposter']}),
  participants:deepFreeze({
    'p:1':{key:'p:1',name:'Ditto',team:'blu',active:true,pokemonId:1,trainerId:7},
    'p:2':{key:'p:2',name:'Ally',team:'blu',active:true,pokemonId:2},
    'p:3':{key:'p:3',name:'Foe',team:'rossi',active:true,pokemonId:3}
  }),
  cardsByPokemonId:deepFreeze({
    '2':{hpCurrent:4,hpMax:6},
    '3':{hpCurrent:10,hpMax:10}
  }),
  trainerBenchForIllusion:deepFreeze([{id:99,name:'Gengar'}])
});
assert.equal(choices.illusionOptions['99'].name,'Gengar');
assert.deepEqual(choices.hospitalityOptions,{'p:2|1':'Ally · 1 PS','p:2|2':'Ally · 2 PS'});
assert.deepEqual(choices.imposterOptions,{'p:2':'Ally','p:3':'Foe'});

// 2. Imposter strips heldStatBonuses & preserves own transform
const imp=planImposter({
  participant:deepFreeze({key:'p:1',name:'Ditto',team:'blu',active:true,pokemonId:1}),
  pokemon:deepFreeze({dbId:1,hpCurrent:10,stats:{str:1,dex:2,vit:2,spe:1,ins:1},moves:[{slug:'transform',isLearned:true}]}),
  opponent:deepFreeze({key:'p:3',name:'Garchomp',team:'rossi',active:true,pokemonId:3}),
  opponentCard:deepFreeze({
    dbId:3,species:'Garchomp',types:'Drago/Terra',hpCurrent:10,
    stats:{str:6,dex:4,vit:4,spe:3,ins:3},
    heldStatBonuses:{str:1},
    abilities:[{slug:'rough-skin',isActive:true}],
    moves:[{id:5,slug:'earthquake',isLearned:true},{id:6,slug:'sand',isLearned:false}]
  })
});
assert.equal(imp.status,'applied');
assert.equal(imp.transformation.stats.str,5); // 6 - 1 held bonus
assert.equal(imp.transformation.moves.length,2); // earthquake + transform

// 3. Escape abilities: threshold crossing & auto vs multi-option
const esc=planEscapeAbilities({
  participants:deepFreeze({
    'p:1':{key:'p:1',name:'Golisopod',team:'blu',active:true,pokemonId:10},
    'p:2':{key:'p:2',name:'Sub1',team:'blu',active:false,pokemonId:11},
    'p:3':{key:'p:3',name:'Sub2',team:'blu',active:false,pokemonId:12}
  }),
  previousParticipants:deepFreeze({'p:1':{active:true}}),
  cardsByPokemonId:deepFreeze({
    '10':{hpCurrent:4,hpMax:10,abilities:['emergency-exit']},
    '11':{hpCurrent:8,hpMax:8},
    '12':{hpCurrent:8,hpMax:8}
  }),
  combatEffects:deepFreeze({'p:1':{escapePriorHp:8}})
});
assert.equal(esc.pendingChoices.length,1);
assert.deepEqual(esc.pendingChoices[0].options,{'p:2':'Sub1','p:3':'Sub2'});
assert.equal(esc.events.length,1);

// 4. Inheritance: Receiver takes first copyable ability & skips receiver/power-of-alchemy
const inh=planInheritance({
  participants:deepFreeze({
    'p:1':{key:'p:1',name:'Fainted',team:'blu',active:true,pokemonId:10},
    'p:2':{key:'p:2',name:'Passimian',team:'blu',active:true,pokemonId:20}
  }),
  cardsByPokemonId:deepFreeze({
    '10':{hpCurrent:0,abilities:[{nameEn:'Receiver',isActive:true},{nameEn:'Intimidate',slug:'intimidate',isActive:true}]},
    '20':{dbId:20,hpCurrent:10,abilities:[{slug:'receiver',isActive:true}],battleProfile:{}}
  }),
  nowEpochSec:1000
});
assert.equal(inh.profileUpdates.length,1);
assert.equal(inh.profileUpdates[0].profile.battleInheritedActive,'intimidate');
assert.equal(inh.profileUpdates[0].profile.battleInheritedAbilities.intimidate.expiresAt,87400);
assert.deepEqual(inh.messages,['Passimian · Ricezione']);

console.log('battle-identity-abilities smoke OK');
