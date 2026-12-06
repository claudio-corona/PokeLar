// Isolated reference candidate, not runtime. Inputs must be resolved and authorized by server.
// Generated and exercised on the actual CF v2.3 fixtures (8cec5f7).
function invariant(ok,msg){if(!ok)throw new Error(msg)}

function resolveCraft(recipe,{successes=null,pool=null,mode="roll",masterConfirmed=false,skill=0}={}){
  const policy=recipe.roll_policy;
  invariant(Number.isInteger(recipe.difficulty)&&recipe.difficulty>=1,"difficulty");
  invariant(Number.isInteger(recipe.time_ut)&&recipe.time_ut>=1,"UT");
  invariant(!recipe.master_review_required||masterConfirmed,"Master confirmation required");
  let tier,critical=false;
  if(mode==="no_roll"){
    invariant(successes===null&&pool===null,"no fictitious roll");
    invariant(policy.mode==="automatic"||(policy.mode==="situational"&&masterConfirmed&&skill>=policy.automatic_min_skill),"no_roll not allowed");
    tier=policy.automatic_outcome_threshold;
  }else{
    invariant(mode==="roll"&&policy.mode!=="automatic","roll policy");
    invariant(Number.isInteger(pool)&&pool>=1&&Number.isInteger(successes)&&successes>=0&&successes<=pool,"invalid roll");
    tier=successes;critical=recipe.difficulty-successes>=3;
  }
  const eligible=recipe.outcomes.filter(o=>o.min_successes<=tier).sort((a,b)=>b.min_successes-a.min_successes);
  const outcome=critical?null:eligible[0];
  const outputs=outcome?.outputs??[];
  invariant(mode!=="no_roll"||(outcome?.min_successes===tier&&outputs.length>0),"invalid automatic outcome");
  return {successes:mode==="no_roll"?null:successes,critical,threshold:outcome?.min_successes??null,outputs,consume:outputs.length?{mode:"all_inputs"}:critical?recipe.consume_on_critical_failure:recipe.consume_on_failure,ut:recipe.time_ut};
}

function effectiveSlots(forage,profile,tier,{enabled=[],excluded=[]}={}){
  invariant(Object.hasOwn(forage.profiles,profile)&&Number.isInteger(tier)&&tier>=1&&tier<=6,"invalid profile/tier");
  invariant(enabled.every(k=>Object.hasOwn(forage.rare_families,k)),"unknown rare family");
  const blocked=new Set([...forage.rare_policy.never_random_slugs,...excluded]);
  const families=Object.entries(forage.rare_families);
  return forage.profiles[profile].tiers[String(tier)].flatMap(row=>{
    if(row.group&&families.some(([key,f])=>f.groups.includes(row.group)&&!enabled.includes(key)))return [];
    const members=(row.group?forage.groups[row.group]:[row.slug]).filter(slug=>!blocked.has(slug)&&!families.some(([key,f])=>f.slugs.includes(slug)&&!enabled.includes(key)));
    return members.length?[{slot:row.d10,quantity:row.quantity,members}]:[];
  });
}

function foragingCandidates(forage,profile,successes,options={},target=null){
  invariant(Number.isInteger(successes)&&successes>=0,"invalid successes");
  if(successes===0)return [];
  const top=Math.min(successes,6);
  if(target===null)return effectiveSlots(forage,profile,top,options);
  invariant(typeof target==="string"&&target.length>0,"invalid target");
  for(let tier=top;tier>=1;tier--){
    const found=effectiveSlots(forage,profile,tier,options).filter(s=>s.members.includes(target));
    if(found.length)return found.map(s=>({...s,members:[target],tier}));
  }
  return [];
}

