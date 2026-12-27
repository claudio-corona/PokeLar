// Pure TypeScript port of the pure crafting rules from public/api/campaign_cf_rules.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type CraftIngredientSpec=
  |{slug:string;quantity:number;group?:undefined}
  |{group:string;quantity:number;allowed_items:readonly {slug:string}[];distinct_items?:boolean};

export type CraftStationRequirement={
  min_level:number;
  specialization:string;
  extra_capabilities:readonly string[];
};

export type CraftStationState={
  available?:boolean;
  specialization?:string;
  level?:number;
  capabilities?:readonly string[];
};

export type CraftLossPolicy=
  |{mode:'all_inputs'}
  |{mode:'none'}
  |{mode:'specified';items:readonly {slug:string;quantity:number}[]};

export type CraftRecipe={
  recipe_id:string;
  visibility:string;
  difficulty:number;
  is_recycling?:boolean;
  roll_policy:{
    mode:'automatic'|'situational'|'roll'|string;
    automatic_min_skill?:number;
    automatic_outcome_threshold:number;
  };
  station:CraftStationRequirement;
  ingredients:readonly CraftIngredientSpec[];
  outcomes:readonly {min_successes:number;outputs:readonly {slug:string;quantity:number}[]}[];
  consume_on_failure:CraftLossPolicy;
  consume_on_critical_failure:CraftLossPolicy;
};

export type CraftRollResult={
  mode:'successes'|'digital'|'manual'|'no_roll';
  dice:number[]|null;
  successes:number|null;
};

export type CraftOutcomeResult=
  |{ok:false;code:400|403|500;reason:string}
  |{
    ok:true;
    roll:CraftRollResult;
    automaticThreshold:number|null;
    critical:boolean;
    consumed:Record<string,number>;
    outputs:Record<string,number>;
    status:'succeeded'|'failed';
  };

function addQuantity(totals:Record<string,number>,slug:string,quantity:number):{ok:true}|{ok:false;reason:string}{
  if(!Number.isInteger(quantity)||quantity<1||quantity>2147483647-(totals[slug]??0)){
    return {ok:false,reason:'Quantità non valida.'};
  }
  totals[slug]=(totals[slug]??0)+quantity;
  return {ok:true};
}

export function findNormalRecipe(
  recipes:readonly CraftRecipe[],
  recipeId:string
):{ok:true;recipe:CraftRecipe}|{ok:false;code:404;reason:string}{
  const found=recipes.find((r)=>r.recipe_id===recipeId&&r.visibility==='normal');
  if(!found) return {ok:false,code:404,reason:'Ricetta non disponibile.'};
  return {ok:true,recipe:found};
}

export function resolveRecipeIngredients(
  recipe:CraftRecipe,
  groups:Readonly<Record<string,Readonly<Record<string,number>>>>
):{ok:true;totals:Record<string,number>}|{ok:false;code:400;reason:string}{
  const totals:Record<string,number>={};
  const used=new Set<string>();
  for(let index=0;index<recipe.ingredients.length;index++){
    const ingredient=recipe.ingredients[index];
    if(!('group' in ingredient)||ingredient.group===undefined){
      const added=addQuantity(totals,ingredient.slug,ingredient.quantity);
      if(!added.ok) return {ok:false,code:400,reason:added.reason};
      continue;
    }
    const key=String(index);
    const choice=groups[key];
    if(!choice||typeof choice!=='object'||Array.isArray(choice)||!Object.keys(choice).length){
      return {ok:false,code:400,reason:'Seleziona gli ingredienti del gruppo.'};
    }
    const allowed=new Set(ingredient.allowed_items.map((item)=>item.slug));
    let groupTotal=0;
    for(const [slug,qty] of Object.entries(choice)){
      if(
        !allowed.has(slug)||
        !Number.isInteger(qty)||
        qty<1||
        qty>ingredient.quantity||
        (ingredient.distinct_items&&qty!==1)
      ){
        return {ok:false,code:400,reason:'Ingrediente del gruppo non valido.'};
      }
      groupTotal+=qty;
      const added=addQuantity(totals,slug,qty);
      if(!added.ok) return {ok:false,code:400,reason:added.reason};
    }
    if(groupTotal!==ingredient.quantity){
      return {ok:false,code:400,reason:'Quantità del gruppo non valida.'};
    }
    used.add(key);
  }
  for(const supplied of Object.keys(groups)){
    if(!used.has(supplied)) return {ok:false,code:400,reason:'Gruppo non previsto.'};
  }
  const sorted:Record<string,number>={};
  for(const key of Object.keys(totals).sort()){
    sorted[key]=totals[key];
  }
  return {ok:true,totals:sorted};
}

