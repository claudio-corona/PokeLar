import {masterCraftingStations} from './crafting-catalogue.ts';
import table from '../database/seeds/activities/FORAGING_TABLES.json' with {type:'json'};
import catalogue from '../database/seeds/activities/CATALOGO_RIFERIMENTI.json' with {type:'json'};
import {fail,membershipSQL,type Member} from './auth.ts';

type Slot={group?:string;slug?:string;quantity:number;d10:number};
type Profile={activity:string;tiers:Record<string,Slot[]>};
export type Policy={profile:string;enabledRare:string[];excluded:string[]};

const profiles:Record<string,Profile>=table.profiles;
const groups:Record<string,string[]>=table.groups;
const references=new Map(catalogue.items.map(row=>[row.slug,row]));
const rareFamilies=Object.keys(table.rare_families);
const neverRandom=new Set(table.rare_policy.never_random_slugs);
const rareBySlug=new Map<string,string[]>();
for(const [family,def] of Object.entries(table.rare_families)){
  for(const slug of new Set([...def.slugs,...def.groups.flatMap(group=>groups[group])])){
    rareBySlug.set(slug,[...rareBySlug.get(slug)??[],family]);
  }
}

export function foragingTiers(policy:Policy,target:string|null=null){
  if(!Object.hasOwn(profiles,policy.profile))fail(409,'FORAGING_POLICY_STALE','Profilo della ricerca da riconciliare.');
  const excluded=new Set(policy.excluded),enabledRare=new Set(policy.enabledRare);
  return Object.entries(profiles[policy.profile].tiers).map(([tier,slots])=>({
    tier:Number(tier),slots:slots.flatMap(slot=>{
      const members=(slot.group?groups[slot.group]:[slot.slug!]).filter(slug=>
        (!target||target===slug)&&!neverRandom.has(slug)&&!excluded.has(slug)&&
        !(rareBySlug.get(slug)??[]).some(family=>!enabledRare.has(family)));
      return members.length?[{slot:slot.d10,quantity:slot.quantity,members}]:[];
    })
  }));
}

function profileMaterials(policy:Policy){
  const found=new Map<string,{slug:string;name:string;minSuccess:number;maxQuantity:number;rareFamilies:string[]}>();
  for(const {tier,slots} of foragingTiers(policy)){
    for(const slot of slots){
      for(const slug of slot.members){
        const old=found.get(slug);
        if(old)old.maxQuantity=Math.max(old.maxQuantity,slot.quantity);
        else found.set(slug,{slug,name:references.get(slug)!.name,minSuccess:tier,maxQuantity:slot.quantity,
          rareFamilies:rareBySlug.get(slug)??[]});
      }
    }
  }
  return [...found.values()].sort((a,b)=>a.slug<b.slug?-1:Number(a.slug>b.slug));
}

const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const validList=(value:unknown,allowed:Set<string>):value is string[]=>
  Array.isArray(value)&&value.length<=allowed.size&&new Set(value).size===value.length&&value.every(v=>allowed.has(v));

export async function masterForaging(db:D1Database,member:Member){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const campaign=member.campaignId;
  const [locations,resources,models,candidates,crafting]=await Promise.all([
    db.prepare(`SELECT location id,master_view->>'$.name' name,master_view->>'$.cover_asset_id' cover
      FROM location_directory WHERE campaign=? ORDER BY name,location`).bind(campaign).all<{id:number;name:string;cover:number|null}>(),
    db.prepare(`SELECT location location_id,biome,capacity capacity_ut,remaining remaining_ut,
      policies activities_json,enabled,revision FROM activity_resources WHERE campaign=? ORDER BY location`).bind(campaign).all(),
    db.prepare('SELECT slug,item FROM activity_materials WHERE campaign=?').bind(campaign).all<{slug:string;item:number}>(),
    db.prepare('SELECT slug,status FROM activity_material_candidates').all<{slug:string;status:string}>(),
    masterCraftingStations(db,campaign),
  ]);
  const bindings=Object.fromEntries(models.results.map(model=>[model.slug,String(model.item)]));
  const candidateStatuses=new Map(candidates.results.map(row=>[row.slug,row.status]));
  const rows=catalogue.items.map(ref=>{
    const itemId=bindings[ref.slug]??null;
    const status=itemId?'matched':ref.item_id===null?candidateStatuses.get(ref.slug)??'proposed_missing':'missing';
    return {slug:ref.slug,name:ref.name,category:ref.category,itemId,usable:itemId!==null,status};
  });
  const counts:Record<string,number>={};
  for(const row of rows)counts[row.status]=(counts[row.status]??0)+1;
  return {ready:true,locations:locations.results.map(row=>({id:row.id,name:row.name,
      imageUrl:row.cover===null?null:`/api/media/cover/${row.id}/${row.cover}`})),
    resources:resources.results,bindings,references:{rows,counts},
    profiles:Object.fromEntries(Object.entries(profiles).map(([id,p])=>[id,p.activity])),
    biomes:table.biome_defaults,rareFamilies,...crafting,
    foragingProfiles:Object.fromEntries(Object.keys(profiles).map(profile=>[profile,profileMaterials({profile,enabledRare:rareFamilies,excluded:[]})]))};
}

