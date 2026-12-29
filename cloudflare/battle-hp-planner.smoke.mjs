import assert from 'node:assert/strict';
import {planApplyHp} from './battle-hp-planner.ts';

// 1. Commander redirect sends negative delta to linked partner when alive.
const redirected=planApplyHp({
  state:{
    round:2,
    participants:{
      tatsu:{key:'tatsu',pokemonId:978,active:true,team:'A'},
      dondo:{key:'dondo',pokemonId:977,active:true,team:'A'},
    },
    combatEffects:{tatsu:{commanderTarget:'dondo'}},
  },
  pokemon:{dbId:978,hpCurrent:6,hpMax:6,abilities:['Torre di Comando']},
  delta:-3,
  partnerHpCurrent:10,
});
assert.equal(redirected.kind,'redirect');
assert.equal(redirected.delta,0);
assert.equal(redirected.redirected.pokemonId,977);
assert.equal(redirected.redirected.key,'dondo');

// 2. Ice Face absorbs first 2 damage, breaks form to eiscue-no-ice, remainder hits body.
const iceBreak=planApplyHp({
  state:{
    round:3,
    participants:{eiscue:{key:'eiscue',pokemonId:875,active:true,team:'B'}},
    combatEffects:{eiscue:{iceFaceHp:2}},
  },
  pokemon:{dbId:875,hpCurrent:10,hpMax:10,iceFaceHp:2,abilities:['Gelofaccia']},
  delta:-4,
  brokenIceBodyMax:8,
});
assert.equal(iceBreak.kind,'apply');
assert.deepEqual(iceBreak.iceFace,{
  absorbed:2,
  nextIceFaceHp:0,
  breakForm:'eiscue-no-ice',
  setIceBrokenRound:3,
});
assert.equal(iceBreak.bodyHpWrite,6);
assert.equal(iceBreak.after,6);
assert.deepEqual(iceBreak.nextCombatEffect?.damageTaken,{round:3,count:1});

// 3. Heal cancels schoolingDue and clears schoolingCancelled once HP > 50%.
const healSchool=planApplyHp({
  state:{
    round:2,
    participants:{wishi:{key:'wishi',pokemonId:746,active:true,team:'A'}},
    combatEffects:{wishi:{schoolingDue:3,schoolingCancelled:false}},
  },
  pokemon:{dbId:746,hpCurrent:4,hpMax:10},
  delta:4,
  hpRoom:6,
});
assert.equal(healSchool.kind,'apply');
assert.equal(healSchool.after,8);
assert.equal(healSchool.nextCombatEffect?.schoolingDue,undefined);
assert.equal(healSchool.nextCombatEffect?.schoolingCancelled,undefined);

// 4. Shadow wounds apply for non-Mega, lethalHp for Mega; surviveMoveKO floors at 1.
const shadowPlan=planApplyHp({
  state:{
    round:4,
    participants:{p:{key:'p',pokemonId:20,active:true,team:'A'}},
    combatEffects:{p:{}},
    illusions:{p:{species:'Zorua'}},
  },
  pokemon:{dbId:20,hpCurrent:5,hpMax:10,battleProfile:{potionStabilization:true}},
  delta:-8,
  shadow:true,
  directEffect:1,
  surviveMoveKoTriggered:true,
});
assert.equal(shadowPlan.kind,'apply');
assert.equal(shadowPlan.floorApplied,1);
assert.equal(shadowPlan.after,1);
assert.equal(shadowPlan.shadowWounds,4);
assert.equal(shadowPlan.nextCombatEffect?.shadowLethalHp,4);
assert.equal(shadowPlan.nextCombatEffect?.lethalHp,4);
assert.equal(shadowPlan.clearPotionStabilization,false);
assert.deepEqual(shadowPlan.clearIllusionKeys,['p']);
assert.equal(shadowPlan.superEffectiveStatsTriggerRequested,false);

// 5. KO sets closeoutFaint and clears charge/schoolingDue/stabilized.
const koPlan=planApplyHp({
  state:{
    round:5,
    participants:{p:{key:'p',pokemonId:25,active:true,team:'A'}},
    combatEffects:{p:{schoolingDue:6,stabilized:true,charge:2,potionTreatment:1}},
  },
  pokemon:{dbId:25,hpCurrent:3,hpMax:10,battleProfile:{potionStabilization:true}},
  delta:-5,
});
assert.equal(koPlan.kind,'apply');
assert.equal(koPlan.after,0);
assert.equal(koPlan.clearPotionStabilization,true);
assert.deepEqual(koPlan.closeoutFaint,{team:'A',pokemonId:25,round:5});
assert.deepEqual(koPlan.clearChargeKeys,['p']);
assert.equal(koPlan.nextCombatEffect?.charge,undefined);
assert.equal(koPlan.nextCombatEffect?.schoolingDue,undefined);
assert.equal(koPlan.nextCombatEffect?.stabilized,undefined);

console.log('battle-hp-planner.smoke: OK');
