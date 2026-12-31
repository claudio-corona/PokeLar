import {itemIcon} from './archive.ts';
import {Hono,type Context} from 'hono';
import {fail,membershipSQL,type Member} from './auth.ts';
import {ok,type ApiEnv} from './http.ts';
import {slugText,itemMedicine,itemActionCategory,doseMedicineFromProfile} from './battle-medicine-rules.ts';
import {platformItem} from './platform-items.ts';
import {progressionRankIndex} from './battle-progression-helpers.ts';

const masterGuard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;
const stale=()=>fail(409,'CATALOG_CHANGED','Catalogo modificato. Aggiorna e riprova.');
const invalidJson=()=>fail(400,'INVALID_JSON','Payload JSON non valido.');

type Ctx=Context<ApiEnv>;

async function parseBody(c:Ctx):Promise<Record<string,unknown>>{
  const text=await c.req.text().catch(()=>null);
  if(text===null||!text.trim())return {};
  let body:unknown=null;
  try{body=JSON.parse(text);}catch{invalidJson();}
  if(typeof body!=='object'||body===null||Array.isArray(body))return {};
  return body as Record<string,unknown>;
}

function parseId(raw:string|null|undefined):number{
  if(!raw||!/^\d+$/.test(raw))return 0;
  const n=Number(raw);
  return Number.isSafeInteger(n)&&n>0?n:0;
}

function parseNumericId(value:unknown):number|null{
  const n=typeof value==='number'?value:typeof value==='string'&&/^\d+$/.test(value)?Number(value):NaN;
  if(!Number.isFinite(n))return null;
  const t=Math.trunc(n);
  return t>0&&Number.isSafeInteger(t)?t:null;
}