export async function saveForaging(db:D1Database,member:Member,account:string,req:Request){
  if(member.role!=='master'||member.status!=='active')fail(403,'MASTER_ONLY');
  const body:unknown=await req.json().catch(()=>null);
  if(!record(body))fail(400,'INVALID_FORAGING_CONFIG');
  const {locationId,biome,capacity,activities,enabled,restock,expectedRevision}=body;
  if(typeof locationId!=='number'||!Number.isSafeInteger(locationId)||locationId<1||
    typeof biome!=='string'||!Object.hasOwn(table.biome_defaults,biome)||
    ![null,4,8,16,32].includes(capacity as number|null)||!record(activities)||
    typeof enabled!=='boolean'||typeof restock!=='boolean'||
    (expectedRevision!==null&&(typeof expectedRevision!=='string'||!/^[1-9]\d{0,19}$/.test(expectedRevision))))
    fail(400,'INVALID_FORAGING_CONFIG','Configurazione delle risorse non valida.');
  const policies:Record<string,Policy>={};
  const materials:Record<string,{slug:string;name:string}[]>={};
  const allowedRare=new Set(rareFamilies),allowedSlugs=new Set(references.keys());
  for(const [activity,policy] of Object.entries(activities)){
    if(!record(policy)||typeof policy.profile!=='string'||!Object.hasOwn(profiles,policy.profile)||
      profiles[policy.profile].activity!==activity||
      !validList(policy.enabledRare,allowedRare)||!validList(policy.excluded,allowedSlugs))
      fail(400,'INVALID_FORAGING_POLICY','Profilo o filtri della ricerca non validi.');
    policies[activity]={profile:policy.profile,enabledRare:policy.enabledRare,excluded:policy.excluded};
    materials[activity]=profileMaterials(policies[activity]).map(({slug,name})=>({slug,name}));
    if(enabled&&materials[activity].length===0)fail(409,'FORAGING_EMPTY','Nessun materiale disponibile per il profilo selezionato.');
  }
  if(enabled&&!Object.keys(policies).length)fail(400,'FORAGING_EMPTY','Abilita almeno un tipo di ricerca.');
  const campaign=member.campaignId,encoded=JSON.stringify(materials);
  const missing=enabled?await db.prepare(`SELECT DISTINCT m.value->>'$.name' name
    FROM json_each(?) p, json_each(p.value) m WHERE NOT EXISTS(
      SELECT 1 FROM activity_materials a WHERE a.campaign=? AND a.slug=m.value->>'$.slug')`)
    .bind(encoded,campaign).all<{name:string}>():null;
  if(missing?.results.length)fail(409,'FORAGING_MATERIALS_MISSING',
    'Materiali da associare o verificare nel catalogo: '+missing.results.map(row=>row.name).join(', ')+'.');
  const write=db.prepare(`INSERT INTO activity_resources(campaign,location,biome,capacity,remaining,enabled,revision,policies,materials)
    SELECT ?,?,?,?,?,?,1,?,?
    WHERE EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=?)
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      AND (SELECT CAST(revision AS TEXT) FROM activity_resources WHERE campaign=? AND location=?) IS ?
      AND (?=0 OR NOT EXISTS(SELECT 1 FROM json_each(?) p,json_each(p.value) m WHERE NOT EXISTS(
        SELECT 1 FROM activity_materials a WHERE a.campaign=? AND a.slug=m.value->>'$.slug')))
    ON CONFLICT(campaign,location) DO UPDATE SET biome=excluded.biome,capacity=excluded.capacity,
      remaining=CASE WHEN ?=1 THEN excluded.capacity ELSE activity_resources.remaining END,
      enabled=excluded.enabled,revision=activity_resources.revision+1,policies=excluded.policies,materials=excluded.materials
    WHERE ?=1 OR activity_resources.capacity IS excluded.capacity`)
    .bind(campaign,locationId,biome,capacity,capacity,Number(enabled),JSON.stringify(policies),encoded,campaign,locationId,
      campaign,account,member.revision,campaign,locationId,expectedRevision,Number(enabled),encoded,campaign,Number(restock),Number(restock));
  const [result]=await db.batch([write,db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(campaign,account,'activity.resources/'+locationId)]);
  if(result.meta.changes!==1)fail(409,'FORAGING_CONFIG_CONFLICT','Configurazione modificata o capacità cambiata senza confermare il ripristino.');
  return {};
}

