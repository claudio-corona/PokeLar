import assert from 'node:assert/strict';
import {
  planEndFury,
  planFuryUse,
  planGrudgeRound
} from './battle-closeout-fury.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

const member=deepFreeze({key:'p:1',name:'Dragonite',team:'blu',active:true,pokemonId:10});
const card=deepFreeze({hpCurrent:10,loyalty:4,types:'Drago/Volante',abilities:[]});
const ownTempoCard=deepFreeze({hpCurrent:10,loyalty:4,types:'Normale',abilities:['own-tempo']});

// 1. Clash without active fury is ignored
{
  const state=deepFreeze({round:2,effects:{},closeout:{}});
  const res=planFuryUse({
    state,member,card,rules:{slug:'outrage'},clash:true,accuracyPassed:false
  });
  assert.equal(res.ignored,true);
  assert.equal(res.ignoredReason,'clash_without_active_fury');
  assert.equal(res.furyAttempts,0);
  assert.equal(res.furyActive,null);
}

// 2. Three consecutive attempts activate, persist on clash, then end with Confusion
{
  const s1=planFuryUse({
    state:deepFreeze({round:1,effects:{},closeout:{}}),
    member,card,rules:{slug:'outrage'},clash:false,accuracyPassed:true
  });
  assert.equal(s1.ignored,false);
  assert.equal(s1.furyActive,'outrage');
  assert.equal(s1.furyAttempts,1);
  assert.equal(s1.endedResult,null);

  // Clash on turn 2 DOES count while outrage is active
  const s2=planFuryUse({
    state:deepFreeze({round:2,effects:{},closeout:s1.nextCloseout}),
    member,card,rules:{slug:'outrage'},clash:true,accuracyPassed:false
  });
  assert.equal(s2.ignored,false);
  assert.equal(s2.furyActive,'outrage');
  assert.equal(s2.furyAttempts,2);
  assert.equal(s2.endedResult,null);

  // Third attempt ends fury and inflicts Confusion
  const s3=planFuryUse({
    state:deepFreeze({round:3,effects:{},closeout:s2.nextCloseout}),
    member,card,rules:{slug:'outrage'},clash:false,accuracyPassed:true
  });
  assert.equal(s3.ignored,false);
  assert.equal(s3.furyActive,null);
  assert.equal(s3.furyAttempts,0);
  assert.equal(s3.endedResult?.ended,true);
  assert.equal(s3.endedResult?.fury,'outrage');
  assert.equal(s3.endedResult?.confusionEdit?.payload.condition,'confusion');
  assert.equal(s3.endedResult?.confusionEdit?.label,'Furia');
  assert.equal(s3.nextCloseout['10']?.furyEnded?.outrage,3);
  assert.equal(s3.nextCloseout['10']?.fury,undefined);
  assert.equal(s3.nextCloseout['10']?.furyAttempts,undefined);
  assert.equal(s3.nextCloseout['10']?.furyAttemptMove,undefined);
}

// 3. Switching fury move resets attempt counter; failed accuracy does not set fury
{
  const miss1=planFuryUse({
    state:deepFreeze({round:1,effects:{},closeout:{}}),
    member,card,rules:{slug:'thrash'},clash:false,accuracyPassed:false
  });
  assert.equal(miss1.furyActive,null);
  assert.equal(miss1.furyAttempts,1);

  const switched=planFuryUse({
    state:deepFreeze({round:2,effects:{},closeout:miss1.nextCloseout}),
    member,card,rules:{slug:'outrage'},clash:false,accuracyPassed:false
  });
  assert.equal(switched.furyAttempts,1);
  assert.equal(switched.nextRecord?.furyAttemptMove,'outrage');

  const miss3=planFuryUse({
    state:deepFreeze({round:3,effects:{},closeout:switched.nextCloseout}),
    member,card,rules:{slug:'outrage'},clash:false,accuracyPassed:false
  });
  assert.equal(miss3.furyAttempts,2);

  // 3rd attempt when fury was never active clears counters WITHOUT Confusion
  const endNoFury=planFuryUse({
    state:deepFreeze({round:4,effects:{},closeout:miss3.nextCloseout}),
    member,card,rules:{slug:'outrage'},clash:false,accuracyPassed:false
  });
  assert.equal(endNoFury.endedResult?.ended,false);
  assert.equal(endNoFury.endedResult?.confusionEdit,null);
  assert.equal(endNoFury.nextCloseout['10']?.furyAttempts,undefined);
}