// Species POST
export async function speciesPost(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
  const name=typeof body.name==='string'?body.name.trim():'';
  if(!name)fail(400,'INVALID_NAME','Nome specie obbligatorio.');
  
  let id=parseNumericId(body.id)??0;
  if(id<=0){
    const max=await db.prepare('SELECT max(id) v FROM species').first<{v:number}>();
    id=Math.max(1026,(max?.v??1000)+1);
  }
  
  const dexNum=typeof body.dexNumber==='string'&&body.dexNumber.trim()?body.dexNumber.trim():'#'+String(id).padStart(3,'0');
  const formKeyRow=await db.prepare('SELECT form_key FROM battle_form_keys WHERE species=?').bind(id).first<{form_key:string}>();
  const formKey=formKeyRow?.form_key??(typeof body.formName==='string'&&body.formName.trim()?'manual-'+id:'');
  const base=formKey===''?1:0;
  const gen=Math.max(1,Math.trunc(Number(body.gen??1))||1);
  const types=Array.isArray(body.types)?body.types:['Normale'];
  const baseHp=body.baseHp!==undefined&&body.baseHp!==null&&body.baseHp!==''?Math.trunc(Number(body.baseHp)||0):4;
  const spriteUrl=body.spriteUrl!=null&&body.spriteUrl!==''?String(body.spriteUrl):null;
  const isCustom=body.isCustom?1:0;
  const evolution=body.evolution&&typeof body.evolution==='object'&&!Array.isArray(body.evolution)?body.evolution as Record<string,unknown>:null;
  const stage=evolution&&[1,2,3].includes(Number(evolution.stage))?Number(evolution.stage):null;
  
  const profile={
    id,dexNumber:dexNum,name,
    formName:typeof body.formName==='string'?body.formName:null,
    catalogName:typeof body.catalogName==='string'?body.catalogName:null,
    gen,types,baseHp,
    baseStats:Array.isArray(body.baseStats)?body.baseStats:[],
    attrLimits:Array.isArray(body.attrLimits)?body.attrLimits:[],
    socialBase:Array.isArray(body.socialBase)?body.socialBase:[],
    abilities:Array.isArray(body.abilities)?body.abilities:[],
    learnset:Array.isArray(body.learnset)?body.learnset:[],
    evolution,
    isCustom,
    notes:typeof body.notes==='string'?body.notes:null,
    heightM:typeof body.heightM==='number'?body.heightM:null,
    weightKg:typeof body.weightKg==='number'?body.weightKg:null,
    categoryIt:typeof body.categoryIt==='string'?body.categoryIt:null,
    pokedexDescriptionIt:typeof body.pokedexDescriptionIt==='string'?body.pokedexDescriptionIt:null,
    pokedexDescriptionSource:typeof body.pokedexDescriptionSource==='string'?body.pokedexDescriptionSource:null,
    cryAudioUrl:typeof body.cryAudioUrl==='string'?body.cryAudioUrl:null,
    spriteUrl
  };
  
  // Learnset pipeline (pokelar_learnset parity, includeUnranked=true)
  const groups=Array.isArray(body.learnset)?body.learnset:(body.learnset&&typeof body.learnset==='object'&&!Array.isArray(body.learnset)?Object.values(body.learnset as Record<string,unknown>):[]);
  const entriesMap=new Map<string,{name:string;rank:number|null}>();
  for(const group of groups){
    const g=typeof group==='string'?{moves:[group]}:group&&typeof group==='object'?group as Record<string,unknown>:null;
    if(!g)continue;
    const rank=typeof g.rank==='string'?progressionRankIndex(g.rank):null;
    const moves=Array.isArray(g.moves)?g.moves:[];
    for(const moveName of moves){
      if(typeof moveName!=='string'||!moveName.trim())continue;
      const key=slugText(moveName);
      const existing=entriesMap.get(key);
      if(!existing||(rank!==null&&(existing.rank===null||rank<existing.rank)))
        entriesMap.set(key,{name:moveName,rank});
    }
  }
  
  const entries:(number|null)[][]=[];
  for(const{name,rank}of entriesMap.values()){
    const move=await db.prepare(`SELECT id FROM battle_move_catalog WHERE record->>'$.name_en'=? COLLATE NOCASE OR record->>'$.name_it'=? COLLATE NOCASE OR record->>'$.slug'=? COLLATE NOCASE ORDER BY id LIMIT 1`)
      .bind(name,name,slugText(name)).first<{id:number}>();
    if(move)entries.push([move.id,rank]);
  }
  
  const writes=[
    db.prepare(`INSERT INTO species(id,dex,name,catalog,form,base,gen) SELECT ?,?,?,?,?,?,? WHERE ${masterGuard}
      ON CONFLICT(id) DO UPDATE SET dex=excluded.dex,name=excluded.name,catalog=excluded.catalog,form=excluded.form,base=excluded.base,gen=excluded.gen`)
      .bind(id,dexNum,name,profile.catalogName,profile.formName,base,gen,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO battle_form_keys(species,form_key) SELECT ?,? WHERE ${masterGuard}
      ON CONFLICT(species) DO UPDATE SET form_key=excluded.form_key`)
      .bind(id,formKey,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO battle_species(species,custom,stage) SELECT ?,?,? WHERE ${masterGuard}
      ON CONFLICT(species) DO UPDATE SET custom=excluded.custom,stage=excluded.stage`)
      .bind(id,isCustom,stage,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO catalog_metadata(kind,id,record) SELECT 'species',?,json_object('name',?,'category_it',?,'pokedex_description_it',?,'pokedex_description_source',?,'notes',?) WHERE ${masterGuard}
      ON CONFLICT(kind,id) DO UPDATE SET record=json_patch(catalog_metadata.record,excluded.record)`)
      .bind(id,name,profile.categoryIt,profile.pokedexDescriptionIt,profile.pokedexDescriptionSource,profile.notes,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO dex_species(species,profile) SELECT ?,? WHERE ${masterGuard}
      ON CONFLICT(species) DO UPDATE SET profile=json_patch(dex_species.profile,excluded.profile)`)
      .bind(id,JSON.stringify(profile),m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO species_moves(species,entries) SELECT ?,? WHERE ${masterGuard}
      ON CONFLICT(species) DO UPDATE SET entries=excluded.entries`)
      .bind(id,JSON.stringify(entries),m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'save_species/'+id,m.campaignId,account,m.revision)
  ];
  
  const[result]=await db.batch(writes);
  if(!result.meta.changes)stale();
  return ok({id});
}

// Natures POST
export async function naturesPost(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
  const it=typeof body.name==='string'?body.name.trim():'';
  const en=typeof body.nameEn==='string'?body.nameEn.trim():'';
  if(!it||!en||[...it].length>80||[...en].length>80)fail(400,'INVALID_NATURE','Inserisci entrambi i nomi della natura (massimo 80 caratteri).');
  
  let id=parseNumericId(body.id)??0;
  const record={name:it,name_en:en,temperament:typeof body.temperament==='string'?body.temperament:'',description:typeof body.description==='string'?body.description:''};
  
  if(id>0){
    const existing=await db.prepare('SELECT id,record FROM catalog_metadata WHERE kind=? AND id=?').bind('natures',id).first<{id:number;record:string}>();
    if(!existing)fail(404,'NATURE_NOT_FOUND','Natura non trovata.');
    const old=JSON.parse(existing.record) as Record<string,unknown>;
    const oldEn=typeof old.name_en==='string'?old.name_en:null;
    // Imported natures carry no name_en and the pool holds their own name, so check
    // other records only. Known old name_en: pool check unless it is unchanged.
    let taken=false;
    if(oldEn===null)taken=Boolean(await db.prepare(`SELECT 1 FROM catalog_metadata WHERE kind='natures' AND id<>? AND record->>'$.name_en'=? COLLATE NOCASE`).bind(id,en).first());
    else if(en!==oldEn)taken=Boolean(await db.prepare('SELECT 1 FROM pokemon_natures WHERE name=? COLLATE NOCASE').bind(en).first());
    if(taken)fail(409,'NATURE_NAME_TAKEN','Il nome inglese è già utilizzato da una natura.');
    const writes=[
      db.prepare(`UPDATE catalog_metadata SET record=? WHERE kind='natures' AND id=? AND ${masterGuard}`)
        .bind(JSON.stringify(record),id,m.campaignId,account,m.revision)
    ];
    if(en!==oldEn){
      writes.push(
        db.prepare(`INSERT OR IGNORE INTO pokemon_natures(name) SELECT ? WHERE ${masterGuard}`)
          .bind(en,m.campaignId,account,m.revision),
        db.prepare(`DELETE FROM pokemon_natures WHERE name=? AND NOT EXISTS(SELECT 1 FROM catalog_metadata m WHERE m.kind='natures' AND m.id<>? AND m.record->>'$.name_en'=? COLLATE NOCASE) AND ${masterGuard}`)
          .bind(oldEn,id,oldEn,m.campaignId,account,m.revision)
      );
    }
    writes.push(db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'save_nature/'+id,m.campaignId,account,m.revision));
    const[result]=await db.batch(writes);
    if(!result.meta.changes)stale();
    return ok({id});
  }else{
    const dup=await db.prepare('SELECT 1 FROM pokemon_natures WHERE name=? COLLATE NOCASE').bind(en).first();
    if(dup)fail(409,'NATURE_NAME_TAKEN','Il nome inglese è già utilizzato da una natura.');
    const max=await db.prepare('SELECT max(id) v FROM catalog_metadata WHERE kind=?').bind('natures').first<{v:number}>();
    id=(max?.v??0)+1;
    const writes=[
      db.prepare(`INSERT INTO catalog_metadata(kind,id,record) SELECT 'natures',?,? WHERE ${masterGuard} AND NOT EXISTS(SELECT 1 FROM catalog_metadata WHERE kind='natures' AND id=?)`)
        .bind(id,JSON.stringify(record),m.campaignId,account,m.revision,id),
      db.prepare(`INSERT OR IGNORE INTO pokemon_natures(name) SELECT ? WHERE ${masterGuard}`)
        .bind(en,m.campaignId,account,m.revision),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_nature/'+id,m.campaignId,account,m.revision)
    ];
    const[result]=await db.batch(writes);
    if(!result.meta.changes)stale();
    return ok({id});
  }
}

// Moves POST
export async function movesPost(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
  const name=typeof body.name==='string'?body.name.trim():'';
  if(!name)fail(400,'INVALID_NAME','Nome mossa obbligatorio.');
  
  const slug=slugText(typeof body.id==='string'&&body.id.trim()?body.id:name).slice(0,120)||'move-0';
  let dbId=parseNumericId(body.dbId);
  const now=new Date().toISOString();
  
  if(!dbId){
    // ODKU parity: creating a move whose slug collides updates the existing row.
    const collision=await db.prepare('SELECT id FROM battle_move_catalog WHERE record->>?=? COLLATE NOCASE').bind('$.slug',slug).first<{id:number}>();
    if(collision)dbId=collision.id;
  }
  
  if(dbId){
    const existing=await db.prepare('SELECT id,record FROM battle_move_catalog WHERE id=?').bind(dbId).first<{id:number;record:string}>();
    if(!existing)fail(404,'MOVE_NOT_FOUND','Mossa non trovata.');
    const old=JSON.parse(existing.record) as Record<string,unknown>;
    const record={
      ...old,
      name_it:name,
      name_en:typeof body.nameEn==='string'?body.nameEn:null,
      move_type:typeof body.type==='string'?body.type:'Normale',
      category:typeof body.category==='string'?body.category:'Fisico',
      power:typeof body.power==='string'?body.power:'--',
      accuracy:typeof body.accuracy==='string'?body.accuracy:'--',
      pp:Number.isFinite(Number(body.pp??15))?Math.trunc(Number(body.pp??15)):0,
      priority:Number.isFinite(Number(body.priority??0))?Math.trunc(Number(body.priority??0)):0,
      accuracy_stat:typeof body.accuracyStat==='string'?body.accuracyStat:null,
      accuracy_skill:typeof body.accuracySkill==='string'?body.accuracySkill:null,
      accuracy_formula:typeof body.accuracyFormula==='string'?body.accuracyFormula:null,
      damage_stat:typeof body.damageStat==='string'?body.damageStat:null,
      damage_formula:typeof body.damageFormula==='string'?body.damageFormula:null,
      target:typeof body.target==='string'?body.target:null,
      effect_description:typeof body.effect==='string'?body.effect:'',
      short_description:typeof body.description==='string'?body.description:null,
      properties_text:typeof body.properties==='string'?body.properties:null,
      comments:typeof body.comments==='string'?body.comments:null,
      accuracy_penalty:typeof body.accuracyPenalty==='string'?body.accuracyPenalty:null,
      reaction:typeof body.reaction==='string'?body.reaction:null,
      move_group:typeof body.moveGroup==='string'?body.moveGroup:null,
      source_page:typeof body.sourcePage==='string'?body.sourcePage:null,
      updated_at:now
    };
    const[result]=await db.batch([
      db.prepare(`UPDATE battle_move_catalog SET record=? WHERE id=? AND ${masterGuard}`)
        .bind(JSON.stringify(record),dbId,m.campaignId,account,m.revision),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_move/'+dbId,m.campaignId,account,m.revision)
    ]);
    if(!result.meta.changes)stale();
    return ok({dbId});
  }else{
    const max=await db.prepare('SELECT max(id) v FROM battle_move_catalog').first<{v:number}>();
    const newId=(max?.v??0)+1;
    const record={
      id:newId,slug,name_it:name,
      name_en:typeof body.nameEn==='string'?body.nameEn:null,
      move_type:typeof body.type==='string'?body.type:'Normale',
      category:typeof body.category==='string'?body.category:'Fisico',
      power:typeof body.power==='string'?body.power:'--',
      accuracy:typeof body.accuracy==='string'?body.accuracy:'--',
      pp:Number.isFinite(Number(body.pp??15))?Math.trunc(Number(body.pp??15)):0,
      priority:Number.isFinite(Number(body.priority??0))?Math.trunc(Number(body.priority??0)):0,
      accuracy_stat:typeof body.accuracyStat==='string'?body.accuracyStat:null,
      accuracy_skill:typeof body.accuracySkill==='string'?body.accuracySkill:null,
      accuracy_formula:typeof body.accuracyFormula==='string'?body.accuracyFormula:null,
      damage_stat:typeof body.damageStat==='string'?body.damageStat:null,
      damage_formula:typeof body.damageFormula==='string'?body.damageFormula:null,
      target:typeof body.target==='string'?body.target:null,
      effect_description:typeof body.effect==='string'?body.effect:'',
      short_description:typeof body.description==='string'?body.description:null,
      properties_text:typeof body.properties==='string'?body.properties:null,
      comments:typeof body.comments==='string'?body.comments:null,
      accuracy_penalty:typeof body.accuracyPenalty==='string'?body.accuracyPenalty:null,
      reaction:typeof body.reaction==='string'?body.reaction:null,
      move_group:typeof body.moveGroup==='string'?body.moveGroup:null,
      source_page:typeof body.sourcePage==='string'?body.sourcePage:null,
      is_custom:0,updated_at:now
    };
    const[result]=await db.batch([
      db.prepare(`INSERT INTO battle_move_catalog(id,record) SELECT ?,? WHERE ${masterGuard} AND NOT EXISTS(SELECT 1 FROM battle_move_catalog WHERE record->>'$.slug'=? COLLATE NOCASE)`)
        .bind(newId,JSON.stringify(record),m.campaignId,account,m.revision,slug),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_move/'+newId,m.campaignId,account,m.revision)
    ]);
    if(!result.meta.changes)stale();
    return ok({dbId:newId});
  }
}

// Move-properties POST
export async function movePropertiesPost(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
  const label=typeof body.label==='string'?body.label.trim():'';
  if(!label)fail(400,'INVALID_LABEL','Etichetta proprietà mossa obbligatoria.');
  
  const key=slugText(typeof body.key==='string'&&body.key.trim()?body.key:label).slice(0,120)||'prop-0';
  const description=body.comment!=null?String(body.comment):(body.description!=null?String(body.description):'');
  const notes=body.notes!=null?String(body.notes):null;
  const record={name:label,description,notes,property_key:key};
  
  // Imported records carry no property_key: fall back to the label name.
  const existing=await db.prepare(`SELECT id,record FROM catalog_metadata WHERE kind='move-properties' AND (record->>'$.property_key'=? COLLATE NOCASE OR record->>'$.name'=? COLLATE NOCASE)`).bind(key,label).first<{id:number;record:string}>();
  
  if(existing){
    const[result]=await db.batch([
      db.prepare(`UPDATE catalog_metadata SET record=? WHERE kind='move-properties' AND id=? AND ${masterGuard}`)
        .bind(JSON.stringify(record),existing.id,m.campaignId,account,m.revision),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_move_property/'+existing.id,m.campaignId,account,m.revision)
    ]);
    if(!result.meta.changes)stale();
    return ok({});
  }else{
    const max=await db.prepare('SELECT max(id) v FROM catalog_metadata WHERE kind=?').bind('move-properties').first<{v:number}>();
    const id=(max?.v??0)+1;
    const[result]=await db.batch([
      db.prepare(`INSERT INTO catalog_metadata(kind,id,record) SELECT 'move-properties',?,? WHERE ${masterGuard} AND NOT EXISTS(SELECT 1 FROM catalog_metadata WHERE kind='move-properties' AND id=?)`)
        .bind(id,JSON.stringify(record),m.campaignId,account,m.revision,id),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_move_property/'+id,m.campaignId,account,m.revision)
    ]);
    if(!result.meta.changes)stale();
    return ok({});
  }
}

// Abilities POST
export async function abilitiesPost(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
  const name=typeof body.name==='string'?body.name.trim():'';
  if(!name)fail(400,'INVALID_NAME','Nome abilità obbligatorio.');
  
  const slug=slugText(typeof body.id==='string'&&body.id.trim()?body.id:name).slice(0,120)||'ab-0';
  let dbId=parseNumericId(body.dbId);
  const now=new Date().toISOString();
  
  if(!dbId){
    // ODKU parity: creating an ability whose slug collides updates the existing row.
    const collision=await db.prepare('SELECT id FROM battle_ability_catalog WHERE record->>?=? COLLATE NOCASE').bind('$.slug',slug).first<{id:number}>();
    if(collision)dbId=collision.id;
  }
  
  if(dbId){
    const existing=await db.prepare('SELECT id,record FROM battle_ability_catalog WHERE id=?').bind(dbId).first<{id:number;record:string}>();
    if(!existing)fail(404,'ABILITY_NOT_FOUND','Abilità non trovata.');
    const old=JSON.parse(existing.record) as Record<string,unknown>;
    const record={
      ...old,
      name_it:name,
      name_en:typeof body.nameEn==='string'?body.nameEn:null,
      ability_type:typeof body.type==='string'?body.type:'Passiva',
      trigger_text:typeof body.trigger==='string'?body.trigger:'',
      description:typeof body.description==='string'?body.description:'',
      mechanical_effects:body.mechanicalEffects!=null?String(body.mechanicalEffects):null,
      source_page:typeof body.sourcePage==='string'?body.sourcePage:null,
      is_custom:body.isCustom?1:0,
      updated_at:now
    };
    const[result]=await db.batch([
      db.prepare(`UPDATE battle_ability_catalog SET record=? WHERE id=? AND ${masterGuard}`)
        .bind(JSON.stringify(record),dbId,m.campaignId,account,m.revision),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_ability/'+dbId,m.campaignId,account,m.revision)
    ]);
    if(!result.meta.changes)stale();
    return ok({dbId});
  }else{
    const max=await db.prepare('SELECT max(id) v FROM battle_ability_catalog').first<{v:number}>();
    const newId=(max?.v??0)+1;
    const record={
      id:newId,slug,name_it:name,
      name_en:typeof body.nameEn==='string'?body.nameEn:null,
      ability_type:typeof body.type==='string'?body.type:'Passiva',
      trigger_text:typeof body.trigger==='string'?body.trigger:'',
      description:typeof body.description==='string'?body.description:'',
      mechanical_effects:body.mechanicalEffects!=null?String(body.mechanicalEffects):null,
      source_page:typeof body.sourcePage==='string'?body.sourcePage:null,
      is_custom:body.isCustom?1:0,
      updated_at:now
    };
    const[result]=await db.batch([
      db.prepare(`INSERT INTO battle_ability_catalog(id,record) SELECT ?,? WHERE ${masterGuard} AND NOT EXISTS(SELECT 1 FROM battle_ability_catalog WHERE record->>'$.slug'=? COLLATE NOCASE)`)
        .bind(newId,JSON.stringify(record),m.campaignId,account,m.revision,slug),
      db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
        .bind(m.campaignId,account,'save_ability/'+newId,m.campaignId,account,m.revision)
    ]);
    if(!result.meta.changes)stale();
    return ok({dbId:newId});
  }
}

// Items POST
export async function itemsPost(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
  const name=typeof body.name==='string'?body.name.trim():'';
  if(!name)fail(400,'INVALID_NAME','Nome strumento obbligatorio.');
  
  const dbId=parseNumericId(body.dbId);
  const bodyCopy={...body};
  delete bodyCopy.isCustom;
  
  let prior:{id:number;record:string;inventory:string|null}|null=null;
  if(dbId){
    prior=await db.prepare(`SELECT m.id,m.record,l.inventory FROM catalog_metadata m
      LEFT JOIN scene_loot_catalog l ON l.item=m.id WHERE m.kind='items' AND m.id=?`)
      .bind(dbId).first<{id:number;record:string;inventory:string|null}>();
    if(!prior)fail(404,'ITEM_NOT_AVAILABLE');
    bodyCopy.expectedModelRevision=(JSON.parse(prior.record) as Record<string,unknown>).modelRevision;
  }
  
  const nextId=prior?.id??await db.prepare(`SELECT max(coalesce((SELECT max(id) FROM catalog_metadata WHERE kind='items'),0),
    coalesce((SELECT max(item) FROM scene_loot_catalog),0),coalesce((SELECT max(id) FROM teaching_items),0))+1 next`)
    .first<number>('next');
  if(!nextId||!Number.isSafeInteger(nextId))fail(409,'ITEM_ID_INVALID');
  
  const{item,model}=platformItem(bodyCopy,nextId,prior?.record??null,prior?.inventory??null);
  
  // Main contract: the master may toggle the item type; platformItem keeps it unchanged.
  if('isCustom' in body)item.isCustom=Boolean(body.isCustom);
  
  // Main contract: imageUrl/useProfile/effectDefinitions are persisted from the body;
  // platformItem only carries them over from the previous record.
  if('imageUrl' in body){
    const url=body.imageUrl||'';
    // Imported icons are scoped by the original per-user snapshot, never by a submitted asset ID.
    const legacy=prior&&typeof url==='string'&&/^\/api\/media\/asset\/[1-9]\d*$/.test(url);
    if(legacy){
      const key=await db.prepare("SELECT object_key FROM resources WHERE campaign=? AND account=? AND context=? AND route='/master/bootstrap'")
        .bind(m.campaignId,account,m.revision).first<string>('object_key');
      const snapshot=key?await c.env.MEDIA.get(key):null;
      const data=await snapshot?.json<{encyclopedias?:{items?:{dbId:number;imageUrl:string}[]}}>();
      if(!data?.encyclopedias?.items?.some(i=>i.dbId===nextId&&i.imageUrl===url))fail(422,'INVALID_ITEM_IMAGE');
    }
    if(url&&!legacy){
      if(typeof url!=='string')fail(422,'INVALID_ITEM_IMAGE');
      if(url.startsWith('/api/media/item/'))await itemIcon(db,m,account,url);
      else if(!/^https?:\/\//i.test(url)&&!url.startsWith('/assets/')&&url!==item.imageUrl)fail(422,'INVALID_ITEM_IMAGE');
    }
    item.imageUrl=legacy?null:url;
  }
  if('useProfile' in body)item.useProfile=body.useProfile??null;
  if('effectDefinitions' in body)item.effectDefinitions=body.effectDefinitions??null;
  
  // Main contract: a custom slug (body.id) names a newly created item.
  if(!prior&&typeof body.id==='string'&&body.id.trim())item.id=slugText(body.id).slice(0,120)||'item-0';
  
  if('useProfile' in body){
    // Main contract: a medicine keeps the official Pokérole effects.
    const medicine=itemMedicine(name);
    if(item.useProfile&&medicine&&medicine.kind!=='drink')fail(422,'ITEM_MEDICINE_PROFILE_CONFLICT','Questo medicinale usa gli effetti ufficiali Pokérole.');
    const action=itemActionCategory(item.category as string);
    const useProfile=item.useProfile??(action?{target:'pokemon',effects:[{type:'manual',note:item.effect as string||'Effetto da risolvere con il Master.'}]}:null);
    model.useProfile=useProfile;
    model.medicine=doseMedicineFromProfile(useProfile)??medicine;
  }
  
  const collision=await db.prepare('SELECT id FROM catalog_metadata WHERE kind=? AND json_extract(record,?)=? COLLATE NOCASE').bind('items','$.id',item.id as string).first<{id:number}>();
  if(collision&&collision.id!==nextId)fail(409,'ITEM_CONFLICT','Aggiorna il catalogo e verifica il nome dello strumento.');
  
  const writes=[
    prior?
      db.prepare(`UPDATE catalog_metadata SET record=? WHERE kind='items' AND id=? AND ${masterGuard}`)
        .bind(JSON.stringify(item),nextId,m.campaignId,account,m.revision)
      :
      db.prepare(`INSERT INTO catalog_metadata(kind,id,record) SELECT 'items',?,? WHERE ${masterGuard}
        AND NOT EXISTS(SELECT 1 FROM scene_loot_catalog WHERE item=?)
        AND NOT EXISTS(SELECT 1 FROM teaching_items WHERE id=?)`)
        .bind(nextId,JSON.stringify(item),m.campaignId,account,m.revision,nextId,nextId)
  ];
  
  writes.push(
    db.prepare(`INSERT INTO scene_loot_catalog(item,name,category,inventory) SELECT ?,?,?,? WHERE ${masterGuard}
      ON CONFLICT(item) DO UPDATE SET name=excluded.name,category=excluded.category,inventory=excluded.inventory`)
      .bind(nextId,item.name,item.category,JSON.stringify(model),m.campaignId,account,m.revision)
  );
  
  if(!prior){
    writes.push(
      db.prepare(`INSERT INTO teaching_items(id,profile) SELECT ?,NULL WHERE ${masterGuard} AND NOT EXISTS(SELECT 1 FROM teaching_items WHERE id=?)`)
        .bind(nextId,m.campaignId,account,m.revision,nextId)
    );
  }
  writes.push(
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'save_item/'+nextId,m.campaignId,account,m.revision)
  );
  
  const[result]=await db.batch(writes);
  if(!result.meta.changes)stale();
  return ok({dbId:nextId});
}

// DELETE species
export async function speciesDelete(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id;
  const id=parseId(c.req.param('id'));
  if(!id)fail(404,'NOT_FOUND');
  
  const existing=await db.prepare('SELECT 1 FROM species WHERE id=?').bind(id).first();
  if(!existing)return ok({});
  
  // The audit insert always changes while the guard holds, so it stays first for the
  // deterministic first-result check. Child rows go before the parent in case foreign
  // keys are enforced.
  const writes=[
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'delete_species/'+id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM species_moves WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM pokedex WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`UPDATE dex_scans SET species=NULL WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM dex_species WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM pokemon_templates WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM battle_form_keys WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM battle_species WHERE species=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM catalog_metadata WHERE kind='species' AND id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM species WHERE id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision)
  ];
  
  const[result]=await db.batch(writes);
  if(!result.meta.changes)stale();
  return ok({});
}

