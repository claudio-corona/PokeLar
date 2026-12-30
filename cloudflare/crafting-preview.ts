import {trainerSkillEntries} from '../src/data/pokeroleSkills.ts';
import {activityDay} from './activity-day.ts';
import {fail,hash,type Member} from './auth.ts';
import {evaluateCraftRoll} from './battle-craft-rules.ts';
import {craftingRecipes,craftingReferences,craftingSceneStations,craftingSpecializations,craftingStock,type Recipe} from './crafting-catalogue.ts';
import {equippedModuleLevel,type Module} from './devices.ts';
import {profileColumns,profileJoins,trainerRollSheet,type RollProfile} from './entity-rolls.ts';
import {foragingSupport} from './foraging-preview.ts';
import {interactionScene,trainerInBattle} from './locations.ts';

const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const integer=(value:unknown,min:number,max:number):value is number=>
  typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
const revision=(value:unknown):value is string=>typeof value==='string'&&/^(0|[1-9]\d{0,19})$/.test(value);

function craftingInputs(recipe:Recipe,groups:Record<string,unknown>){
  const total=new Map<string,number>(),used=new Set<string>();
  const normalizedGroups:Record<string,Record<string,number>>={};
  const add=(slug:string,quantity:number)=>total.set(slug,(total.get(slug)??0)+quantity);
  for(const [index,entry] of recipe.ingredients.entries()){
    if(!entry.group){
      if(!entry.slug)fail(409,'CRAFTING_RECIPE_STALE');
      add(entry.slug,entry.quantity);
      continue;
    }
    const selected=groups[String(index)];
    if(!record(selected))fail(400,'INVALID_CRAFTING_INGREDIENTS','Seleziona gli ingredienti del gruppo.');
    const allowed=new Set(entry.allowed_items?.map(item=>item.slug));
    const groupCopy:Record<string,number>={};
    let count=0;
    for(const [slug,amount] of Object.entries(selected).sort(([a],[b])=>a<b?-1:Number(a>b))){
      if(!allowed.has(slug)||!integer(amount,1,entry.distinct_items?1:entry.quantity))
        fail(400,'INVALID_CRAFTING_INGREDIENTS','Ingrediente del gruppo non valido.');
      count+=amount;
      add(slug,amount);
      groupCopy[slug]=amount;
    }
    if(count!==entry.quantity)fail(400,'INVALID_CRAFTING_INGREDIENTS','Quantità del gruppo non valida.');
    used.add(String(index));
    normalizedGroups[String(index)]=groupCopy;
  }
  if(Object.keys(groups).some(index=>!used.has(index)))fail(400,'INVALID_CRAFTING_INGREDIENTS','Gruppo non previsto.');
  return {
    inputs:Object.fromEntries([...total.entries()].sort(([a],[b])=>a<b?-1:Number(a>b))),
    normalizedGroups,
  };
}

type Sheet=RollProfile&{roster_revision:number;modules:string|null;powered:number;suspended:number};

