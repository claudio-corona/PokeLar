import recipeSeed from '../database/seeds/activities/RICETTE.json' with {type:'json'};
import stationSeed from '../database/seeds/activities/POSTAZIONI.json' with {type:'json'};
import referenceSeed from '../database/seeds/activities/CATALOGO_RIFERIMENTI.json' with {type:'json'};
import {fail,type Member} from './auth.ts';
import {bag} from './inventory.ts';
import {interactionScene} from './locations.ts';

export type Reference={slug:string;name:string;item_id:number|null;category?:string};
type Ingredient={slug?:string;group?:string;quantity:number;allowed_items?:Reference[];distinct_items?:boolean};
type Output={slug:string;name:string;quantity:number};
export type Recipe={
  recipe_id:string;recipe_revision?:string;name:string;category:string;visibility:string;time_ut:number;
  station:{specialization:string;min_level:number;extra_capabilities:string[]};
  ingredients:Ingredient[];main_item:{slug:string;name:string};outcomes:{min_successes:number;outputs:Output[]}[];
  roll_policy:{mode:string;automatic_min_skill?:number;automatic_outcome_threshold?:number};attribute_key:'insight'|'dexterity'|'clever';skill_key:string;
  difficulty:number;module_bonus_dice:number;is_recycling:boolean;master_review_required?:boolean;module_id:string|null;
  _recipeRefs?:Reference[];
};
export type ItemModel={item:number;slug:string;name:string;category:string|null;description:string;imageUrl:string|null;inventory:string|null};
type StationRow={entity_id:number;specialization:string;station_level:number;capabilities_json:string;enabled:number;revision:number;
  poi_id:number|null;entity_revision:number;category:string;integrity:string|null;power:string|null};
export const craftingSpecializations=stationSeed.specializations;

export async function craftingRecipes(db:D1Database,campaign:string){
  const recipes=new Map((recipeSeed.recipes as Recipe[]).map(recipe=>[recipe.recipe_id,recipe]));
  const {results}=await db.prepare('SELECT recipe,revision,data FROM crafting_recipe_edits WHERE campaign=? ORDER BY recipe')
    .bind(campaign).all<{recipe:string;revision:number;data:string}>();
  for(const entry of results){
    const recipe=JSON.parse(entry.data) as Recipe;
    if(recipe.recipe_id!==entry.recipe)fail(409,'CRAFTING_RECIPE_STALE','Ricetta da riconciliare.');
    recipes.set(entry.recipe,{...recipe,recipe_revision:String(entry.revision)});
  }
  return [...recipes.values()];
}

export const craftingModelSQL=`SELECT r.item,r.slug,i.name,i.category,r.description,r.image_url imageUrl,i.inventory
  FROM crafting_item_refs r JOIN scene_loot_catalog i USING(item)
  UNION ALL
  SELECT a.item,a.slug,i.name,i.category,'',NULL,i.inventory
  FROM activity_material_candidates a JOIN scene_loot_catalog i USING(item)
  WHERE NOT EXISTS(SELECT 1 FROM crafting_item_refs r WHERE r.item=a.item)`;

export function editableCraftingFormula(recipe:Recipe){
  return !recipe.is_recycling&&!recipe.master_review_required&&recipe.category!=='Poké Ball'&&
    recipe.roll_policy.mode==='required'&&!recipe.ingredients.some(group=>group.group!==undefined);
}

export async function masterCraftingRecipes(db:D1Database,member:Member){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const [recipes,models]=await Promise.all([craftingRecipes(db,member.campaignId),
    db.prepare(craftingModelSQL+' ORDER BY name,item').all<ItemModel>()]);
  return {editable:member.status==='active',recipes:recipes.map(({_recipeRefs,...recipe})=>({...recipe,
    formula_editable:editableCraftingFormula(recipe)})),
    items:models.results.map(({slug,name,category,description,imageUrl})=>({slug,name,category,description,imageUrl})),
    specializations:craftingSpecializations};
}

