import assert from 'node:assert/strict';
import {
  V6_EVOLUTION_MOVES,
  v6NaturalIds,
  v6EnvironmentView,
  v6MoveSlug,
  v6ChoiceTarget,
  v6MarkAction,
  v6BlockEffect,
  v6InheritWish,
} from './battle-v6-helpers.ts';

assert.equal(V6_EVOLUTION_MOVES.includes('bouncy-bubble'),true);
assert.deepEqual(v6NaturalIds(['forest','electric','unknown']),['forest']);

const publicView=v6EnvironmentView(
  {environment:{v6:['forest','electric']},effects:{t1:{kind:'Terreno',secret:true}}},
  'electric',
  false
);
assert.equal(publicView.activeTerrainV6,null);
assert.deepEqual(publicView.allowedV6,['forest']);

const masterView=v6EnvironmentView(
  {environment:{v6:['forest','electric']},effects:{t1:{kind:'Terreno',secret:true}}},
  'electric',
  true
);
assert.equal(masterView.activeTerrainV6,'electric');
assert.deepEqual(masterView.legacyTerrainV6,['electric']);

assert.equal(
  v6MoveSlug({slug:'wish',mechanicsProfile:{mechanics:[{kind:'phaseSix',move:'wish'}]}}),
  'wish'
);
assert.equal(
  v6MoveSlug({slug:'other',mechanicsProfile:{mechanics:[{kind:'phaseSix',move:'wish'}]}}),
  ''
);

const participants={
  p1:{key:'p1',team:'A',pokemonId:1,active:true},
  p2:{key:'p2',team:'B',pokemonId:2,active:true},
};
assert.equal(v6ChoiceTarget(participants,{team:'A'},'p2',false).ok,true);
assert.equal(v6ChoiceTarget(participants,{team:'A'},'p2',true).ok,false);

const m1=v6MarkAction({},'a1');
assert.equal(m1.alreadyMarked,false);
assert.equal(v6MarkAction(m1.next,'a1').alreadyMarked,true);

assert.equal(v6BlockEffect('b1',{key:'p1',team:'A'},'Blocco',2).v6Temporary,true);
assert.deepEqual(v6InheritWish({w1:{slot:true,target:'p1'},w2:{slot:false,target:'p1'}},'p1','p3'),{
  w1:{slot:true,target:'p3'},
  w2:{slot:false,target:'p1'},
});
