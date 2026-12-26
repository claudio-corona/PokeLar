import assert from 'node:assert/strict';
import {
  activeInheritedAbilities,
  applyInheritedAbility,
  computeFusionOptions,
  fusionFormForSteedDex,
  mergeFusionMoves,
} from './battle-identity-helpers.ts';

// Inherited abilities expiry
const profile={
  battleInheritedActive:'levitate',
  battleInheritedAbilities:{
    levitate:{expiresAt:2000,ability:{slug:'levitate',name:'Levitazione',isActive:true}},
    intimidate:{expiresAt:500,ability:{slug:'intimidate',name:'Prepotenza',isActive:true}},
  },
};
assert.deepEqual(Object.keys(activeInheritedAbilities(profile,1000)),['levitate']);
const applied=applyInheritedAbility({abilities:[{slug:'receiver',isActive:true}],battleProfile:profile},1000);
assert.equal(applied.abilities[0].slug,'levitate');
const expired=applyInheritedAbility({abilities:[{slug:'receiver',isActive:true}],battleProfile:profile},3000);
assert.equal(expired.abilities[0].slug,'receiver');

// Calyrex fusion options
const calyrex={
  dexNumber:'#898',
  abilities:[
    {slug:'as-one',name:'Sintonia Equina',isActive:true},
    {slug:'unnerve',name:'Agitazione',isActive:true},
  ],
  moves:[{id:1,moveId:100,isLearned:true},{id:2,moveId:101,isLearned:false}],
};
const glastrier={
  participant:{key:'p2',name:'Glastrier',team:'A',active:true,pokemonId:20},
  card:{
    dexNumber:896,
    hpCurrent:8,
    abilities:[{slug:'chilling-neigh',name:'Nitrito Bianco',isActive:true}],
    moves:[{id:3,moveId:100,isLearned:true},{id:4,moveId:200,isLearned:true}],
  },
};
const options=computeFusionOptions({key:'p1',name:'Calyrex',team:'A',active:true,pokemonId:10},calyrex,[glastrier]);
assert.equal(options.length,1);
assert.equal(options[0].key,'p2|1|0');
assert.equal(fusionFormForSteedDex(896),'calyrex-ice-rider');
assert.equal(fusionFormForSteedDex('#897'),'calyrex-shadow-rider');
assert.equal(fusionFormForSteedDex(25),null);
assert.equal(mergeFusionMoves(calyrex,glastrier.card).length,2);
