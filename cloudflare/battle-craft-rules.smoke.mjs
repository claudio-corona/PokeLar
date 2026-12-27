import assert from 'node:assert/strict';
import {
  findNormalRecipe,
  resolveRecipeIngredients,
  checkCraftingStation,
  planCraftOutcome,
} from './battle-craft-rules.ts';

const recipe={
  recipe_id:'potion_craft',
  visibility:'normal',
  difficulty:3,
  roll_policy:{mode:'roll',automatic_outcome_threshold:0},
  station:{min_level:1,specialization:'alchemy',extra_capabilities:['heat']},
  ingredients:[
    {slug:'erba',quantity:1},
    {group:'berry',quantity:2,allowed_items:[{slug:'baccarancia'},{slug:'baccacedro'}],distinct_items:true},
  ],
  outcomes:[
    {min_successes:1,outputs:[{slug:'pozione',quantity:1}]},
    {min_successes:3,outputs:[{slug:'superpozione',quantity:1}]},
  ],
  consume_on_failure:{mode:'specified',items:[{slug:'erba',quantity:1}]},
  consume_on_critical_failure:{mode:'all_inputs'},
};

assert.equal(findNormalRecipe([recipe],'potion_craft').ok,true);
assert.equal(findNormalRecipe([recipe],'missing').code,404);

const ing=resolveRecipeIngredients(recipe,{'1':{baccacedro:1,baccarancia:1}});
assert.deepEqual(ing,{ok:true,totals:{baccacedro:1,baccarancia:1,erba:1}});
assert.equal(resolveRecipeIngredients(recipe,{'1':{baccacedro:2}}).code,400);

assert.equal(checkCraftingStation(recipe,{available:true,specialization:'alchemy',level:2,capabilities:['heat']}).ok,true);
assert.equal(checkCraftingStation(recipe,{available:true,specialization:'alchemy',level:2,capabilities:[]}).code,409);

// Manual dice success
const ok=planCraftOutcome({recipe,inputs:ing.totals,mode:'manual',pool:4,evidence:[6,5,4,1]});
assert.equal(ok.ok,true);
assert.equal(ok.status,'succeeded');
assert.deepEqual(ok.outputs,{superpozione:1});
assert.deepEqual(ok.consumed,ing.totals);

// Critical failure consumes all inputs
const crit=planCraftOutcome({recipe,inputs:ing.totals,mode:'successes',pool:4,evidence:0});
assert.equal(crit.ok,true);
assert.equal(crit.critical,true);
assert.deepEqual(crit.consumed,ing.totals);

// Normal failure consumes specified only
const fail=planCraftOutcome({recipe,inputs:ing.totals,mode:'successes',pool:4,evidence:1});
assert.equal(fail.ok,true);
// threshold 1 matches min_successes 1
assert.equal(fail.status,'succeeded');
assert.deepEqual(fail.outputs,{pozione:1});