export async function masterCraftingStations(db:D1Database,campaign:string){
  const [entities,stations]=await Promise.all([
    db.prepare(`SELECT e.entity id,p.value->>'$.name' name,p.value->>'$.location_id' location_id
      FROM scene_entity_instances e JOIN scene_master_state s USING(campaign),json_each(s.data,'$.pois') p
      WHERE e.campaign=? AND e.record->>'$.category' IN ('machine','other') AND e.record->>'$.poi_id'=p.value->>'$.id'
      ORDER BY e.entity`).bind(campaign).all(),
    db.prepare(`SELECT entity entity_id,specialization,level station_level,capabilities capabilities_json,enabled,revision
      FROM crafting_stations WHERE campaign=? ORDER BY entity`).bind(campaign).all()
  ]);
  return {entities:entities.results,stations:stations.results,specializations:craftingSpecializations};
}

export function craftingReferences(recipes:Recipe[]){
  const refs=new Map<string,Reference>(referenceSeed.items.map(row=>[row.slug,row]));
  for(const recipe of recipes)for(const ref of recipe._recipeRefs??[])if(!refs.has(ref.slug))refs.set(ref.slug,ref);
  return refs;
}

export async function playerCraftingCatalogue(db:D1Database,member:Member,location:number){
  const [allRecipes,scene]=await Promise.all([craftingRecipes(db,member.campaignId),interactionScene(db,member)]);
  const visibleRecipes=allRecipes.filter(recipe=>recipe.visibility==='normal');
  const refs=craftingReferences(visibleRecipes);
  const needed=new Set<string>();
  const recipes=visibleRecipes.map(recipe=>{
    for(const entry of recipe.ingredients){
      if(entry.slug)needed.add(entry.slug);
      for(const ref of entry.allowed_items??[])needed.add(ref.slug);
    }
    for(const tier of recipe.outcomes)for(const output of tier.outputs)needed.add(output.slug);
    if(recipe.main_item?.slug)needed.add(recipe.main_item.slug);
    return {id:recipe.recipe_id,name:recipe.name,category:recipe.category,costUT:recipe.time_ut,station:recipe.station,
      ingredients:recipe.ingredients,module:recipe.module_id,mode:recipe.roll_policy.mode==='automatic'?'no_roll':'digital',
      masterReview:!!recipe.master_review_required||recipe.category==='Poké Ball',situational:recipe.roll_policy.mode==='situational'};
  });
  const specializations=craftingSpecializations.filter(spec=>spec.portable_level_1_item);
  for(const spec of specializations)needed.add(spec.portable_level_1_item!);
  const [{items,eligible,counts},stations]=await Promise.all([
    craftingStock(db,member,refs,needed),craftingSceneStations(db,member.campaignId,scene?.context.location===location?scene:null)
  ]);
  const availableByStation:Record<string,Record<string,number>>={free:counts};
  for(const station of stations)availableByStation['entity:'+station.id]=counts;
  const stationItems:Record<string,{itemSlug:string}>={};
  const portable=specializations.flatMap(spec=>{
    const slug=spec.portable_level_1_item!;
    return (eligible.get(slug)??[]).map(item=>{
      const key='portable:'+item.dbId;
      availableByStation[key]={...counts,[slug]:counts[slug]-item.quantity};
      stationItems[key]={itemSlug:slug};
      return {kind:'portable',id:item.dbId,name:item.name,specialization:spec.key,level:1,capabilities:[]};
    });
  });
  const presentation=Object.fromEntries(visibleRecipes.map(recipe=>{
    const outcomes=new Map<string,Output[]>();
    for(const tier of recipe.outcomes)if(tier.outputs.length){
      const outputs=tier.outputs.map(({slug,name,quantity})=>({slug,name,quantity}));
      outcomes.set(JSON.stringify(outputs),outputs);
    }
    return [recipe.recipe_id,{mainSlug:recipe.main_item?.slug??null,outputs:[...outcomes.values()]}];
  }));
  return {recipes,stations,portable,
    craftingItems:[...needed].flatMap(slug=>refs.has(slug)?[{slug,name:refs.get(slug)!.name}]:[]),
    craftingPresentation:{items:Object.fromEntries([...items].map(([slug,model])=>[slug,
      {name:model.name,description:model.description,imageUrl:model.imageUrl}])),
    recipes:presentation,stations:stationItems,availableByStation}};
}