// DELETE moves
export async function movesDelete(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id;
  const id=parseId(c.req.param('id'));
  if(!id)fail(404,'NOT_FOUND');
  
  const existing=await db.prepare('SELECT 1 FROM battle_move_catalog WHERE id=?').bind(id).first();
  if(!existing)return ok({});
  
  const writes=[
    db.prepare(`DELETE FROM battle_move_catalog WHERE id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`UPDATE species_moves SET entries=(
      SELECT coalesce(json_group_array(json_array(json_extract(e.value,'$[0]'),json_extract(e.value,'$[1]'))),'[]')
      FROM json_each(entries) e WHERE json_extract(e.value,'$[0]')<>?
    ) WHERE EXISTS(SELECT 1 FROM json_each(entries) e WHERE json_extract(e.value,'$[0]')=?) AND ${masterGuard}`).bind(id,id,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'delete_move/'+id,m.campaignId,account,m.revision)
  ];
  
  const[result]=await db.batch(writes);
  if(!result.meta.changes)stale();
  return ok({});
}

// DELETE move-properties
export async function movePropertiesDelete(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id;
  const id=parseId(c.req.param('id'));
  if(!id)fail(404,'NOT_FOUND');
  
  const existing=await db.prepare('SELECT 1 FROM catalog_metadata WHERE kind=? AND id=?').bind('move-properties',id).first();
  if(!existing)return ok({});
  
  const[result]=await db.batch([
    db.prepare(`DELETE FROM catalog_metadata WHERE kind='move-properties' AND id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision)
  ]);
  if(!result.meta.changes)stale();
  return ok({});
}