// 4. Confusion immunity: Own Tempo, Fairy Terrain, Force Field, KO
{
  const base=deepFreeze({round:3,effects:{},closeout:{'10':{fury:'outrage',furyAttempts:2,furyAttemptMove:'outrage'}}});

  const tempo=planEndFury({state:base,member,card:ownTempoCard});
  assert.equal(tempo.ended,true);
  assert.equal(tempo.confusionEdit,null);
  assert.equal(tempo.confusionBlockedReason,'condition_immune');

  const fairy=planEndFury({
    state:deepFreeze({...base,effects:{t:{kind:'Terreno',name:'Campo Nebbioso'}}}),
    member,card
  });
  assert.equal(fairy.confusionEdit,null);
  assert.equal(fairy.confusionBlockedReason,'fairy_terrain');

  const force=planEndFury({
    state:deepFreeze({...base,effects:{f:{team:'blu',fieldRule:{effect:'forceField',preventNewConditions:true}}}}),
    member,card
  });
  assert.equal(force.confusionEdit,null);
  assert.equal(force.confusionBlockedReason,'force_field');

  const ko=planEndFury({state:base,member,card:deepFreeze({hpCurrent:0,types:'Normale',abilities:[]})});
  assert.equal(ko.confusionEdit,null);
  assert.equal(ko.confusionBlockedReason,'ko');
  assert.equal(ko.nextCloseout['10']?.furyEnded?.outrage,3);
}

// 5. planGrudgeRound: pending roll, progressive difficulty, failure sacrifice, inactive/KO skip
{
  const state=deepFreeze({
    round:2,
    participants:{
      'p:1':{key:'p:1',team:'blu',active:true,pokemonId:10},
      'p:2':{key:'p:2',team:'rossi',active:true,pokemonId:20},
      'p:3':{key:'p:3',team:'rossi',active:false,pokemonId:30},
      'p:4':{key:'p:4',team:'blu',active:true,pokemonId:40}
    },
    closeout:{
      '10':{grudgeDifficulty:1},
      '20':{grudgeDifficulty:2},
      '30':{grudgeDifficulty:1},
      '40':{grudgeDifficulty:3}
    }
  });
  const cards=deepFreeze({
    '10':{hpCurrent:7,loyalty:5},
    '20':{hpCurrent:9,loyalty:3},
    '30':{hpCurrent:8,loyalty:2},
    '40':{hpCurrent:0,loyalty:4}
  });

  // No rolls supplied -> pendingRolls for active living p:1 and p:2 only
  const pending=planGrudgeRound({state,cardsByPokemonId:cards});
  assert.equal(pending.pendingRolls.length,2);
  assert.deepEqual(pending.pendingRolls[0],{
    participantKey:'p:1',pokemonId:10,pool:5,difficulty:1,formula:'Rancore · Lealtà'
  });
  assert.deepEqual(pending.pendingRolls[1],{
    participantKey:'p:2',pokemonId:20,pool:3,difficulty:2,formula:'Rancore · Lealtà'
  });

  // p:1 passes (difficulty 1 -> 2), p:2 fails (sacrificed & cleared)
  const resolved=planGrudgeRound({
    state,
    cardsByPokemonId:cards,
    rollResults:deepFreeze({
      'p:1':{passed:true,successes:2,faces:[6,5,1,2,3]},
      'p:2':{passed:false,successes:1,faces:[5,1,2]}
    })
  });
  assert.equal(resolved.pendingRolls.length,0);
  assert.equal(resolved.results.length,2);
  assert.equal(resolved.nextCloseout['10'].grudgeDifficulty,2);
  assert.equal(resolved.nextCloseout['20'].grudgeDifficulty,undefined);
  assert.equal(resolved.sacrifices.length,1);
  assert.deepEqual(resolved.sacrifices[0],{
    participantKey:'p:2',pokemonId:20,delta:-9,hpBefore:9,hpAfter:0,reason:'Rancore'
  });
  // Inactive p:3 and KO p:4 keep their stored difficulty untouched
  assert.equal(resolved.nextCloseout['30'].grudgeDifficulty,1);
  assert.equal(resolved.nextCloseout['40'].grudgeDifficulty,3);
}

console.log('battle-closeout-fury smoke OK');