export async function provisionForagingMaterials(db:D1Database,member:Member,account:string,req:Request){
  if(member.role!=='master'||member.status!=='active')fail(403,'MASTER_ONLY');
  const body:unknown=await req.json().catch(()=>null);
  if(!record(body)||typeof body.createMissing!=='boolean'||!Array.isArray(body.slugs)||
    body.slugs.length<1||body.slugs.length>15||new Set(body.slugs).size!==body.slugs.length)
    fail(400,'INVALID_FORAGING_MATERIALS');
  const requested=body.slugs.map(slug=>{
    const ref=typeof slug==='string'?references.get(slug):undefined;
    if(!ref||ref.item_id!==null)fail(400,'FORAGING_MATERIAL_NOT_PROPOSED','Materiale non previsto.');
    return ref;
  });
  const campaign=member.campaignId;
  const requestedSlugs=JSON.stringify(requested.map(ref=>ref.slug));
  const guard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
    AND NOT EXISTS(SELECT 1 FROM json_each(?) j
      LEFT JOIN activity_material_candidates c ON c.slug=j.value->>'$.slug'
      LEFT JOIN activity_materials a ON a.campaign=? AND a.slug=j.value->>'$.slug'
      WHERE a.item IS NULL AND (c.status IN ('collision','metadata_mismatch') OR (c.item IS NULL AND
        (?=0 OR EXISTS(SELECT 1 FROM scene_loot_catalog i WHERE i.name=j.value->>'$.name' COLLATE NOCASE)))))`;
  const args=[campaign,account,member.revision,JSON.stringify(requested),campaign,Number(body.createMissing)];
  const inventory=JSON.stringify({isStackable:true,consumable:false,maxUses:null,useProfile:null,medicine:null,useAction:'Usa',
    catalog_effect:'Materiale da crafting. Nessun effetto diretto.'});
  const writes:D1PreparedStatement[]=[];
  for(const ref of requested){
    // Separate allocation from legacy IDs while preserving ordinary item references.
    const id=crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
    writes.push(
      db.prepare(`INSERT INTO scene_loot_catalog(item,name,category,inventory) SELECT ?,?,?,? WHERE ${guard}
        AND ?=1 AND NOT EXISTS(SELECT 1 FROM activity_material_candidates WHERE slug=?)
        AND NOT EXISTS(SELECT 1 FROM activity_materials WHERE campaign=? AND slug=?)`)
        .bind(id,ref.name,ref.category,inventory,...args,Number(body.createMissing),ref.slug,campaign,ref.slug),
      db.prepare(`INSERT INTO activity_material_candidates(slug,item,status)
        SELECT ?,?,'proposed_match_review' WHERE changes()=1`).bind(ref.slug,id),
      db.prepare(`INSERT INTO activity_materials(campaign,slug,item)
        SELECT ?,slug,item FROM activity_material_candidates WHERE slug=? AND item IS NOT NULL AND ${guard}
        ON CONFLICT(campaign,slug) DO NOTHING`).bind(campaign,ref.slug,...args),
      db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
        .bind(campaign,account,'activity.material.bind/'+ref.slug),
    );
  }
  const read=db.prepare(`SELECT slug,item FROM activity_materials
    WHERE campaign=? AND slug IN (SELECT value FROM json_each(?))`).bind(campaign,requestedSlugs);
  const results=await db.batch<{slug:string;item:number}>([...writes,read]);
  const bindings=results.at(-1)?.results??[];
  if(bindings.length!==requested.length)fail(409,'FORAGING_MATERIAL_CONFLICT','Materiali da riconciliare nel catalogo.');
  return {bindings:Object.fromEntries(bindings.map(row=>[row.slug,String(row.item)]))};
}
