import assert from 'node:assert/strict';
import {
  createInitialBattleState,
  planConfigureOrder,
  planConfigureParticipant,
  planSetupSettings,
} from './battle-setup-planner.ts';

// 1. Initial state matches PHP contract.
const init=createInitialBattleState();
assert.equal(init.round,1);
assert.equal(init.activeKey,null);
assert.deepEqual(init.participants,{});

// 2. Setup settings preserves legacy terrain V6 and filters natural ids.
const setup=planSetupSettings({
  rowName:'Arena',
  state:{...init,environment:{v6:['grass','rain'],legacyTerrainV6:['electric']}},
  status:'active',
  body:{
    name:'  Palestra\nPrincipale  ',
    environmentsV6:['psychic','forest','water'],
    nightV6:true,
    location:'Saffron',
    registerDex:true,
    official:true,
  },
});
assert.equal(setup.rowName,'Palestra Principale');
assert.equal(setup.validateOfficialLineup,true);
assert.equal(setup.state.registerDex,true);
assert.equal(setup.state.official,true);
assert.equal(setup.state.environment?.v6Night,true);
assert.deepEqual(setup.state.environment?.legacyTerrainV6,['electric','grass','psychic']);
assert.deepEqual(setup.state.environment?.v6,['forest','water']);

// 3. Configure participant: focus switch, ambush guard, initiative roll, heal block override.
const stateWithActors={
  ...init,
  activeKey:'a',
  turnSequence:2,
  participants:{
    a:{key:'a',kind:'pokemon',pokemonId:1,active:true},
    b:{key:'b',kind:'pokemon',pokemonId:2,active:true},
  },
};

const ambushErr=planConfigureParticipant({
  state:{...stateWithActors,ambush:true},
  status:'active',
  key:'b',
  body:{focus:true},
  master:true,
});
assert.equal(ambushErr.ok,false);

const cfg=planConfigureParticipant({
  state:stateWithActors,
  status:'active',
  key:'b',
  body:{focus:true,rollInitiative:true,hpDelta:1,modifiers:['Scudo']},
  master:true,
  initiativeBase:4,
  initiativeDieFace:5,
  vitals:{hpCurrent:3,hpMax:10,willCurrent:2,willMax:5},
  healBlockMessage:'Recupero bloccato',
});
assert.equal(cfg.ok,true);
assert.equal(cfg.activeKey,'b');
assert.equal(cfg.turnSequence,3);
assert.equal(cfg.endFuryForKey,'a');
assert.equal(cfg.coverTurnForKey,'b');
assert.deepEqual(cfg.initiativeDetail,{initiativeBase:4,die:5,initiative:9,mode:'digital'});
assert.deepEqual(cfg.vitalsWrite,{hp:4,will:null});
assert.deepEqual(cfg.effectMessages,['Forzatura del Master · Recupero bloccato']);
assert.deepEqual(cfg.participant.modifiers,['Scudo']);

const blockedPlayer=planConfigureParticipant({
  state:stateWithActors,
  status:'active',
  key:'b',
  body:{hp:6,condition:'Scottatura I'},
  master:false,
  vitals:{hpCurrent:3,hpMax:10,willCurrent:2,willMax:5},
  healBlockMessage:'Recupero bloccato',
});
assert.deepEqual(blockedPlayer,{ok:false,reason:'Recupero bloccato'});

// 4. Configure order validates exact permutation and clears turnOrder on automatic.
const ordered=planConfigureOrder({
  participants:stateWithActors.participants,
  activeOrderKeys:['a','b'],
  body:{keys:['b','a']},
  status:'active',
});
assert.equal(ordered.ok,true);
assert.equal(ordered.participants.b.turnOrder,0);
assert.equal(ordered.participants.a.turnOrder,1);
assert.equal(ordered.public,true);

const badOrder=planConfigureOrder({
  participants:stateWithActors.participants,
  activeOrderKeys:['a','b'],
  body:{keys:['a','a']},
  status:'active',
});
assert.equal(badOrder.ok,false);

const autoOrder=planConfigureOrder({
  participants:ordered.participants,
  activeOrderKeys:['a','b'],
  body:{automatic:true},
  status:'draft',
});
assert.equal(autoOrder.ok,true);
assert.equal(autoOrder.participants.a.turnOrder,undefined);
assert.equal(autoOrder.public,false);

console.log('battle-setup-planner.smoke: OK');
