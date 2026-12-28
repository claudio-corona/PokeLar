import assert from 'node:assert/strict';
import {
  planV6Cleanup,
  planV6InheritWish,
  planV6Sacrifice,
  planV6Snatch,
  planV6Wishes
} from './battle-v6-lifecycle.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. Wishes + inheritance
const wishes=deepFreeze({
  w1:{round:2,target:'p:1',slot:true},
  w2:{round:4,target:'p:2',slot:false}
});
const inherited=planV6InheritWish(wishes,'p:1','p:3');
assert.equal(inherited.w1.target,'p:3');
assert.equal(inherited.w2.target,'p:2');

const fired=planV6Wishes(deepFreeze({
  round:2,
  v6Wishes:inherited,
  participants:{
    'p:2':{key:'p:2',team:'blu',active:true,pokemonId:20},
    'p:3':{key:'p:3',team:'blu',active:true,pokemonId:30}
  }
}));
assert.equal(fired.journal.length,1);
assert.equal(fired.journal[0].key,'p:3');
assert.equal(fired.nextWishes.w2.round,4);

// 2. Cleanup on KO / sceneEnded / sky-drop
const cleaned=planV6Cleanup({
  state:deepFreeze({
    round:3,sceneEnded:true,
    participants:{'p:1':{key:'p:1',team:'blu',active:true,pokemonId:10}},
    v6Wishes:wishes,
    v6Actions:{a:1},
    combatEffects:{'p:1':{v6LunarPenalty:true,v6Regeneration:true,charge:{slug:'sky-drop',targets:['p:9']}}},
    effects:{'ingrain:p:1':{kind:'Altro'},tmp:{v6Temporary:true},keep:{kind:'Meteo'}}
  }),
  cardsByPokemonId:deepFreeze({'10':{hpCurrent:0}})
});
assert.equal(cleaned.nextWishes,undefined);
assert.equal(cleaned.nextEffects.tmp,undefined);
assert.equal(cleaned.nextEffects['ingrain:p:1'],undefined);
assert.ok(cleaned.nextEffects.keep);
assert.equal(cleaned.nextCombatEffects['p:1'].charge,undefined);

// 3. Snatch transfers stats, shield, substitute, side effects, stealable heal pending
const snatched=planV6Snatch({
  state:deepFreeze({
    round:2,
    participants:{
      'p:1':{key:'p:1',team:'blu',active:true,pokemonId:10},
      'p:2':{key:'p:2',team:'rossi',active:true,pokemonId:20}
    },
    statEffects:{'p:2':{str:{up:{amount:2}}}},
    combatEffects:{'p:2':{speedBoost:2,shield:'Prot'}},
    effects:{
      'tailwind:rossi':{key:'tailwind:rossi',team:'rossi',kind:'Campo'},
      'substitute:p:2':{key:'substitute:p:2',protectedKey:'p:2',team:'rossi',kind:'Sostituto',hp:3}
    },
    pending:{
      h1:{id:'h1',key:'p:2',targets:['p:2'],roll:{passed:true},isStealableHeal:true,damageByTarget:{}}
    }
  }),
  source:deepFreeze({key:'p:1',team:'blu',active:true,pokemonId:10}),
  target:deepFreeze({key:'p:2',team:'rossi',active:true,pokemonId:20}),
  pendingId:'snatch-1'
});
assert.equal(snatched.status,'applied');
assert.equal(snatched.transferredSubstitute,true);
assert.equal(snatched.nextStatEffects['p:1'].str.up.amount,2);
assert.equal(snatched.nextStatEffects['p:2'],undefined);
assert.equal(snatched.nextCombatEffects['p:1'].speedBoost,2);
assert.ok(snatched.nextEffects['tailwind:blu']);
assert.equal(snatched.nextEffects['tailwind:rossi'],undefined);
assert.deepEqual(snatched.stolenPendingIds,['h1']);
assert.equal(snatched.nextPending.h1.v6StolenHeal,'p:1');

// 4. Sacrifice: healing-wish rejects fainted ally; lunar-dance asks roll then applies
const hwErr=planV6Sacrifice({
  source:deepFreeze({key:'p:1',team:'blu',active:true,pokemonId:10,trainerId:1}),
  ally:deepFreeze({key:'p:2',team:'blu',active:false,pokemonId:20,trainerId:1}),
  sourceHpCurrent:6,
  allyCard:deepFreeze({hpCurrent:0,isReserve:false}),
  allyHpRoom:5,
  slug:'healing-wish'
});
assert.equal(hwErr.status,'error');

const ldPending=planV6Sacrifice({
  source:deepFreeze({key:'p:1',team:'blu',active:true,pokemonId:10,trainerId:1}),
  ally:deepFreeze({key:'p:2',team:'blu',active:false,pokemonId:20,trainerId:1}),
  sourceHpCurrent:6,
  allyCard:deepFreeze({hpCurrent:0,isReserve:false}),
  allyHpRoom:5,
  slug:'lunar-dance'
});
assert.equal(ldPending.status,'pending_roll');
assert.equal(ldPending.pool,6);

const ldOk=planV6Sacrifice({
  source:deepFreeze({key:'p:1',team:'blu',active:true,pokemonId:10,trainerId:1}),
  ally:deepFreeze({key:'p:2',team:'blu',active:false,pokemonId:20,trainerId:1}),
  sourceHpCurrent:6,
  allyCard:deepFreeze({hpCurrent:0,isReserve:false}),
  allyHpRoom:5,
  slug:'lunar-dance',
  sacrificeRollSuccesses:4
});
assert.equal(ldOk.status,'applied');
assert.equal(ldOk.sacrificeLoss,4);
assert.equal(ldOk.revive,true);
assert.equal(ldOk.needsSwitchIn,true);
assert.equal(ldOk.switchChoice,'20');

console.log('battle-v6-lifecycle smoke OK');