// DELETE abilities
export async function abilitiesDelete(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id;
  const id=parseId(c.req.param('id'));
  if(!id)fail(404,'NOT_FOUND');
  
  const existing=await db.prepare('SELECT 1 FROM battle_ability_catalog WHERE id=?').bind(id).first();
  if(!existing)return ok({});
  
  const[result]=await db.batch([
    db.prepare(`DELETE FROM battle_ability_catalog WHERE id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'delete_ability/'+id,m.campaignId,account,m.revision)
  ]);
  if(!result.meta.changes)stale();
  return ok({});
}

// DELETE items
export async function itemsDelete(c:Ctx){
  if(c.get('member').role!=='master')fail(403,'MASTER_ONLY');
  const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id;
  const id=parseId(c.req.param('id'));
  if(!id)fail(404,'NOT_FOUND');
  
  const existing=await db.prepare('SELECT 1 FROM catalog_metadata WHERE kind=? AND id=?').bind('items',id).first();
  if(!existing)return ok({});
  
  const fkCheck=await db.batch([
    db.prepare('SELECT 1 FROM scene_distribution_stock WHERE item_id=?').bind(id),
    db.prepare('SELECT 1 FROM activity_material_candidates WHERE item=?').bind(id),
    db.prepare('SELECT 1 FROM activity_materials WHERE item=?').bind(id),
    db.prepare('SELECT 1 FROM crafting_item_refs WHERE item=?').bind(id)
  ]);
  
  if(fkCheck.some(r=>r.results.length))fail(409,'ITEM_IN_USE','Questo strumento è in uso e non può essere rimosso.');
  
  const[result]=await db.batch([
    db.prepare(`DELETE FROM catalog_metadata WHERE kind='items' AND id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM scene_loot_catalog WHERE item=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`DELETE FROM teaching_items WHERE id=? AND ${masterGuard}`).bind(id,m.campaignId,account,m.revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(m.campaignId,account,'delete_item/'+id,m.campaignId,account,m.revision)
  ]);
  if(!result.meta.changes)stale();
  return ok({});
}

export const adminCatalogRouter=new Hono<ApiEnv>();
adminCatalogRouter.post('/admin/species',speciesPost);
adminCatalogRouter.post('/admin/natures',naturesPost);
adminCatalogRouter.post('/admin/moves',movesPost);
adminCatalogRouter.post('/admin/move-properties',movePropertiesPost);
adminCatalogRouter.post('/admin/abilities',abilitiesPost);
adminCatalogRouter.post('/admin/items',itemsPost);
adminCatalogRouter.delete('/admin/species/:id',speciesDelete);
adminCatalogRouter.delete('/admin/moves/:id',movesDelete);
adminCatalogRouter.delete('/admin/move-properties/:id',movePropertiesDelete);
adminCatalogRouter.delete('/admin/abilities/:id',abilitiesDelete);
adminCatalogRouter.delete('/admin/items/:id',itemsDelete);