import assert from 'node:assert/strict';
import {battleActionLimit,normalizeDigitalCommand} from './battle-automation-helpers.ts';

assert.equal(battleActionLimit({},'p1'),5);
assert.equal(battleActionLimit({combatRules:{actionLimit:3}},'p1'),3);
assert.equal(battleActionLimit({combatRules:{actionLimit:3},finishedActions:{p1:true}},'p1'),0);

const input={
  action:'submit',
  kind:'move',
  roll:{mode:'physical',faces:[6,5],successes:2,automatic:1,jumpFly:true,willRerollFace:0},
  damageRoll:{mode:'physical',faces:[6],successes:1,luckyRerollFace:0,bonus:2},
};
const normalized=normalizeDigitalCommand(input);
assert.deepEqual(normalized.roll,{mode:'digital',jumpFly:true});
assert.deepEqual(normalized.damageRoll,{mode:'digital',bonus:2});
// Original untouched
assert.equal(input.roll.mode,'physical');
assert.deepEqual(input.roll.faces,[6,5]);