function runFixtureChecks(recipeDoc,forage,catalogDoc,stations){
  const recipes=recipeDoc.recipes, catalog=new Map(catalogDoc.items.map(x=>[x.slug,x]));
  let checks=0; const ck=(ok,msg)=>{invariant(ok,msg);checks++};
  ck(recipes.length===126&&new Set(recipes.map(r=>r.recipe_id)).size===126,"recipe IDs");
  ck(catalog.size===147&&catalogDoc.items.length===147,"catalog IDs");
  const levelCounts={};let rolled=0,noRoll=0,slotCases=0,targetCases=0,defaultSlots=0,allSlots=0;
  const ref=x=>{ck(catalog.has(x.slug),"missing slug "+x.slug);ck(!Object.hasOwn(x,"quantity")||(Number.isInteger(x.quantity)&&x.quantity>0),"quantity");if(Object.hasOwn(x,"item_id"))ck(x.item_id===catalog.get(x.slug).item_id,"item ID mismatch");};
  const rejects=(fn,msg)=>{let denied=false;try{fn()}catch{denied=true}ck(denied,msg)};
  for(const r of recipes){
    ref(r.main_item);const key=r.station.specialization+":"+r.station.min_level;levelCounts[key]=(levelCounts[key]??0)+1;
    ck(stations.specializations.some(s=>s.key===r.station.specialization)&&r.station.min_level>=0&&r.station.min_level<=3,"station");
    for(const i of r.ingredients){if(i.group){ck(i.allowed_items.length>0&&new Set(i.allowed_items.map(x=>x.slug)).size===i.allowed_items.length,"group");i.allowed_items.forEach(ref);ck(!i.distinct_items||i.quantity<=i.allowed_items.length,"distinct group");}else ref(i);}
    ck(r.outcomes[0].min_successes===0&&!r.outcomes[0].outputs.length&&r.outcomes.every((o,i)=>i===0||o.min_successes>r.outcomes[i-1].min_successes),"thresholds");
    r.outcomes.forEach(o=>o.outputs.forEach(ref));
    for(const loss of [r.consume_on_failure,r.consume_on_critical_failure]){ck(["specified","all_inputs","none"].includes(loss.mode),"loss mode");for(const i of loss.items??[]){ref(i);ck(i.quantity<=r.ingredients.filter(x=>x.slug===i.slug).reduce((n,x)=>n+x.quantity,0),"loss exceeds inputs");}}
    if(r.roll_policy.mode!=="automatic"){for(let s=0;s<=20;s++){const result=resolveCraft(r,{successes:s,pool:20,masterConfirmed:true});rolled++;ck(result.ut===r.time_ut,"UT mismatch");ck(s!==0||result.outputs.length===0,"zero output");ck(!result.critical||!result.outputs.length,"critical output");if(result.outputs.length)ck(result.consume.mode==="all_inputs","product consumes inputs");}}
    if(r.roll_policy.mode!=="required"){const result=resolveCraft(r,{mode:"no_roll",masterConfirmed:true,skill:1});noRoll++;ck(result.successes===null&&result.outputs.length>0,"automatic");}
    if(r.roll_policy.mode==="required")rejects(()=>resolveCraft(r,{mode:"no_roll",masterConfirmed:true,skill:10}),"required no_roll");
    if(r.roll_policy.mode==="situational")rejects(()=>resolveCraft(r,{mode:"no_roll",skill:10}),"situational no approval");
    if(r.master_review_required)rejects(()=>resolveCraft(r,{successes:10,pool:10}),"review");
  }
  ck(Object.keys(levelCounts).length===Object.keys(stations.recipe_counts).length&&Object.entries(levelCounts).every(([k,n])=>stations.recipe_counts[k]===n),"station counts");
  const rare=Object.keys(forage.rare_families),blocked=forage.rare_policy.never_random_slugs;
  ck(Object.keys(forage.profiles).length===13&&Object.keys(forage.biome_defaults).length===14,"profile counts");
  for(const group of Object.values(forage.groups))ck(group.length>0&&new Set(group).size===group.length&&group.every(s=>catalog.has(s)&&!blocked.includes(s)),"group refs");
  for(const [profile,p] of Object.entries(forage.profiles)){
    ck(Object.hasOwn(forage.activity_rules,p.activity),"activity");
    for(let tier=1;tier<=6;tier++){const rows=p.tiers[String(tier)];ck(rows.length===10&&rows.every((r,i)=>r.d10===i+1),"D10 slots");rows.forEach(r=>{if(r.group){ck(Object.hasOwn(forage.groups,r.group)&&r.quantity>0,"group row");}else ref(r);});
      const all=effectiveSlots(forage,profile,tier,{enabled:rare});allSlots+=all.length;
      const defaults=effectiveSlots(forage,profile,tier);defaultSlots+=defaults.length;
      for(let mask=0;mask<2**rare.length;mask++){const enabled=rare.filter((_,i)=>mask&(1<<i));const slots=effectiveSlots(forage,profile,tier,{enabled});slotCases++;
        ck(slots.every(s=>s.members.length>0&&s.members.every(x=>catalog.has(x)&&!blocked.includes(x))),"blocked/unknown loot");
        ck(slots.every(s=>all.some(a=>a.slot===s.slot&&a.quantity===s.quantity)),"original slot");
        for(const s of slots){ck(s.members.every(x=>!Object.entries(forage.rare_families).some(([k,f])=>f.slugs.includes(x)&&!enabled.includes(k))),"rare leak");}
      }
    }
    ck(foragingCandidates(forage,profile,0).length===0,"zero forage");
    for(const slug of catalog.keys()){const candidates=foragingCandidates(forage,profile,6,{},slug);targetCases++;ck(candidates.every(s=>s.members.length===1&&s.members[0]===slug),"target result");if(blocked.includes(slug))ck(!candidates.length,"target nucleus");}
  }
  ck(allSlots===780,"all slots");
  const sample=Object.keys(forage.profiles)[0];const altered=JSON.parse(JSON.stringify(forage));altered.profiles[sample].tiers["1"][0]={d10:1,quantity:1,slug:blocked[0]};ck(!effectiveSlots(altered,sample,1,{enabled:rare}).some(s=>s.members.includes(blocked[0])),"injected nucleus denied");
  for(const [biome,activities] of Object.entries(forage.biome_defaults))for(const [a,p] of Object.entries(activities))ck(forage.profiles[p]?.activity===a,"biome "+biome);
  return {checks,recipes:recipes.length,catalog:catalog.size,rolled,noRoll,slotCases,targetCases,defaultSlots,allSlots,limitations:"Pure decisions/eligible slots only; no RNG, input allocation, authorization, transactions, inventory, UT ledger, DB or runtime; game parameters remain proposals."};
}
export {resolveCraft,effectiveSlots,foragingCandidates,runFixtureChecks};
