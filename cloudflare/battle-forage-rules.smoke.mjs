import assert from 'node:assert/strict';
import {planForage,resolveForageOutcome} from './battle-forage-rules.ts';

const data={
  profiles:{
    forest:{
      activity:'forage',
      tiers:{
        '1':[{d10:1,quantity:1,slug:'baccarancia'}],
        '2':[{d10:1,quantity:2,group:'berries'},{d10:2,quantity:1,slug:'rare-herb'}],
      },
    },
  },
  activity_rules:{forage:{max_ut:4,attribute:'ins',skill:'nature'}},
  targeted:{min_ut:2,max_ut:4},
  rare_policy:{never_random_slugs:['forbidden']},
  rare_families:{mystic:{slugs:['rare-herb'],groups:[]}},
  groups:{berries:['baccacedro','baccapesca','forbidden']},
  time_bonus_by_ut:{'1':0,'2':1,'3':2,'4':3},
};

const planned=planForage({data,profile:'forest',activity:'forage',ut:2,remaining:5});
assert.equal(planned.ok,true);
assert.equal(planned.plan.remainingAfter,3);
assert.equal(planned.plan.timeBonus,1);
assert.equal(planned.plan.tiers[2].length,1); // rare-herb excluded without enabledRare
assert.deepEqual(planned.plan.tiers[2][0].members,['baccacedro','baccapesca']);

// Enabling rare family unlocks rare-herb
const withRare=planForage({data,profile:'forest',activity:'forage',ut:2,enabledRare:['mystic']});
assert.equal(withRare.plan.tiers[2].length,2);

// Target too low UT rejected
assert.equal(planForage({data,profile:'forest',activity:'forage',ut:1,target:'baccarancia'}).code,400);

// Deterministic outcome with injected draw()
const outcome=resolveForageOutcome({
  plan:planned.plan,
  pool:4,
  mode:'successes',
  evidence:2,
  draw:()=>1,
});
assert.equal(outcome.ok,true);
assert.equal(outcome.status,'succeeded');
assert.deepEqual(outcome.outputs,{baccacedro:4});
assert.equal(outcome.draws.length,2);

// Zero successes -> empty loot
const empty=resolveForageOutcome({
  plan:planned.plan,
  pool:2,
  mode:'successes',
  evidence:0,
  draw:()=>1,
});
assert.equal(empty.status,'failed');
assert.deepEqual(empty.outputs,{});
