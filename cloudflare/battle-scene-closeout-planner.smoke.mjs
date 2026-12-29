import assert from 'node:assert/strict';
import {
  battleDexIdentity,
  isBattleDexGranted,
  planEndSceneWill,
  planGrantDex,
  planSnapshotFinal,
} from './battle-scene-closeout-planner.ts';

// 1. planSnapshotFinal clears modifiers and keeps only whitelisted fields.
const snapped=planSnapshotFinal({
  participants:{
    p1:{key:'p1',pokemonId:10,modifiers:['+1 Forza'],active:true},
    t1:{key:'t1',pokemonId:null,modifiers:['Copertura'],active:true},
  },
  cardsByPokemonId:{
    '10':{
      name:'Pikachu',
      species:'Pikachu',
      hpCurrent:6,
      hpMax:10,
      secretInternal:'drop-me',
      moves:[{id:'m1'}],
    },
  },
});
assert.deepEqual(snapped.p1.modifiers,[]);
assert.deepEqual(snapped.p1.pokemon,{
  name:'Pikachu',
  species:'Pikachu',
  hpCurrent:6,
  hpMax:10,
  moves:[{id:'m1'}],
});
assert.equal('secretInternal' in snapped.p1.pokemon,false);
assert.deepEqual(snapped.t1.modifiers,[]);
assert.equal(snapped.t1.pokemon,undefined);

// 2. planEndSceneWill knocks out only spentLast participants with HP>0 and Will<=0.
const willRes=planEndSceneWill({
  state:{
    participants:{
      a:{key:'a',name:'Eevee',pokemonId:1,sourceId:11},
      b:{key:'b',name:'Rossi',pokemonId:null,sourceId:22},
      c:{key:'c',name:'Bulbasaur',pokemonId:3,sourceId:33},
      d:{key:'d',name:'Charmander',pokemonId:4,sourceId:44},
    },
    will:{
      a:{spentLast:true},
      b:{spentLast:true},
      c:{spentLast:true},
      d:{spentLast:false},
    },
  },
  vitalsByKey:{
    a:{hpCurrent:4,willCurrent:0},
    b:{hpCurrent:2,willCurrent:0},
    c:{hpCurrent:5,willCurrent:1},
    d:{hpCurrent:4,willCurrent:0},
  },
});
assert.deepEqual(willRes.knockedOutNames,['Eevee','Rossi']);
assert.deepEqual(willRes.knockouts,[
  {key:'a',name:'Eevee',targetTable:'trainer_pokemon',sourceId:11},
  {key:'b',name:'Rossi',targetTable:'trainers',sourceId:22},
]);

// 3. DEX identity, granted, and grant checks.
const dexState={
  participants:{
    wild:{key:'wild',pokemonId:150,active:true},
    off:{key:'off',pokemonId:151,active:false},
  },
  moduleRules:{DEX:'approval'},
  dexGrants:{},
};
assert.equal(battleDexIdentity(dexState,'wild'),150);
assert.equal(battleDexIdentity(dexState,'off'),null);
assert.equal(isBattleDexGranted(dexState,7,'wild'),false);

const granted=planGrantDex({state:dexState,trainer:7,key:'wild',identity:150});
assert.equal(granted.ok,true);
assert.equal(isBattleDexGranted({...dexState,dexGrants:granted.dexGrants},7,'wild'),true);

assert.deepEqual(
  planGrantDex({state:{...dexState,moduleRules:{DEX:'blocked'}},trainer:7,key:'wild',identity:150}),
  {ok:false,status:403,reason:'Bersaglio DEX non disponibile.'},
);
assert.deepEqual(
  planGrantDex({state:dexState,trainer:7,key:'wild',identity:999}),
  {ok:false,status:403,reason:'Bersaglio DEX non disponibile.'},
);

console.log('battle-scene-closeout-planner.smoke: OK');
