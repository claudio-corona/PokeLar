import {countActivitySuccesses} from './battle-craft-rules.ts';
import {fail} from './auth.ts';
import type {Recipe} from './crafting-catalogue.ts';

type Loss={mode:string;items?:{slug:string;quantity:number}[]};
export type OutcomeRecipe=Recipe&{
  consume_on_failure:Loss;consume_on_critical_failure:Loss;
};
export type CraftingRollOverride={
  mode:'manual'|'successes';
  evidence:number|number[];
};

function die(){
  const limit=4294967292;
  const buffer=new Uint32Array(1);
  do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
  return buffer[0]%6+1;
}

export function craftingOutcome(
  recipe:OutcomeRecipe,
  inputs:Record<string,number>,
  pool:number|null,
  pushFate:boolean,
  options?:{rollOverride?:CraftingRollOverride;extraDice?:number}
){
  const extraDice=options?.extraDice??0;
  const rollOverride=options?.rollOverride;
  if(pool!==null&&(!Number.isSafeInteger(pool)||pool<0||pool>1000)||pool===null&&(pushFate||rollOverride||extraDice>0))
    fail(409,'CRAFTING_INVALID_POOL');
  if(!Number.isSafeInteger(extraDice)||extraDice<0||extraDice>1)
    fail(409,'CRAFTING_INVALID_POOL');
  const rollMode=pool===null?'no_roll':rollOverride?.mode??'digital';
  const dice=pool===null?null
    :rollOverride?.mode==='manual'?rollOverride.evidence as number[]
    :rollOverride?.mode==='successes'?null
    :Array.from({length:pool+extraDice},die);
  const rawSuccesses=pool===null?null
    :rollOverride?.mode==='successes'?rollOverride.evidence as number
    :countActivitySuccesses(dice!);
  const successes=rawSuccesses===null?null:rawSuccesses+Number(pushFate);
  const threshold=successes??recipe.roll_policy.automatic_outcome_threshold;
  if(threshold===undefined||!Number.isSafeInteger(threshold)||threshold<0)fail(409,'CRAFTING_INVALID_OUTCOME');
  const critical=successes!==null&&recipe.difficulty-successes>=3;
  let outputs:Record<string,number>={};
  if(!critical&&threshold>0){
    for(const tier of recipe.outcomes)if(tier.min_successes<=threshold){
      outputs={};
      for(const row of tier.outputs)outputs[row.slug]=(outputs[row.slug]??0)+row.quantity;
    }
  }
  const produced=Object.keys(outputs).length>0;
  const loss:Loss=produced||recipe.is_recycling?{mode:'all_inputs'}:
    critical?recipe.consume_on_critical_failure:recipe.consume_on_failure;
  const consumed:Record<string,number>={};
  if(loss.mode==='all_inputs')Object.assign(consumed,inputs);
  else if(loss.mode==='specified'){
    for(const row of loss.items??[])consumed[row.slug]=(consumed[row.slug]??0)+row.quantity;
  }else if(loss.mode!=='none')fail(409,'CRAFTING_INVALID_LOSS');
  if(Object.entries(consumed).some(([slug,quantity])=>!Number.isSafeInteger(quantity)||quantity<1||quantity>(inputs[slug]??0)))
    fail(409,'CRAFTING_INVALID_LOSS');
  return {status:produced?'succeeded':'failed',critical,outputs,consumed,
    automaticThreshold:pool===null?threshold:null,
    roll:{mode:rollMode,dice,successes,...(pushFate?{rawSuccesses,automatic:1,willFate:true}:{})}};
}
