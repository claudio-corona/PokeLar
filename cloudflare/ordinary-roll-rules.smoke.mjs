import assert from 'node:assert/strict';
import {entityTestRoll} from './entity-rolls.ts';

const baseProfile={
  profile:null,
  vitals:JSON.stringify({hpCurrent:10,willCurrent:5}),
  progression:null,
  effects:null,
  hour:null,
  rank:null,
};
const test=difficulty=>({pool:3,difficulty,label:'Prova ordinaria',formula:'3d6'});

// 0 successes with at least one 1 -> critical_failure
assert.equal(entityTestRoll({mode:'physical',dice:[1,2,3]},baseProfile,'1',test(2)).outcome,'critical_failure');
assert.equal(entityTestRoll({mode:'physical',dice:[1,1,1]},baseProfile,'1',test(1)).outcome,'critical_failure');

// 0 successes with NO 1 -> normal failure even if difficulty - successes >= 3
assert.equal(entityTestRoll({mode:'physical',dice:[2,2,3]},baseProfile,'1',test(2)).outcome,'failure');
assert.equal(entityTestRoll({mode:'physical',dice:[2,3,3]},baseProfile,'1',test(5)).outcome,'failure');

// >= 1 success below difficulty -> normal failure even with a 1 and diff gap >= 3
assert.equal(entityTestRoll({mode:'physical',dice:[1,4,2]},baseProfile,'1',test(5)).outcome,'failure');

// Declared successes only: 0 successes alone never proves a face 1 -> normal failure
assert.equal(entityTestRoll({mode:'successes',successes:0},baseProfile,'1',test(4)).outcome,'failure');

// Pushing Fate adds +1 protected success: 0 raw (with 1) becomes 1 -> normal failure, never critical_failure
const pushed=entityTestRoll({mode:'physical',dice:[1,2,3],pushFate:true},baseProfile,'1',test(2));
assert.equal(pushed.successes,1);
assert.equal(pushed.rawSuccesses,0);
assert.equal(pushed.outcome,'failure');

// Meeting difficulty -> success
assert.equal(entityTestRoll({mode:'physical',dice:[4,5,1]},baseProfile,'1',test(2)).outcome,'success');

// Digital rolls follow Ruling B across repeated samples
for(let i=0;i<25;i++){
  const r=entityTestRoll({mode:'digital'},baseProfile,'1',test(4));
  const expected=r.successes>=4?'success':r.successes===0&&r.dice.includes(1)?'critical_failure':'failure';
  assert.equal(r.outcome,expected);
}

console.log('ordinary-roll-rules.smoke: OK');
