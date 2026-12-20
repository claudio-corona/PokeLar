import references from '../database/seeds/activities/CATALOGO_RIFERIMENTI.json' with {type:'json'};
import {fail,membershipSQL,type Member} from './auth.ts';
import {craftingModelSQL,craftingRecipes,craftingSpecializations,editableCraftingFormula,type ItemModel} from './crafting-catalogue.ts';

const seedRefs=new Map(references.items.map(row=>[row.slug,row]));
const specializations:Record<string,string>={crafts:'Artigianato',medicine:'Medicina',technology:'Tecnologia',cooking:'Cucina',chemistry:'Chimica'};
const attributes:Record<string,string>={dexterity:'Destrezza',clever:'Acume',insight:'Intuito'};
const skills:Record<string,string>={crafts:'Artigianato',science:'Scienza',cooking:'Cucina',medicine:'Medicina'};
const revision=(value:unknown):value is string|null=>value===null||typeof value==='string'&&/^[1-9]\d{0,19}$/.test(value);
const activeMaster=`EXISTS(SELECT 1 FROM (${membershipSQL})
  WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;

function fields(value:unknown,keys:string[]){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key)))
    fail(400,'INVALID_CRAFTING_CONFIG','Configurazione non valida.');
  return value as Record<string,unknown>;
}

function bounded(value:unknown,min:number,max:number){
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)fail(400,'INVALID_CRAFTING_VALUE','Valore fuori intervallo.');
  return value;
}

function text(value:unknown,max:number,required=false){
  if(typeof value!=='string'||[...value].length>max||required&&!value.trim())fail(400,'INVALID_CRAFTING_TEXT','Testo ricetta non valido.');
  return value.trim();
}

type Line={slug:string;quantity:number};
type Loss={mode:'none'|'all_inputs'}|{mode:'specified';items:Line[]};
function lines(value:unknown){
  if(!Array.isArray(value)||!value.length||value.length>20)fail(400,'INVALID_CRAFTING_ITEMS','Elenco articoli non valido.');
  const seen=new Set<string>();
  return value.map(value=>{
    const row=fields(value,['slug','quantity']);
    const slug=text(row.slug,128,true);
    if(seen.has(slug))fail(400,'DUPLICATE_CRAFTING_ITEM','Articolo duplicato: '+slug);
    seen.add(slug);
    return {slug,quantity:bounded(row.quantity,1,100)};
  });
}
function loss(value:unknown,inputs:Line[]):Loss{
  const row=fields(value,['mode','items']);
  if(row.mode==='none'||row.mode==='all_inputs')return {mode:row.mode};
  if(row.mode!=='specified')fail(400,'INVALID_CRAFTING_LOSS','Perdita materiali non valida.');
  const items=lines(row.items);
  if(items.some(item=>item.quantity>(inputs.find(input=>input.slug===item.slug)?.quantity??0)))
    fail(400,'INVALID_CRAFTING_LOSS','Il materiale perso deve essere presente tra gli ingredienti.');
  return {mode:'specified',items};
}
function lossText(value:Loss,inputs:(Line&{name:string})[]){
  if(value.mode!=='specified')return value.mode==='none'?'Nessun ingrediente':'Tutti gli ingredienti';
  return value.items.map(item=>item.quantity+' × '+(inputs.find(input=>input.slug===item.slug)?.name??item.slug)).join('; ');
}

async function parseFormula(db:D1Database,campaign:string,value:unknown,level:number){
  const input=fields(value,['specialization','attribute','skill','module','bonus','difficulty','ingredients','tiers','loss','criticalLoss','cooling']);
  const {specialization,attribute,skill,module=null,cooling}=input;
  if(typeof specialization!=='string'||!Object.hasOwn(specializations,specialization)||
    typeof attribute!=='string'||!Object.hasOwn(attributes,attribute)||typeof skill!=='string'||!Object.hasOwn(skills,skill)||
    (module!==null&&module!=='MED'&&module!=='SCAN'&&module!=='REPAIR')||typeof cooling!=='boolean')
    fail(400,'INVALID_CRAFTING_FORMULA','Parametri della prova non validi.');
  const bonus=bounded(input.bonus,0,3),difficulty=bounded(input.difficulty,1,5);
  if((module===null)!==(bonus===0)||level===0&&cooling)fail(400,'INVALID_CRAFTING_FORMULA','Modulo o postazione non validi.');
  const ingredients=lines(input.ingredients);
  if(!Array.isArray(input.tiers)||!input.tiers.length||input.tiers.length>10)
    fail(400,'INVALID_CRAFTING_TIERS','Risultati non validi.');
  let previous=0;
  const tiers=input.tiers.map(value=>{
    const tier=fields(value,['successes','outputs']);
    const min_successes=bounded(tier.successes,difficulty,20);
    if(min_successes<=previous)fail(400,'INVALID_CRAFTING_TIERS','Ordina i risultati per successi crescenti.');
    previous=min_successes;
    return {min_successes,outputs:lines(tier.outputs)};
  });
  const consume_on_failure=loss(input.loss,ingredients),consume_on_critical_failure=loss(input.criticalLoss,ingredients);
  const needed=[...new Set([...ingredients,...tiers.flatMap(tier=>tier.outputs)].map(item=>item.slug))];
  const models=(await db.prepare(`SELECT model.*,a.item bound_item FROM (${craftingModelSQL}) model
    LEFT JOIN activity_materials a ON a.campaign=? AND a.slug=model.slug WHERE model.slug IN (SELECT value FROM json_each(?))`)
    .bind(campaign,JSON.stringify(needed)).all<ItemModel&{bound_item:number|null}>()).results;
  const extra=new Map<string,{slug:string;name:string;category:string|null;item_id:number;recipe_model:true}>();
  const resolved=(items:Line[],output=false)=>items.map(line=>{
    const matches=models.filter(item=>item.slug===line.slug);
    const item=matches[0],ref=seedRefs.get(line.slug);
    if(matches.length!==1||ref&&(ref.name!==item.name||ref.category!==item.category||
      item.item!==(item.bound_item??ref.item_id)))fail(409,'CRAFTING_ITEM_UNAVAILABLE','Articolo non disponibile: '+line.slug);
    if(item.category==='Poké Ball'||item.slug.startsWith('nucleo-di-cattura-')||output&&item.category==='Pietre evolutive')
      fail(409,'CRAFTING_ITEM_PROTECTED','Articolo speciale. Usa la ricetta canonica dedicata.');
    if(!ref)extra.set(line.slug,{slug:item.slug,name:item.name,category:item.category,item_id:item.item,recipe_model:true});
    return {...line,name:item.name,item_id:ref?ref.item_id:item.item};
  });
  const resolvedInputs=resolved(ingredients);
  const outcomes=[{min_successes:0,outputs:[]},...tiers.map(tier=>({...tier,outputs:resolved(tier.outputs,true)}))];
  const {quantity:_,...main_item}=outcomes[1].outputs[0];
  return {models,category:specializations[specialization],formula:{ingredients:resolvedInputs,
    attribute_key:attribute,attribute_name:attributes[attribute],skill_key:skill,skill_name:skills[skill],
    difficulty,module_id:module,module_bonus_dice:bonus,outcomes,consume_on_product:'all_inputs',
    consume_on_failure,consume_on_critical_failure,failure_text:lossText(consume_on_failure,resolvedInputs),
    critical_text:lossText(consume_on_critical_failure,resolvedInputs),main_item,
    station:{specialization,min_level:level,extra_capabilities:cooling?['cooling']:[]},
    roll_policy:{mode:'required'},_recipeRefs:[...extra.values()]}};
}

export async function saveCraftingRecipe(db:D1Database,member:Member,account:string,body:unknown){
  if(member.role!=='master'||member.status!=='active')fail(403,'MASTER_ONLY');
  const input=fields(body,['recipeId','expectedRevision','name','notes','timeUT','visibility','stationLevel','formula']);
  const {recipeId=null,expectedRevision=null,formula=null,visibility}=input;
  if(!revision(expectedRevision)||recipeId!==null&&(typeof recipeId!=='string'||!recipeId||recipeId.length>64)||
    visibility!=='normal'&&visibility!=='hidden')fail(400,'INVALID_CRAFTING_RECIPE');
  const name=text(input.name,160,true),notes=text(input.notes??'',3000),time_ut=bounded(input.timeUT,1,8),level=bounded(input.stationLevel,0,3);
  const c=member.campaignId;
  const current=recipeId===null?null:(await craftingRecipes(db,c)).find(recipe=>recipe.recipe_id===recipeId);
  if(recipeId!==null&&!current)fail(404,'CRAFTING_RECIPE_MISSING','Ricetta non disponibile.');
  if((current?.recipe_revision??null)!==expectedRevision)fail(409,'CRAFTING_RECIPE_STALE','Ricetta modificata. Aggiorna il ricettario.');
  if(!current&&formula===null)fail(400,'INVALID_CRAFTING_FORMULA','Configura la formula della nuova ricetta.');
  if(current&&formula!==null&&!editableCraftingFormula(current))fail(409,'CRAFTING_FORMULA_PROTECTED','Formula speciale protetta.');
  if(current&&formula===null&&level!==current.station.min_level&&
    (level===0||current.category==='Poké Ball'||current.is_recycling||current.master_review_required))
    fail(409,'CRAFTING_STATION_LEVEL_PROTECTED','Livello protetto per questa formula.');
  const parsed=formula===null?null:await parseFormula(db,c,formula,level);
  const id=current?.recipe_id??'CUS-'+crypto.randomUUID().replaceAll('-','').slice(0,20);
  const {recipe_revision:_,formula_editable:__,...existing}=(current??{}) as {recipe_revision?:string;formula_editable?:boolean};
  const recipe={...existing,recipe_id:id,name,notes,time_ut,visibility,is_recycling:current?.is_recycling??false,
    ...(parsed?{...parsed.formula,category:current&&current.station.specialization===parsed.formula.station.specialization?current.category:parsed.category}:
      {station:{...current!.station,min_level:level}})};
  const [changed]=await db.batch([
    db.prepare(`INSERT INTO crafting_recipe_edits(campaign,recipe,revision,data)
      SELECT ?,?,1,? WHERE ${activeMaster}
        AND (SELECT CAST(revision AS TEXT) FROM crafting_recipe_edits WHERE campaign=? AND recipe=?) IS ?
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
          SELECT 1 FROM (${craftingModelSQL}) i
          LEFT JOIN activity_materials a ON a.campaign=? AND a.slug=i.slug
          WHERE i.item=j.value->>'$.item' AND i.slug=j.value->>'$.slug' AND i.name=j.value->>'$.name'
            AND i.category IS j.value->>'$.category' AND a.item IS j.value->>'$.bound_item'))
      ON CONFLICT(campaign,recipe) DO UPDATE SET data=excluded.data,revision=crafting_recipe_edits.revision+1`)
      .bind(c,id,JSON.stringify(recipe),c,account,member.revision,c,id,expectedRevision,JSON.stringify(parsed?.models??[]),c),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(c,account,'crafting.recipe/'+id),
  ]);
  if(!changed.meta.changes)fail(409,'CRAFTING_RECIPE_STALE','Ricetta o catalogo modificati. Aggiorna i dati.');
  return {recipeId:id};
}

export async function saveCraftingStation(db:D1Database,member:Member,account:string,body:unknown){
  if(member.role!=='master'||member.status!=='active')fail(403,'MASTER_ONLY');
  const {entityId,specialization,level,capabilities,enabled,expectedRevision=null}=
    fields(body,['entityId','specialization','level','capabilities','enabled','expectedRevision']);
  if(typeof entityId!=='number'||!Number.isSafeInteger(entityId)||entityId<1||typeof enabled!=='boolean'||!revision(expectedRevision)||
    typeof specialization!=='string'||!craftingSpecializations.some(spec=>spec.key===specialization)||
    !Array.isArray(capabilities)||capabilities.length>1||capabilities.some(capability=>capability!=='cooling'))
    fail(400,'INVALID_CRAFTING_STATION','Postazione non valida.');
  const stationLevel=bounded(level,1,3),c=member.campaignId;
  const [changed]=await db.batch([
    db.prepare(`INSERT INTO crafting_stations(campaign,entity,specialization,level,capabilities,enabled,revision)
      SELECT ?,?,?,?,?,?,1 WHERE ${activeMaster}
        AND EXISTS(SELECT 1 FROM scene_entity_instances e JOIN scene_master_state s USING(campaign),json_each(s.data,'$.pois') p
          WHERE e.campaign=? AND e.entity=? AND e.record->>'$.category' IN ('machine','other')
            AND e.record->>'$.poi_id'=p.value->>'$.id')
        AND (SELECT CAST(revision AS TEXT) FROM crafting_stations WHERE campaign=? AND entity=?) IS ?
      ON CONFLICT(campaign,entity) DO UPDATE SET specialization=excluded.specialization,level=excluded.level,
        capabilities=excluded.capabilities,enabled=excluded.enabled,revision=crafting_stations.revision+1`)
      .bind(c,entityId,specialization,stationLevel,JSON.stringify(capabilities),Number(enabled),c,account,member.revision,
        c,entityId,c,entityId,expectedRevision),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(c,account,'crafting.station/'+entityId),
  ]);
  if(!changed.meta.changes)fail(409,'CRAFTING_STATION_STALE','Postazione modificata o entità incompatibile.');
  return {revision:String(expectedRevision===null?1n:BigInt(expectedRevision)+1n)};
}