export async function prepareCrafting(db:D1Database,member:Member,account:string,input:unknown,review=false){
  if(member.role!=='trainer'||member.status!=='active'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  if(!record(input)||Object.keys(input).some(key=>!['day','windowRevision','budgetRevision','positionRevision','mode','module',
    'pushFate','recipeId','groups','station','support','evidence'].includes(key)))fail(400,'INVALID_CRAFTING_REQUEST');
  const {campaignId,trainerId}=member;
  const {day,windowRevision,budgetRevision,positionRevision,mode,recipeId,groups={},station=null,module=null,
    pushFate=false,support=null,evidence=null}=input;
  const allowedMode=mode==='digital'||mode==='no_roll'||review&&(mode==='manual'||mode==='successes');
  if(!integer(day,0,2147483647)||!integer(positionRevision,0,2147483647)||!revision(windowRevision)||!revision(budgetRevision)||
    !allowedMode||typeof recipeId!=='string'||recipeId.length>64||
    (!record(groups)&&!(Array.isArray(groups)&&groups.length===0))||(station!==null&&!record(station))||
    (module!==null&&module!=='MED'&&module!=='SCAN'&&module!=='REPAIR')||typeof pushFate!=='boolean')fail(400,'INVALID_CRAFTING_REQUEST');
  if((mode==='digital'||mode==='no_roll')&&evidence!==null)fail(400,'INVALID_CRAFTING_EVIDENCE','Esito non previsto per questa modalità.');

  const [recipes,context,scene,sheet]=await Promise.all([
    craftingRecipes(db,campaignId),activityDay(db,member),interactionScene(db,member),
    db.prepare(`SELECT ${profileColumns},r.revision roster_revision,r.state->'$.modules' modules,t.powered,
      ${trainerInBattle} suspended FROM roster r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
      ${profileJoins} WHERE r.campaign=? AND r.trainer=? AND t.trainerType='PG'`)
      .bind(campaignId,trainerId,campaignId,trainerId).first<Sheet>()
  ]);
  const recipe=recipes.find(row=>row.recipe_id===recipeId&&row.visibility==='normal');
  if(!recipe)fail(404,'CRAFTING_RECIPE_MISSING','Ricetta non disponibile.');
  if(!review&&(recipe.master_review_required||recipe.category==='Poké Ball'))
    fail(403,'CRAFTING_REVIEW_REQUIRED','Serve una specifica autorizzazione del Master.');
  const policyMode=recipe.roll_policy.mode;
  if(policyMode==='automatic'){
    if(mode!=='no_roll')fail(403,'CRAFTING_MODE_NOT_ALLOWED','Modalità di prova non autorizzata.');
  }else if(policyMode==='situational'){
    if(mode==='no_roll'&&!review)fail(403,'CRAFTING_MODE_NOT_ALLOWED','Modalità di prova non autorizzata.');
  }else{
    if(mode==='no_roll')fail(403,'CRAFTING_MODE_NOT_ALLOWED','Modalità di prova non autorizzata.');
  }
  if(mode==='no_roll'&&pushFate)fail(403,'CRAFTING_MODE_NOT_ALLOWED','Modalità di prova non autorizzata.');
  if(!sheet||!scene||scene.context.revision!==positionRevision||sheet.suspended)
    fail(409,'CRAFTING_CONTEXT_STALE','Posizione modificata o attività sospese.');
  if(!('budget' in context)||!context.available)fail(403,'CRAFTING_WINDOW_CLOSED','Finestra attività chiusa.');
  if(day!==context.day||windowRevision!==context.window?.revision||budgetRevision!==context.budget?.revision)
    fail(409,'CRAFTING_CONTEXT_STALE','Giorno o budget modificati. Aggiorna il catalogo.');
  if(recipe.time_ut>(context.budget?.remainingUT??0))fail(409,'CRAFTING_INSUFFICIENT_UT','UT insufficienti.');

  let pokemon:{id:number;name:string}|null=null;
  let supportMode:'die'|'requirement'|null=null;
  let substitution:'cooling'|null=null;
  if(support!==null){
    if(!review||!record(support)||!integer(support.pokemonId,1,Number.MAX_SAFE_INTEGER))
      fail(403,'CRAFTING_SUPPORT_NOT_ALLOWED','Supporto Pokémon da autorizzare.');
    if(support.mode==='die'&&Object.keys(support).length===2){
      if(mode==='no_roll')fail(400,'INVALID_CRAFTING_SUPPORT','Nessuna prova a cui aggiungere un dado.');
      supportMode='die';
    }else if(support.mode==='requirement'&&Object.keys(support).length===3&&support.requirementKey==='cooling'){
      if(recipe.recipe_id!=='CUC-011')fail(403,'CRAFTING_SUPPORT_NOT_ALLOWED','Sostituzione non autorizzata per questa ricetta.');
      supportMode='requirement';
      substitution='cooling';
    }else{
      fail(403,'CRAFTING_SUPPORT_NOT_ALLOWED','Supporto Pokémon non valido.');
    }
    pokemon=(await foragingSupport(db,member)).find(entry=>entry.id===support.pokemonId)??null;
    if(!pokemon)fail(409,'CRAFTING_SUPPORT_UNAVAILABLE','Pokémon di supporto non disponibile.');
  }

  const {inputs,normalizedGroups}=craftingInputs(recipe,Array.isArray(groups)?{}:groups);
  const needed=new Set([...Object.keys(inputs),...recipe.outcomes.flatMap(tier=>tier.outputs.map(item=>item.slug))]);
  const spec=craftingSpecializations.find(row=>row.key===recipe.station.specialization);
  const kit=spec?.portable_level_1_item;
  if(station?.kind==='portable'&&kit)needed.add(kit);
  const stock=await craftingStock(db,member,craftingReferences([recipe]),needed);
  if(!stock.inventory||[...needed].some(slug=>!stock.items.has(slug)))
    fail(409,'CRAFTING_MATERIAL_MISSING','Materiali da associare o verificare nel catalogo.');
  const required=recipe.station;
  const needsStation=required.min_level>0||required.extra_capabilities.length>0;
  let excluded:number|null=null;
  let stationSnapshot:unknown=null;
  if(needsStation){
    if(!station||!integer(station.id,1,Number.MAX_SAFE_INTEGER))
      fail(409,'CRAFTING_STATION_MISSING','Postazione non disponibile.');
    if(station.kind==='entity'){
      if(!revision(station.revision)||!revision(station.entityRevision)||Object.keys(station).length!==4)
        fail(400,'INVALID_CRAFTING_STATION');
      const available=await craftingSceneStations(db,campaignId,scene);
      const selected=available.find(row=>row.id===station.id&&row.revision===station.revision&&row.entityRevision===station.entityRevision);
      const capabilities=selected?(substitution?[...selected.capabilities,substitution]:selected.capabilities):[];
      if(!selected||selected.specialization!==required.specialization||selected.level<required.min_level||
        required.extra_capabilities.some(capability=>!capabilities.includes(capability)))
        fail(409,'CRAFTING_STATION_MISSING','Postazione o capacità non disponibile.');
      stationSnapshot={...selected,capabilities};
    }else if(station.kind==='portable'){
      const capabilities:string[]=substitution?[substitution]:[];
      if(Object.keys(station).length!==2||!kit||required.min_level>1||
        required.extra_capabilities.some(capability=>!capabilities.includes(capability))||
        !stock.eligible.get(kit)?.some(item=>item.dbId===station.id))
        fail(409,'CRAFTING_PORTABLE_MISSING','Kit portatile non disponibile.');
      excluded=station.id;
      stationSnapshot={kind:'portable',id:station.id,capabilities};
    }else fail(400,'INVALID_CRAFTING_STATION');
  }else if(station!==null||substitution!==null){
    fail(400,'INVALID_CRAFTING_STATION');
  }

  const allocation=[];
  for(const [slug,quantity] of Object.entries(inputs)){
    let remaining=quantity;
    for(const item of stock.eligible.get(slug)??[]){
      if(item.dbId===excluded)continue;
      const used=Math.min(remaining,item.quantity);
      allocation.push({slug,id:item.dbId,quantity:used});
      remaining-=used;
      if(!remaining)break;
    }
    if(remaining)fail(409,'CRAFTING_INGREDIENTS_MISSING','Ingredienti integri insufficienti.');
  }

  const profile=trainerRollSheet(sheet,trainerId);
  if(!profile)fail(409,'CRAFTING_SHEET_MISSING','Scheda allenatore non disponibile.');
  const attributeValue=recipe.attribute_key==='clever'?profile.socialStats?.clever??0:profile.stats?.[recipe.attribute_key]??0;
  const skillValue=trainerSkillEntries(profile).find(row=>row.key===recipe.skill_key)?.value??0;
  if(![attributeValue,skillValue].every(value=>integer(value,0,100)))fail(409,'CRAFTING_SHEET_INVALID','Scheda da riconciliare.');
  if(mode==='no_roll'&&policyMode==='situational'&&skillValue<(recipe.roll_policy.automatic_min_skill??1))
    fail(409,'CRAFTING_SKILL_INSUFFICIENT','Skill insufficiente per prova automatica.');
  if(module&&(mode==='no_roll'||module!==recipe.module_id))fail(403,'CRAFTING_MODULE_NOT_ALLOWED','Modulo non pertinente.');
  if(module&&(!sheet.powered||!equippedModuleLevel(JSON.parse(sheet.modules??'[]') as Module[],module)))
    fail(409,'CRAFTING_MODULE_NOT_EQUIPPED','Modulo non equipaggiato o PokéLar spento.');
  const moduleBonus=module?recipe.module_bonus_dice:0;
  const pokemonBonus=supportMode==='die'?1:0;
  const pool=mode==='no_roll'?null:attributeValue+skillValue+moduleBonus+pokemonBonus;
  if((mode==='manual'||mode==='successes')&&!evaluateCraftRoll(pool!,mode,evidence).ok)
    fail(400,'INVALID_CRAFTING_EVIDENCE','Dadi o successi dichiarati non validi.');
  const vitals=JSON.parse(sheet.vitals) as {hpCurrent:number;willCurrent:number};
  if(pushFate&&(!pool||!(vitals.hpCurrent>0)||!(vitals.willCurrent>0)))
    fail(409,'CRAFTING_WILL_UNAVAILABLE','Pushing Fate non disponibile per questa prova.');
  const breakdown={attribute:recipe.attribute_key,skill:recipe.skill_key,attributeValue,skillValue,module,moduleBonus,pokemonBonus};
  const command={
    recipeId,
    day,
    windowRevision,
    budgetRevision,
    positionRevision,
    mode,
    module,
    pushFate,
    station,
    ...(Object.keys(normalizedGroups).length?{groups:normalizedGroups}:{}),
    ...(pokemon&&supportMode?{support:{pokemonId:pokemon.id,mode:supportMode,...(substitution?{requirementKey:substitution}:{})}}:{}),
    ...(evidence!==null?{evidence:evidence as number|number[]}:{}),
  };
  const token=await hash(JSON.stringify([campaignId,trainerId,account,member.revision,command,recipe,inputs,allocation,
    scene.context,stationSnapshot,sheet,stock.inventory.token,[...stock.items.entries()],pokemon?.id??null,substitution]));
  const summary={kind:'crafting' as const,costUT:recipe.time_ut,mode,pool,difficulty:recipe.difficulty,breakdown,inputs,token};
  return {summary,recipe,command,allocation,stock,scene:scene.context,sheet,stationSnapshot,pokemon,supportMode,substitution};
}
