import assert from 'node:assert/strict';
import {
  CLOSEOUT_HIT_HOOK_MODES,
  CLOSEOUT_HIT_MODES,
  CLOSEOUT_V6_AILMENTS,
  isCloseoutHitMode,
  planCloseoutEncoreSequence,
  planCloseoutHeldMoveArm,
  planCloseoutHeldMoveTrigger,
  planCloseoutHit,
  planCloseoutSleepTalkOptions,
  planCloseoutVenomDrench,
  resolveCloseoutHitRollOutcome
} from './battle-closeout-hit.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'){
    Object.freeze(value);
    for(const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

function rules(mode,extra={}){
  return deepFreeze({
    id:77,
    name_it:`Test-${mode}`,
    mechanicsProfile:{mechanics:[{kind:'closeoutHit',mode}]},
    ...extra
  });
}

assert.equal(CLOSEOUT_HIT_MODES.length,54);
assert.equal(new Set(CLOSEOUT_HIT_MODES).size,54);
assert.equal(CLOSEOUT_HIT_HOOK_MODES.length,9);
assert.equal(CLOSEOUT_V6_AILMENTS.length,8);
assert.equal(isCloseoutHitMode('curse'),true);
assert.equal(isCloseoutHitMode('unknown'),false);

const source=deepFreeze({key:'p:1',team:'blu',pokemonId:10,active:true,name:'Gengar'});
const ally=deepFreeze({key:'p:2',team:'blu',pokemonId:11,active:true,name:'Umbreon'});
const target=deepFreeze({key:'p:3',team:'rosso',pokemonId:20,active:true,name:'Snorlax'});

const baseState=deepFreeze({
  round:3,
  weather:'sole-cocente',
  participants:{'p:1':source,'p:2':ally,'p:3':target},
  combatEffects:{'p:1':{switchGeneration:1},'p:3':{switchGeneration:2}},
  closeout:{
    '10':{lastIncomingType:'fire',randomBoost:'dex',mindReader:{'99':true}},
    '20':{identifiedBy:{'99':true},lifeDewUntil:0,airborneUntil:1}
  },
  statEffects:{'p:1':{dex:{up:{source:'Test-randomBoost'}}}},
  pending:{atk1:{reactionTo:'parent0'}}
});

const baseUser=deepFreeze({
  dbId:10,
  hpCurrent:9,
  hpMax:12,
  types:'Spettro/Veleno',
  statusCondition:'Scottatura I, Paralisi',
  willCurrent:4,
  stats:{str:3,dex:4,spe:5,vit:2,ins:3},
  derived:{defense:3,specialDefense:4},
  socialStats:{cool:2},
  moves:[
    {id:1,name:'Palla Ombra',isLearned:true},
    {id:2,name:'Sonnolalia',isLearned:true},
    {id:3,name:'Scontro',isLearned:false}
  ]
});

const baseVictim=deepFreeze({
  dbId:20,
  hpCurrent:8,
  hpMax:14,
  types:'Normale',
  statusCondition:'Avvelenamento',
  willCurrent:3,
  _battleRaisedAttributes:2
});

// No-op when no closeoutHit rule is present
assert.deepEqual(planCloseoutHit({
  state:baseState,
  rules:{mechanicsProfile:{mechanics:[]}},
  source,target,user:baseUser,victim:baseVictim
}),{status:'noop'});

// Ensure every single one of the 54 modes returns a well-formed result without mutating frozen input
for(const mode of CLOSEOUT_HIT_MODES){
  const plan=planCloseoutHit({
    state:baseState,
    rules:rules(mode),
    source,
    target:mode==='pollen'?ally:target,
    user:baseUser,
    victim:baseVictim,
    pendingReactionTo:mode==='upperHand'?'atk1':null,
    pick:()=>0
  });
  assert.equal(plan.status,'ok',`mode ${mode} failed`);
  assert.equal(plan.mode,mode);
}

// Spot-check key behaviors across all categories
const willOne=planCloseoutHit({state:baseState,rules:rules('willOne'),source,target,user:baseUser,victim:baseVictim});
assert.deepEqual(willOne.effects,[{kind:'setWill',targetKey:'p:3',value:1,clearWillState:true}]);
assert.deepEqual(willOne.notes,['Volontà residua: 1']);

const willThree=planCloseoutHit({state:baseState,rules:rules('willThree'),source,target,user:baseUser,victim:{...baseVictim,willCurrent:2}});
assert.deepEqual(willThree.effects,[{kind:'setWill',targetKey:'p:3',value:0,clearWillState:false}]);

const minPlan=planCloseoutHit({state:baseState,rules:rules('minimize'),source,target,user:baseUser,victim:baseVictim});
assert.deepEqual(minPlan.sourcePatches,{extraDodges:true,minimized:true,halfWeight:true});

const lifeDew=planCloseoutHit({state:baseState,rules:rules('lifeDew'),source,target,user:baseUser,victim:baseVictim});
assert.equal(lifeDew.sourcePatches.lifeDewUntil,6);
assert.deepEqual(lifeDew.allyLifeDewIds,[10,11]);
assert.equal(lifeDew.effects[0].kind,'fieldSpend');

const pollenAlly=planCloseoutHit({state:baseState,rules:rules('pollen'),source,target:ally,user:baseUser,victim:baseVictim});
assert.equal(pollenAlly.effects.length,2);
const pollenEnemy=planCloseoutHit({state:baseState,rules:rules('pollen'),source,target,user:baseUser,victim:baseVictim});
assert.equal(pollenEnemy.effects.length,0);

// Curse requires Ghost type
assert.equal(planCloseoutHit({
  state:baseState,rules:rules('curse'),source,target,
  user:{...baseUser,types:'Fuoco'},victim:baseVictim
}).status,'error');
const curseOk=planCloseoutHit({state:baseState,rules:rules('curse'),source,target,user:baseUser,victim:baseVictim});
assert.equal(curseOk.targetPatches.curse,true);
assert.deepEqual(curseOk.effects,[{kind:'rollDie',label:'Test-curse',pool:4,purpose:'curse'}]);

// Conversion2 picks resistible type deterministically and errors when none
assert.equal(planCloseoutHit({
  state:deepFreeze({...baseState,closeout:{}}),
  rules:rules('conversion2'),source,target,user:baseUser,victim:baseVictim
}).status,'error');
const conv2=planCloseoutHit({
  state:baseState,rules:rules('conversion2'),source,target,user:baseUser,victim:baseVictim,pick:()=>1
});
assert.equal(conv2.effects[0].kind,'changeType');
assert.ok(conv2.effects[0].candidates.includes('water'));
assert.ok(conv2.effects[0].candidates.includes('fire'));

// RandomBoost replaces prior matching source
const rb=planCloseoutHit({
  state:baseState,rules:rules('randomBoost'),source,target,user:baseUser,victim:baseVictim,pick:()=>0
});
assert.equal(rb.sourcePatches.randomBoost,'str');
assert.equal(rb.effects[0].replacePriorSource,'dex');

// MinimumStat boosts lowest stat (<6) and stops if any stat >= 6
const ms=planCloseoutHit({
  state:baseState,rules:rules('minimumStat'),source,target,user:baseUser,victim:baseVictim
});
assert.equal(ms.effects[0].stat,'vit');
assert.equal(ms.effects[0].delta,2);
const msCap=planCloseoutHit({
  state:baseState,rules:rules('minimumStat'),source,target,
  user:{...baseUser,stats:{...baseUser.stats,spe:6}},victim:baseVictim
});
assert.equal(msCap.effects.length,0);

const tied=planCloseoutHit({
  state:baseState,rules:rules('minimumStat'),source,target,
  user:{...baseUser,stats:{dex:2,str:2},derived:{},socialStats:{}},victim:baseVictim
});
assert.equal(tied.effects[0].stat,'dex');
const suppressed=planCloseoutHit({state:baseState,userWeather:null,rules:rules('growth'),source,target,user:baseUser,victim:baseVictim});
assert.equal(suppressed.effects[0].delta,1);

// Growth doubles in sole-cocente
const gr=planCloseoutHit({state:baseState,rules:rules('growth'),source,target,user:baseUser,victim:baseVictim});
assert.equal(gr.effects[0].delta,2);
assert.equal(gr.effects[1].delta,2);

// StrengthKo only fires at <= 0 HP
assert.equal(planCloseoutHit({state:baseState,rules:rules('strengthKo'),source,target,user:baseUser,victim:baseVictim}).effects.length,0);
assert.equal(planCloseoutHit({state:baseState,rules:rules('strengthKo'),source,target,user:baseUser,victim:{...baseVictim,hpCurrent:0}}).effects.length,1);

// TransferConditions picks ailments matching V6 list
const tc=planCloseoutHit({state:baseState,rules:rules('transferConditions'),source,target,user:baseUser,victim:baseVictim});
assert.equal(tc.effects.length,2);
assert.equal(tc.effects[0].clearSourceConditionOnApply,'burn');
assert.equal(tc.effects[1].clearSourceConditionOnApply,'paralysis');

// Uproar cures sleep for active participants
const up=planCloseoutHit({state:baseState,rules:rules('uproar'),source,target,user:baseUser,victim:baseVictim});
assert.equal(up.fieldPatches.uproar,3);
assert.equal(up.effects.length,3);

// UpperHand adds flinch only if parent pending action has reactionTo
const uh=planCloseoutHit({
  state:baseState,rules:rules('upperHand'),source,target,user:baseUser,victim:baseVictim,pendingReactionTo:'atk1'
});
assert.equal(uh.effects[0].kind,'extraStatus');
assert.equal(uh.effects[0].conditionLabel,'Tentennamento');
assert.equal(uh.effects[1].parentHasReaction,true);

// ClearEvade unsets extraDodges & minimized
const ce=planCloseoutHit({state:baseState,rules:rules('clearEvade'),source,target,user:baseUser,victim:baseVictim});
assert.deepEqual(ce.targetUnsets,['extraDodges','minimized']);

// Jealousy triggers burn when target has raised attributes
const je=planCloseoutHit({state:baseState,rules:rules('jealousy'),source,target,user:baseUser,victim:baseVictim});
assert.equal(je.effects[0].kind,'extraStatus');
assert.equal(je.effects[0].conditionLabel,'Scottatura I');

// Roll outcomes
assert.deepEqual(resolveCloseoutHitRollOutcome('present',{faces:[5]},target,source),[{kind:'fieldHeal',targetKey:'p:3',pokemonId:20,amount:2}]);
assert.deepEqual(resolveCloseoutHitRollOutcome('present',{faces:[2]},target,source),[{kind:'hpDelta',targetKey:'p:3',pokemonId:20,delta:-2,ignoreProtection:false}]);
assert.deepEqual(resolveCloseoutHitRollOutcome('curse',{successes:3},target,source),[{kind:'hpDelta',targetKey:'p:1',pokemonId:10,delta:-3,ignoreProtection:true}]);

// Bide arm + 2-hit trigger
const bidePending=deepFreeze({
  id:'b1',key:'p:3',targets:['p:1'],
  move:{category:'Fisica',closeoutPreparation:'bide'},
  responsesByTarget:{}
});
const armed=planCloseoutHeldMoveArm(baseState,target,bidePending,'bide');
assert.equal(armed.mode,'bide');
assert.equal(armed.generation,2);
const bideState1=deepFreeze({...baseState,closeout:{'20':{heldMove:armed}}});
const hit1=planCloseoutHeldMoveTrigger({
  state:bideState1,source,victim:target,victimHpCurrent:8,
  impact:{id:'m1',key:'p:1',move:{category:'Fisica'}},
  impactRules:{properties_text:'Contatto'},
  attacker:{abilities:[]},loss:4,chosenTargetHpCurrent:9
});
assert.equal(hit1.status,'update');
assert.equal(hit1.record.hits,1);
assert.equal(hit1.record.loss,4);
const bideState2=deepFreeze({...baseState,closeout:{'20':{heldMove:hit1.record}}});
const hit2=planCloseoutHeldMoveTrigger({
  state:bideState2,source,victim:target,victimHpCurrent:4,
  impact:{id:'m2',key:'p:1',move:{category:'Speciale'}},
  impactRules:{properties_text:''},
  attacker:{abilities:[]},loss:3,chosenTargetHpCurrent:9
});
assert.equal(hit2.status,'release');
assert.equal(hit2.releaseId,'b1-rilascio');
assert.equal(hit2.pending.move.closeoutBidePool,14);
assert.equal(hit2.pending.move.closeoutRelease,true);
assert.equal(hit2.pending.counted,true);
assert.equal(hit2.pending.accuracyLocked,true);

// ShellTrap requires close physical move
const trapArmed=planCloseoutHeldMoveArm(baseState,target,{...bidePending,id:'st1',move:{category:'Speciale',closeoutPreparation:'shellTrap'}},'shellTrap');
const trapState=deepFreeze({...baseState,closeout:{'20':{heldMove:trapArmed}}});
assert.equal(planCloseoutHeldMoveTrigger({
  state:trapState,source,victim:target,victimHpCurrent:8,
  impact:{id:'m3',key:'p:1',move:{category:'Speciale'}},
  impactRules:{properties_text:''},attacker:{abilities:[]},loss:2,chosenTargetHpCurrent:9
}).status,'noop');
assert.equal(planCloseoutHeldMoveTrigger({
  state:trapState,source,victim:target,victimHpCurrent:8,
  impact:{id:'m4',key:'p:1',move:{category:'Fisica'}},
  impactRules:{properties_text:'Contatto'},attacker:{abilities:[]},loss:2,chosenTargetHpCurrent:9
}).status,'release');

// Venom Drench
const vd=planCloseoutVenomDrench(
  {round:3,closeout:{'20':{venomDrench:{round:3,source:'p:1'}}}},
  target,
  {statusCondition:'Avvelenamento'}
);
assert.equal(vd.clear,true);
assert.equal(vd.effects.length,3);

// Encore sequence capture
const enc=planCloseoutEncoreSequence(
  [
    {key:'p:3',countsAction:true,decision:'confirm',actionKind:'move',actionMoveId:55,actionReaction:false},
    {key:'p:3',countsAction:true,decision:'cancel',actionKind:'move',actionMoveId:99,actionReaction:false},
    {key:'p:1',countsAction:true,decision:'confirm',actionKind:'move',actionMoveId:11,actionReaction:false}
  ],
  'p:3',3
);
assert.deepEqual(enc,{ok:true,round:3,sequence:[{kind:'move',move:55,reaction:false}],alreadyActive:false});
assert.deepEqual(planCloseoutEncoreSequence([],'p:3',3),{ok:false});

// SleepTalk options
const st=planCloseoutSleepTalkOptions({
  card:baseUser,
  sleepTalkMoveId:2,
  member:source,
  participants:{'p:1':source,'p:3':{...target,hpCurrent:8}},
  pickMove:()=>0,
  pickTarget:()=>0
});
assert.deepEqual(st,{
  ok:true,
  move:'Palla Ombra',
  target:'Snorlax',
  moveCandidates:['Palla Ombra'],
  targetCandidates:['Snorlax']
});
