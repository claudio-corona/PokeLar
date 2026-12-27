import assert from 'node:assert/strict';
import {
  isClosePhysicalMove,
  analyticBonus,
  forcedCriticalBonus,
  applyUnawareTarget,
  hasActiveIceFace,
  firstCopyableAbility,
  contactDamageAbility,
  targetEffectiveAccuracy,
  isBattleNight,
  canTriggerStakeout,
  filterTargetDefenseOptions,
  applyDefeatistStats,
  planDrawInBoost,
  applyTerrainEffect,
} from './battle-effects-helpers.ts';

assert.equal(isClosePhysicalMove({category:'Fisica'},{},{abilities:[]}),true);
assert.equal(isClosePhysicalMove({category:'Fisica'},{properties_text:'A distanza'},{abilities:[]}),false);
assert.equal(isClosePhysicalMove({category:'Fisica'},{},{abilities:['long-reach']}),false);

assert.equal(analyticBonus({attacker:{abilities:['analytic']},sourceInitiative:3,victimInitiative:5,move:{category:'Speciale'}}),1);
assert.equal(analyticBonus({attacker:{abilities:['analytic']},sourceInitiative:6,victimInitiative:5,move:{category:'Speciale'}}),0);

assert.equal(
  forcedCriticalBonus({
    attacker:{abilities:['merciless','sniper']},
    target:{statusCondition:'Poison'},
    sourceTeam:'A',
    victimTeam:'B',
    move:{category:'Fisica'},
  }),
  3
);
assert.equal(
  forcedCriticalBonus({
    attacker:{abilities:['merciless']},
    target:{statusCondition:'Poison',abilities:['shell-armor']},
    sourceTeam:'A',
    victimTeam:'B',
    move:{category:'Fisica'},
  }),
  0
);

const unaware=applyUnawareTarget(
  {stats:{vit:5,ins:4},derived:{defense:7,specialDefense:6,defenseMode:'tabletop'}},
  {stats:{vit:3,ins:2}}
);
assert.equal(unaware.derived.defense,5);
assert.equal(unaware.derived.specialDefense,4);

assert.equal(hasActiveIceFace({dexNumber:'#875',species:'Eiscue',abilities:['ice-face']}),true);
assert.equal(hasActiveIceFace({dexNumber:'#875',species:'Eiscue No-Ice',abilities:['ice-face']}),false);

assert.equal(
  firstCopyableAbility({abilities:[{slug:'multitype',isActive:true},{slug:'blaze',isActive:true}]})?.slug,
  'blaze'
);
assert.equal(contactDamageAbility({category:'Fisica'},{},{},{abilities:['iron-barbs']}),'Spineferrate');

assert.equal(
  targetEffectiveAccuracy(
    {
      roll:{mode:'successes',faces:[],pool:4,difficulty:1,formula:'',successes:4,automatic:0,passed:true},
      targets:['p1','p2'],
      move:{targetAccuracyPenalties:{p2:1}},
    },
    'p2'
  ),
  3
);

assert.equal(isBattleNight({n:{name:'Notte'}}),true);
assert.equal(canTriggerStakeout({sourceKey:'p1',sourceTeam:'A',victimKey:'p2',victimTeam:'B',attacker:{abilities:['stakeout']},switchGeneration:1,stakeoutUsed:0}),true);
assert.deepEqual(filterTargetDefenseOptions({abilityCannotEvadeTargets:['p2']},'p2',['evade','clash']),['clash']);

const def=applyDefeatistStats({stats:{str:4,spe:3},derived:{physicalClash:6,specialClash:5}});
assert.equal(def.stats.str,2);
assert.equal(def.derived.physicalClash,4);

assert.deepEqual(
  planDrawInBoost({hpCurrent:8,abilities:['storm-drain'],moveType:'Acqua'}),
  {label:'Acquascolo',abilityKey:'storm-drain',statPatch:{spe:1}}
);
assert.equal(
  planDrawInBoost({hpCurrent:8,abilities:['storm-drain'],moveType:'Acqua',existingAbilityStats:{'storm-drain':{spe:1}}}),
  null
);

const terr=applyTerrainEffect({effects:{old:{kind:'Terreno',name:'Campo Erboso'}},name:'Campo Elettrico',rounds:4});
assert.equal(terr.changed,true);
assert.equal(terr.nextEffects['managed-terrain'].name,'Campo Elettrico');
assert.equal(terr.nextEffects.old,undefined);
