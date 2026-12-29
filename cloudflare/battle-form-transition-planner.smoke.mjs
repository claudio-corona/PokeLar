import assert from 'node:assert/strict';
import {
  normalizeFormDexKey,
  oppositeStanceSlug,
  planFormRestoreHp,
  planPersistentFormPatch,
  planSetForm,
} from './battle-form-transition-planner.ts';

// 1. planFormRestoreHp: unblocked restores to full next max; blocked preserves missing HP.
assert.equal(planFormRestoreHp({previous:{hpCurrent:3,hpMax:10},nextForm:{hpMax:14},healBlocked:false}),14);
assert.equal(planFormRestoreHp({previous:{hpCurrent:3,hpMax:10},nextForm:{hpMax:14},healBlocked:true}),7);
assert.equal(planFormRestoreHp({previous:{hpCurrent:0,hpMax:10},nextForm:{hpMax:14},healBlocked:true}),0);
assert.equal(planFormRestoreHp({previous:{hpCurrent:1,hpMax:10},nextForm:{hpMax:4},healBlocked:true}),1);

// 2. planSetForm: Mega locked rejects transition.
assert.deepEqual(
  planSetForm({
    state:{battleForms:{'10':{mega:{slug:'charizard-mega-x'}}}},
    participant:{key:'p1',pokemonId:10},
    pokemon:{dbId:10,dexNumber:'#6',hpCurrent:8,hpMax:10,willMax:6},
    form:'other',
    targetSpeciesId:999,
    nextFormCard:{hpMax:12,willMax:6},
  }),
  {ok:false,reason:'mega_locked'},
);

// 3. planSetForm: Stance Change computes sharedHp and initialHpWrite on first transition only.
const stanceFirst=planSetForm({
  state:{battleForms:{}},
  participant:{key:'ae',pokemonId:68},
  pokemon:{dbId:68,dexNumber:'#681',hpCurrent:8,hpMax:10,willMax:6,abilities:['Accendilotta']},
  form:'aegislash-blade',
  targetSpeciesId:6812,
  nextFormCard:{hpMax:12,willMax:6},
  oppositeFormCard:{hpMax:14},
  oppositeFormExpected:true,
});
assert.equal(stanceFirst.ok,true);
assert.equal(stanceFirst.override.sharedHp,14);
assert.equal(stanceFirst.initialHpWrite,12);
assert.equal(stanceFirst.restorePlan,null);

const stanceRepeat=planSetForm({
  state:{battleForms:{'68':{speciesId:6812,slug:'aegislash-blade',sharedHp:14}}},
  participant:{key:'ae',pokemonId:68},
  pokemon:{dbId:68,dexNumber:'#681',hpCurrent:9,hpMax:14,willMax:6,abilities:['stance-change']},
  form:'',
  targetSpeciesId:6811,
  nextFormCard:{hpMax:10,willMax:6},
});
assert.equal(stanceRepeat.ok,true);
assert.equal(stanceRepeat.override.sharedHp,14);
assert.equal(stanceRepeat.initialHpWrite,null);

// 4. planSetForm: restore=true (Power Construct) produces restorePlan respecting healBlocked.
const powerConstruct=planSetForm({
  state:{battleForms:{}},
  participant:{key:'zy',pokemonId:718},
  pokemon:{dbId:718,dexNumber:'#718',hpCurrent:4,hpMax:10,willMax:6,abilities:['Sciamefusione']},
  form:'zygarde-100',
  targetSpeciesId:7182,
  nextFormCard:{hpMax:20,willMax:8},
  restore:true,
  healBlocked:true,
});
assert.deepEqual(powerConstruct,{
  ok:true,
  pokemonId:718,
  override:{speciesId:7182,slug:'zygarde-100',rank:null},
  initialHpWrite:null,
  restorePlan:{statusLabel:'Sano',hpWrite:14,willWrite:8,clearSpentLastForKey:'zy'},
});

// 5. Scoped restore is rejected explicitly.
assert.deepEqual(
  planSetForm({
    state:{},
    participant:{key:'zy',pokemonId:718},
    pokemon:{dbId:718,dexNumber:'#718',hpCurrent:4,hpMax:10,willMax:6},
    form:'zygarde-100',
    targetSpeciesId:7182,
    nextFormCard:{hpMax:20,willMax:8},
    restore:true,
    scoped:true,
  }),
  {ok:false,reason:'scoped_restore_unsupported'},
);

// 6. Persistent form envelopes and helpers.
const zen=planPersistentFormPatch({
  action:'zenMode',
  override:{speciesId:5552,slug:'darmanitan-zen',rank:null},
  profile:{other:1},
  nextRomeMidnightUnix:1700006400,
});
assert.equal(zen.keepInBattleForms,false);
assert.deepEqual(zen.nextProfile,{
  other:1,
  battlePersistentForm:{speciesId:5552,slug:'darmanitan-zen',rank:null,expiresAt:1700006400},
});
const iceClear=planPersistentFormPatch({
  action:'iceFaceRestore',
  profile:zen.nextProfile,
});
assert.equal(iceClear.keepInBattleForms,true);
assert.deepEqual(iceClear.nextProfile,{other:1});

assert.equal(normalizeFormDexKey('681'),'#681');
assert.equal(normalizeFormDexKey('#746'),'#746');
assert.equal(normalizeFormDexKey(''),'');
assert.equal(oppositeStanceSlug(''),'aegislash-blade');
assert.equal(oppositeStanceSlug('aegislash-blade'),'');

console.log('battle-form-transition-planner.smoke: OK');
