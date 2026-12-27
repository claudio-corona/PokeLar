import assert from 'node:assert/strict';
import {applyActivityFateRoll,summarizeActivityWill} from './battle-activity-will.ts';

const base={mode:'manual',successes:2};
assert.deepEqual(applyActivityFateRoll(base,null),base);

const withFate=applyActivityFateRoll(base,{before:3,after:2,spent:1,protected:true});
assert.equal(withFate.rawSuccesses,2);
assert.equal(withFate.successes,3);
assert.equal(withFate.automatic,1);
assert.equal(withFate.willFate,true);
assert.equal(base.successes,2); // input unchanged

assert.deepEqual(
  summarizeActivityWill({
    will:{spent:1},
    recovery:{pokemon:{recovered:2},trainer:{recovered:1}},
    nested:[{spent:1},{recovered:0}],
  }),
  {spent:2,recovered:3}
);