export async function craftingStock(db:D1Database,member:Member,refs:Map<string,Reference>,needed:Set<string>){
  const campaign=member.campaignId,trainer=member.trainerId!;
  const [inventory,metadata]=await Promise.all([
    bag(db,campaign,trainer).catch(error=>{
      if(error instanceof Response&&error.status===404)return null;
      throw error;
    }),
    db.prepare(`SELECT g.device,(SELECT json_group_array(item) FROM held_catalog
      WHERE campaign=? AND metadata->>'$.kind'='megaStone') mega FROM trainers t
      LEFT JOIN team_settings g ON g.campaign=t.campaign AND g.trainer=t.id WHERE t.campaign=? AND t.id=?`)
      .bind(campaign,campaign,trainer).first<{device:number|null;mega:string}>()
  ]);
  const models=await db.prepare(`SELECT model.*,a.item bound_item FROM (${craftingModelSQL}) model
    LEFT JOIN activity_materials a ON a.campaign=? AND a.slug=model.slug
    WHERE model.slug IN (SELECT value FROM json_each(?))`)
    .bind(campaign,JSON.stringify([...needed])).all<ItemModel&{bound_item:number|null}>();
  const items=new Map<string,ItemModel>();
  for(const model of models.results){
    const ref=refs.get(model.slug);
    if(ref?.name===model.name&&(!ref.category||ref.category===model.category)&&
      model.item===(model.bound_item??ref.item_id))items.set(model.slug,model);
  }
  const mega=new Set<number>(JSON.parse(metadata?.mega??'[]'));
  const eligible=new Map<string,NonNullable<typeof inventory>['items']>();
  const counts:Record<string,number>={};
  for(const [slug,model] of items){
    const maxUses=(JSON.parse(model.inventory??'{}') as {maxUses?:number}).maxUses??null;
    const entries=(inventory?.items??[]).filter(item=>item.itemId===model.item&&item.quantity>0&&
      item.availableQuantity===item.quantity&&!item.usedCount&&!item.units.length&&item.maxUses===maxUses&&
      item.dbId!==metadata?.device&&!mega.has(model.item));
    eligible.set(slug,entries);
    counts[slug]=entries.reduce((total,row)=>total+row.quantity,0);
  }
  return {inventory,items,eligible,counts,metadata};
}

export async function craftingSceneStations(db:D1Database,campaign:string,scene:Awaited<ReturnType<typeof interactionScene>>){
  const pois=new Map(scene?scene.pois.flatMap(poi=>poi.entity?[[poi.entity.id,poi]] as const:[]):[]);
  const candidates=pois.size?(await db.prepare(`SELECT s.entity entity_id,s.specialization,s.level station_level,
    s.capabilities capabilities_json,s.enabled,s.revision,e.record->>'$.poi_id' poi_id,e.record->>'$.revision' entity_revision,
    e.record->>'$.category' category,e.record->>'$.state.integrity' integrity,e.record->>'$.state.power' power
    FROM crafting_stations s JOIN scene_entity_instances e USING(campaign,entity)
    JOIN scene_master_state m USING(campaign)
    WHERE s.campaign=? AND m.data=? AND s.enabled=1 AND s.entity IN (SELECT value FROM json_each(?))`)
    .bind(campaign,scene?.context.snapshot??null,JSON.stringify([...pois.keys()])).all<StationRow>()).results:[];
  const stations=candidates.flatMap(row=>{
    const poi=pois.get(row.entity_id);
    if(!poi||poi.id!==row.poi_id||
      row.integrity!=='intact'||(row.category==='machine'?row.power!=='on':row.category!=='other'))return [];
    return [{kind:'entity',id:row.entity_id,name:poi.name,specialization:row.specialization,level:row.station_level,
      revision:String(row.revision),entityRevision:String(row.entity_revision),capabilities:JSON.parse(row.capabilities_json)}];
  });
  return stations;
}
