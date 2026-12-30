import assert from 'node:assert/strict';
import {
  computeProgressionLimits,
  computeTrainerEditorLimits,
  defaultProgressionState,
  finalizeSkillRoll,
  matchProgressionRoute,
  parseLearnset,
  planApplyDistribution,
  planTeachMove,
  promoteProgressionState,
  validateSkillRollRequest,
} from './progression-planner.ts';

// 1. Route matching matches PHP progression handler.
assert.deepEqual(matchProgressionRoute('GET','/progression/me'),{kind:'me',targetId:null});
assert.deepEqual(matchProgressionRoute('POST','/progression/pokemon/42'),{kind:'pokemon',targetId:42});
assert.deepEqual(matchProgressionRoute('POST','/progression/trainer/7'),{kind:'trainer',targetId:7});
assert.equal(matchProgressionRoute('DELETE','/progression/me'),null);
assert.equal(matchProgressionRoute('GET','/progression/pokemon/0'),null);

// 2. State defaults & promotion grants match POKELAR_RANKS deltas.
const baseState=defaultProgressionState({});
assert.deepEqual(baseState.pending,{attributes:0,social:0,skills:0});
const promoted=promoteProgressionState(baseState,0); // Starter -> Rookie
assert.deepEqual(promoted.pending,{attributes:2,social:2,skills:5});

// 3. Limits include personal overrides and Champion +2 bonus.
const pLimits=computeProgressionLimits({
  state:baseState,
  attributeKeys:['str','dex','vit','spe','ins'],
  isPokemon:true,
  rank:7,
  speciesLimits:{str:4,dexMax:5},
  pokemonLimits:{str:5},
});
assert.deepEqual(pLimits,{str:7,dex:7});
const editorLimits=computeTrainerEditorLimits({});
assert.equal(editorLimits.Starter.strength,5);
assert.equal(editorLimits.Champion.strength,7);
assert.equal('special' in editorLimits.Starter,false);

// 4. Distribution allocate & retrain enforce caps, skill keys, and full spend.
const allocated=planApplyDistribution({
  state:promoted,
  traits:{attributes:{str:2,dex:2},social:{tough:1},skills:{brawl:0}},
  limits:{str:5,dex:5},
  rank:1, // Rookie (skillCap: 2)
  allocation:{attributes:{str:2},social:{tough:1},skills:{brawl:2}},
  retrain:false,
  isPokemon:true,
});
assert.equal(allocated.ok,true);
assert.equal(allocated.totalSpent,5);
assert.equal(allocated.traits.attributes.str,4);
assert.equal(allocated.traits.skills.brawl,2);
assert.deepEqual(allocated.state.pending,{attributes:0,social:1,skills:3});

const overCap=planApplyDistribution({
  state:promoted,
  traits:{attributes:{str:4},social:{},skills:{}},
  limits:{str:5},
  rank:1,
  allocation:{attributes:{str:2}},
  retrain:false,
  isPokemon:true,
});
assert.equal(overCap.ok,false);

const partialRetrain=planApplyDistribution({
  state:allocated.state,
  traits:allocated.traits,
  limits:{str:5,dex:5},
  rank:1,
  allocation:{attributes:{dex:1}},
  retrain:true,
  isPokemon:true,
});
assert.equal(partialRetrain.ok,false);
assert.match(partialRetrain.error,/Re-Training/);

// 5. Learnset parsing & teach move rules (duplicate, over_rank replacement, Insight cap).
const ls=parseLearnset([{rank:'Starter',moves:['Azione','Ruggito']},{rank:'Rookie',moves:['Azione','Braciere']}]);
assert.equal(ls.azione.rank,0);
assert.equal(ls.braciere.rank,1);

const teachDup=planTeachMove({
  known:[{id:1,move_id:10,move_name:'Azione',learning_source:'learnset'}],
  move:{id:10,name_it:'Azione',name_en:'Tackle'},
  source:'learnset',
  limit:4,
});
assert.equal(teachDup.ok,false);

const teachOver=planTeachMove({
  known:[
    {id:1,move_id:10,move_name:'Azione',learning_source:'learnset'},
    {id:2,move_id:20,move_name:'Iper Raggio',learning_source:'over_rank'},
  ],
  move:{id:30,name_it:'Oltraggio',name_en:'Outrage'},
  source:'over_rank',
  limit:2,
});
assert.equal(teachOver.ok,true);
assert.equal(teachOver.forgetMoveRowId,2);

// 6. Skill roll validation & Pushing Fate shaping.
const validRoll=validateSkillRollRequest({
  requestId:'req_1234567890abcdef',
  pool:6,
  kind:'test',
  pushFate:true,
  pokemonId:5,
});
assert.equal(validRoll.ok,true);

const badDamage=validateSkillRollRequest({
  requestId:'req_1234567890abcdef',
  pool:6,
  kind:'damage',
  pushFate:true,
});
assert.equal(badDamage.ok,false);
assert.equal(badDamage.status,400);

const finalized=finalizeSkillRoll({successes:2,dice:[6,4,2,1,5,3]},{spent:1,before:3,after:2});
assert.equal(finalized.roll.willFate,true);
assert.equal(finalized.roll.automatic,1);
assert.equal(finalized.roll.successes,3);
assert.equal(finalized.outcome,'1 WP · +1 successo protetto');

console.log('progression-planner.smoke: OK');