export function checkCraftingStation(
  recipe:CraftRecipe,
  station:CraftStationState|null|undefined
):{ok:true}|{ok:false;code:409;reason:string}{
  const req=recipe.station;
  if(req.min_level===0&&!req.extra_capabilities.length) return {ok:true};
  const caps=station?.capabilities??[];
  if(
    !station||
    station.available!==true||
    station.specialization!==req.specialization||
    typeof station.level!=='number'||!Number.isInteger(station.level)||
    station.level<req.min_level||
    station.level>3||
    req.extra_capabilities.some((cap)=>!caps.includes(cap))
  ){
    return {ok:false,code:409,reason:'Postazione o capacità non disponibile.'};
  }
  return {ok:true};
}

export function countActivitySuccesses(dice:readonly number[]){
  return dice.filter(face=>face>=4).length;
}

export function evaluateCraftRoll(
  pool:number,
  mode:string,
  evidence:unknown
):{ok:true;roll:CraftRollResult}|{ok:false;code:400;reason:string}{
  if(!Number.isInteger(pool)||pool<0||pool>1000){
    return {ok:false,code:400,reason:'Pool non valida.'};
  }
  if(mode==='successes'){
    if(typeof evidence!=='number'||!Number.isInteger(evidence)||evidence<0||evidence>pool){
      return {ok:false,code:400,reason:'Successi non validi.'};
    }
    return {ok:true,roll:{mode:'successes',dice:null,successes:evidence}};
  }
  if(mode==='manual'){
    if(!Array.isArray(evidence)||evidence.length!==pool||evidence.some((n)=>typeof n!=='number'||!Number.isInteger(n)||n<1||n>6)){
      return {ok:false,code:400,reason:'Dadi manuali non validi.'};
    }
    const dice=[...evidence] as number[];
    return {ok:true,roll:{mode:'manual',dice,successes:countActivitySuccesses(dice)}};
  }
  return {ok:false,code:400,reason:'Modalità di prova non valida (digital richiede tiro esterno).'};
}

export function planCraftOutcome(opts:{
  recipe:CraftRecipe;
  inputs:Readonly<Record<string,number>>;
  mode:string;
  pool:number;
  evidence:unknown;
  safeApproved?:boolean;
  skill?:number;
  willBonusSuccesses?:number;
}):CraftOutcomeResult{
  const {recipe,inputs,mode,pool,evidence,safeApproved=false,skill=0,willBonusSuccesses=0}=opts;
  const policy=recipe.roll_policy;
  let roll:CraftRollResult;
  let threshold:number;
  let critical=false;

  if(mode==='no_roll'){
    if(
      evidence!==null||
      (policy.mode!=='automatic'&&policy.mode!=='situational')||
      (policy.mode==='situational'&&(!safeApproved||skill<(policy.automatic_min_skill??1)))
    ){
      return {ok:false,code:403,reason:'Prova obbligatoria.'};
    }
    roll={mode:'no_roll',dice:null,successes:null};
    threshold=policy.automatic_outcome_threshold;
  }else{
    if(policy.mode==='automatic'){
      return {ok:false,code:400,reason:'Ricetta automatica: nessun tiro.'};
    }
    const evaluated=evaluateCraftRoll(pool,mode,evidence);
    if(!evaluated.ok) return evaluated;
    const finalSuccesses=(evaluated.roll.successes??0)+Math.max(0,willBonusSuccesses);
    roll={...evaluated.roll,successes:finalSuccesses};
    threshold=finalSuccesses;
    critical=recipe.difficulty-threshold>=3;
  }

  let outputs:Record<string,number>={};
  if(!critical&&threshold>0){
    for(const tier of recipe.outcomes){
      if(tier.min_successes<=threshold){
        const next:Record<string,number>={};
        for(const out of tier.outputs){
          const added=addQuantity(next,out.slug,out.quantity);
          if(!added.ok) return {ok:false,code:400,reason:added.reason};
        }
        outputs=next;
      }
    }
  }

  const hasOutputs=Object.keys(outputs).length>0;
  const lossPolicy:CraftLossPolicy=hasOutputs||recipe.is_recycling
    ?{mode:'all_inputs'}
    :(critical?recipe.consume_on_critical_failure:recipe.consume_on_failure);

  const consumed:Record<string,number>={};
  if(lossPolicy.mode==='all_inputs'){
    for(const [k,v] of Object.entries(inputs)) consumed[k]=v;
  }else if(lossPolicy.mode==='specified'){
    for(const item of lossPolicy.items){
      const added=addQuantity(consumed,item.slug,item.quantity);
      if(!added.ok) return {ok:false,code:400,reason:added.reason};
    }
  }
  for(const [slug,qty] of Object.entries(consumed)){
    if(qty>(inputs[slug]??0)){
      return {ok:false,code:500,reason:'CF failure policy exceeds inputs'};
    }
  }

  return {
    ok:true,
    roll,
    automaticThreshold:mode==='no_roll'?threshold:null,
    critical,
    consumed,
    outputs,
    status:hasOutputs?'succeeded':'failed',
  };
}
