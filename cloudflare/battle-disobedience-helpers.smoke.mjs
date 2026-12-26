import assert from 'node:assert/strict';
import {planDisobedienceRequest,planDisobedienceDecision} from './battle-disobedience-helpers.ts';

const participant={key:'p1',trainerId:10,active:true,readyRound:1};
const pokemon={name:'Charizard',nature:'Birbona',hpCurrent:8,moves:[{id:1,name:'Lanciafiamme',isLearned:true}]};
const state={round:1,turnSequence:2,pending:{},participants:{p1:participant}};

// Low loyalty without roll blocks until rolled
assert.equal(
  planDisobedienceRequest({level:'low',state,participant,pokemon,body:{kind:'move',moveId:1},requestId:'r1'}).status,
  'blocked'
);
// Low loyalty passed -> obeys
assert.equal(
  planDisobedienceRequest({level:'low',state:{...state,obedience:{p1:true}},participant,pokemon,body:{kind:'move',moveId:1},requestId:'r1'}).status,
  'obey'
);
// High disobedience creates pending entry
const pendingPlan=planDisobedienceRequest({
  level:'high',
  state,
  participant,
  pokemon,
  body:{kind:'move',moveId:1,targets:['p2'],note:'  attacca  '},
  requestId:'r1',
});
assert.equal(pendingPlan.status,'pending');
assert.equal(pendingPlan.entry.note,'attacca');
assert.equal(pendingPlan.entry.disobedience.round,1);

// Duplicate pending blocked
assert.equal(
  planDisobedienceRequest({
    level:'high',
    state:{...state,pending:{r1:pendingPlan.entry}},
    participant,
    pokemon,
    body:{kind:'move',moveId:1},
    requestId:'r2',
  }).status,
  'blocked'
);

// Master decisions
const stateWithPending={...state,pending:{r1:pendingPlan.entry}};
assert.equal(planDisobedienceDecision({state:stateWithPending,actorRole:'trainer',body:{pendingId:'r1',choice:'lose'}}).code,403);

const lose=planDisobedienceDecision({state:stateWithPending,actorRole:'master',body:{pendingId:'r1',choice:'lose'}});
assert.equal(lose.ok,true);
assert.equal(lose.choice,'lose');
assert.equal(lose.logEntry.countsAction,true);

const execute=planDisobedienceDecision({state:stateWithPending,actorRole:'master',body:{pendingId:'r1',choice:'execute'}});
assert.equal(execute.ok,true);
assert.equal(execute.actor.role,'trainer');
assert.equal(execute.isMasterReplacement,false);

const replace=planDisobedienceDecision({
  state:stateWithPending,
  actorRole:'master',
  body:{pendingId:'r1',choice:'replace',replacement:{kind:'pass'}},
});
assert.equal(replace.ok,true);
assert.equal(replace.isMasterReplacement,true);
assert.equal(replace.order.key,'p1');
