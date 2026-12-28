import assert from 'node:assert/strict';
import {
  applyCloseoutCard,
  applyCloseoutStats,
  planCloseoutStatEffect
} from './battle-closeout-stats.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. applyCloseoutCard: grounded overrides airborne, fireWeakness, minimized, halfWeight
{
  const state=deepFreeze({
    round:3,
    closeout:{
      '10':{grounded:true,airborne:true,fireWeakness:true,minimized:true,halfWeight:true},
      '20':{airborneUntil:3},
      '30':{airborneUntil:2}
    }
  });
  const c1=applyCloseoutCard(state,deepFreeze({dbId:10,weightKg:80,heightM:2}));
  assert.equal(c1._battleGroundVulnerable,true);
  assert.equal(c1._battleGrounded,true);
  assert.equal(c1._battleAirborne,undefined);
  assert.equal(c1._battleFireWeakness,true);
  assert.equal(c1._battleMinimized,true);
  assert.equal(c1.weightKg,40);
  assert.equal(c1.heightM,1);

  const c2=applyCloseoutCard(state,deepFreeze({dbId:20}));
  assert.equal(c2._battleAirborne,true);

  const c3=applyCloseoutCard(state,deepFreeze({dbId:30}));
  assert.equal(c3._battleAirborne,undefined);
}

// 2. applyCloseoutStats: clamps to min 1 and propagates exact delta to derived stats
{
  const state=deepFreeze({
    closeout:{
      '10':{statOffsets:{str:2,dex:-10,spe:1,defense:-5}}
    }
  });
  const res=applyCloseoutStats(state,deepFreeze({
    dbId:10,
    stats:{str:3,dex:4,spe:2},
    derived:{physicalClash:5,evasion:6,initiative:4,specialClash:3,defense:3}
  }));
  assert.equal(res.stats.str,5);
  assert.equal(res.derived.physicalClash,7);
  assert.equal(res.stats.dex,1); // clamped at 1 (delta = -3)
  assert.equal(res.derived.evasion,3);
  assert.equal(res.derived.initiative,1);
  assert.equal(res.stats.spe,3);
  assert.equal(res.derived.specialClash,4);
  assert.equal(res.derived.defense,1); // clamped at 1
}

// 3. planCloseoutStatEffect: modifier modes
{
  const state=deepFreeze({
    statEffects:{
      'p:1':{str:{up:{amount:1,source:'A'}}},
      'p:2':{str:{up:{amount:2,source:'B'}},dex:{down:{amount:-1,source:'C'}}}
    },
    closeout:{}
  });
  const source=deepFreeze({key:'p:1',pokemonId:10});
  const target=deepFreeze({key:'p:2',pokemonId:20});

  const swapped=planCloseoutStatEffect({state,source,target,user:{},victim:{},mode:'swapModifiers'});
  assert.equal(swapped.nextStatEffects['p:1'].str.up.amount,2);
  assert.equal(swapped.nextStatEffects['p:2'].str.up.amount,1);

  const copied=planCloseoutStatEffect({state,source,target,user:{},victim:{},mode:'copyModifiers'});
  assert.equal(copied.nextStatEffects['p:1'].dex.down.amount,-1);
  assert.equal(copied.nextStatEffects['p:2'].str.up.amount,2);

  const reversed=planCloseoutStatEffect({state,source,target,user:{},victim:{},mode:'reverseModifiers'});
  assert.equal(reversed.nextStatEffects['p:2'].str.down.amount,-2);
  assert.equal(reversed.nextStatEffects['p:2'].dex.up.amount,1);

  const stolen=planCloseoutStatEffect({state,source,target,user:{},victim:{},mode:'stealIncreases'});
  assert.equal(stolen.nextStatEffects['p:1'].str.up.amount,2); // 2 > 1
  assert.equal(stolen.nextStatEffects['p:2'].str,undefined);
  assert.equal(stolen.nextStatEffects['p:2'].dex.down.amount,-1);
}

// 4. planCloseoutStatEffect: stat offset modes (powerSwap, powerSplit, guardSwap, speedSwap, powerTrick)
{
  const source=deepFreeze({key:'p:1',pokemonId:10});
  const target=deepFreeze({key:'p:2',pokemonId:20});
  const user=deepFreeze({stats:{str:6,dex:2,spe:4},derived:{defense:2,specialDefense:3}});
  const victim=deepFreeze({stats:{str:2,dex:5,spe:7},derived:{defense:4,specialDefense:1}});

  const pSwap=planCloseoutStatEffect({
    state:deepFreeze({closeout:{}}),source,target,user,victim,mode:'powerSwap'
  });
  assert.deepEqual(pSwap.nextCloseout['10'].statOffsets,{str:-4,spe:3});
  assert.deepEqual(pSwap.nextCloseout['20'].statOffsets,{str:4,spe:-3});

  const pSplit=planCloseoutStatEffect({
    state:deepFreeze({closeout:{}}),source,target,user,victim,mode:'powerSplit'
  });
  // str mean = intdiv(6+2,2)=4; spe mean = intdiv(4+7,2)=5
  assert.deepEqual(pSplit.nextCloseout['10'].statOffsets,{str:-2,spe:1});
  assert.deepEqual(pSplit.nextCloseout['20'].statOffsets,{str:2,spe:-2});

  const gSwap=planCloseoutStatEffect({
    state:deepFreeze({closeout:{}}),source,target,user,victim,mode:'guardSwap'
  });
  assert.deepEqual(gSwap.nextCloseout['10'].statOffsets,{defense:2,specialDefense:-2});
  assert.deepEqual(gSwap.nextCloseout['20'].statOffsets,{defense:-2,specialDefense:2});

  const sSwap=planCloseoutStatEffect({
    state:deepFreeze({closeout:{}}),source,target,user,victim,mode:'speedSwap'
  });
  assert.deepEqual(sSwap.nextCloseout['10'].statOffsets,{dex:3});
  assert.deepEqual(sSwap.nextCloseout['20'].statOffsets,{dex:-3});

  const pTrick=planCloseoutStatEffect({
    state:deepFreeze({closeout:{}}),source,target,user,victim,mode:'powerTrick'
  });
  assert.deepEqual(pTrick.nextCloseout['10'].statOffsets,{
    str:-4,spe:-1,defense:4,specialDefense:1
  });
  assert.equal(pTrick.nextCloseout['20'],undefined);
}

console.log('battle-closeout-stats smoke OK');
