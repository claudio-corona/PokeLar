import table from '../database/seeds/activities/FORAGING_TABLES.json' with {type:'json'};
import {trainerSkillEntries} from '../src/data/pokeroleSkills.ts';
import {fail,hash,type Member} from './auth.ts';
import {equippedModuleLevel,type Module} from './devices.ts';
import {profileColumns,profileJoins,trainerRollSheet,type RollProfile} from './entity-rolls.ts';
import {foragingTiers,type Policy} from './foraging-config.ts';
import {trainerInBattle} from './locations.ts';

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const validUT=(value:unknown):value is number=>
  typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=2147483647;
const validRevision=(value:unknown):value is string=>typeof value==='string'&&/^(0|[1-9]\d{0,19})$/.test(value);
type Activity=keyof typeof table.activity_rules;

type Snapshot=RollProfile&{
  roster_revision:number;powered:number;modules:string|null;suspended:number;
  day:number|null;window_enabled:number|null;window_revision:number|null;
  budget_enabled:number|null;budget_revision:number|null;budget_remaining:number|null;
  resource_enabled:number|null;resource_revision:number|null;policies:string|null;remaining:number|null;
};

export const forageSnapshotSQL=`SELECT ${profileColumns},r.revision roster_revision,r.state->'$.modules' modules,t.powered,
    ${trainerInBattle} suspended,CAST(k.hour/24 AS INTEGER) day,w.enabled window_enabled,w.revision window_revision,
    b.enabled budget_enabled,b.revision budget_revision,b.budget-b.spent budget_remaining,
    f.enabled resource_enabled,f.revision resource_revision,f.policies,f.remaining
    FROM roster r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
    ${profileJoins}
    LEFT JOIN activity_windows w ON w.campaign=r.campaign AND w.day=CAST(k.hour/24 AS INTEGER)
    LEFT JOIN activity_budgets b ON b.campaign=r.campaign AND b.day=w.day AND b.trainer=r.trainer
    LEFT JOIN activity_resources f ON f.campaign=r.campaign AND f.location=?
    WHERE r.campaign=? AND r.trainer=? AND t.trainerType='PG'`;

export async function prepareForaging(db:D1Database,member:Member,account:string,body:unknown,review=false){
  const {campaignId,trainerId}=member;
  if(member.role!=='trainer'||member.status!=='active'||!trainerId)fail(403,'TRAINER_REQUIRED');
  if(!object(body)||body.kind!=='foraging'||!object(body.command))fail(400,'INVALID_FORAGING_REQUEST');
  const input=body.command;
  if(Object.keys(input).some(key=>!['day','windowRevision','budgetRevision','positionRevision','mode','module','pushFate','locationId',
    'activity','resourceRevision','ut','target','support','evidence'].includes(key)))fail(400,'INVALID_FORAGING_REQUEST');
  const {day,windowRevision,budgetRevision,positionRevision,mode,locationId,activity,resourceRevision,ut}=input;
  const {module=null,target=null,pushFate=false,support=null,evidence=null}=input;
  if(!validUT(day)||!validUT(positionRevision)||!validRevision(windowRevision)||!validRevision(budgetRevision)||
    !validRevision(resourceRevision)||!(mode==='digital'||review&&(mode==='manual'||mode==='successes'))||typeof locationId!=='number'||!Number.isSafeInteger(locationId)||locationId<1||
    typeof activity!=='string'||!Object.hasOwn(table.activity_rules,activity)||
    !validUT(ut)||ut<1||typeof pushFate!=='boolean'||(target!==null&&typeof target!=='string')||
    (module!==null&&module!=='SCAN'&&module!=='REPAIR'))fail(400,'INVALID_FORAGING_REQUEST');
  const rule=table.activity_rules[activity as Activity];
  if(ut>rule.max_ut||(target!==null&&(ut<table.targeted.min_ut||ut>table.targeted.max_ut)))
    fail(400,'INVALID_FORAGING_DURATION','Durata della ricerca non valida.');
  const snapshotArgs=[campaignId,trainerId,locationId,campaignId,trainerId];
  const snapshot=await db.prepare(forageSnapshotSQL).bind(...snapshotArgs).first<Snapshot>();
  if(!snapshot)fail(409,'FORAGING_SHEET_MISSING','Scheda allenatore non disponibile.');
  if(snapshot.suspended)fail(403,'FORAGING_SUSPENDED','Attività sospese durante il combattimento.');
  if(day!==snapshot.day||windowRevision!==String(snapshot.window_revision??0)||budgetRevision!==String(snapshot.budget_revision??0))
    fail(409,'FORAGING_CONTEXT_STALE','Giorno o budget modificati. Aggiorna il catalogo.');
  if(!snapshot.window_enabled||!snapshot.budget_enabled)fail(403,'FORAGING_CLOSED','Finestra attività chiusa.');
  if(!snapshot.resource_enabled||!snapshot.policies)fail(403,'FORAGING_LOCATION_DISABLED','Luogo non abilitato al Foraging.');
  if(resourceRevision!==String(snapshot.resource_revision))fail(409,'FORAGING_RESOURCES_STALE','Risorse aggiornate. Ricarica il catalogo.');
  if(ut>(snapshot.budget_remaining??0)||(snapshot.remaining!==null&&ut>snapshot.remaining))
    fail(409,'FORAGING_INSUFFICIENT_UT','UT o risorse del luogo insufficienti.');
  const policy=(JSON.parse(snapshot.policies) as Record<string,Policy>)[activity];
  if(!policy)fail(403,'FORAGING_ACTIVITY_DISABLED','Ricerca non abilitata nel luogo.');

  const sheet=trainerRollSheet(snapshot,trainerId);
  if(!sheet)fail(409,'FORAGING_SHEET_MISSING','Scheda allenatore non disponibile.');
  const attributeValue=sheet.stats?.insight??0;
  const skillValue=trainerSkillEntries(sheet).find(entry=>entry.key===rule.skill)?.value??0;
  if(![attributeValue,skillValue].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100))
    fail(409,'FORAGING_INVALID_SHEET','Scheda allenatore da riconciliare.');
  if(module==='REPAIR'&&!['industrial_recover','industrial_recycle','lab_recover'].includes(policy.profile))
    fail(403,'FORAGING_MODULE_NOT_ALLOWED','Modulo non pertinente alla ricerca.');
  if(module&&(!snapshot.powered||!equippedModuleLevel(JSON.parse(snapshot.modules??'[]') as Module[],module)))
    fail(409,'FORAGING_MODULE_NOT_EQUIPPED','Modulo non equipaggiato o PokéLar spento.');

  const tiers=foragingTiers(policy,target);
  const first=tiers.find(tier=>tier.slots.length>0)?.tier??null;
  if(first===null)fail(409,'FORAGING_EMPTY','Nessun materiale disponibile per questa ricerca.');
  const slugs=[...new Set(tiers.flatMap(tier=>tier.slots.flatMap(slot=>slot.members)))].sort();
  const models=await db.prepare(`SELECT a.slug,a.item,i.name,i.category,i.inventory FROM activity_materials a JOIN scene_loot_catalog i ON i.item=a.item
    WHERE a.campaign=? AND a.slug IN (SELECT value FROM json_each(?)) ORDER BY a.slug`)
    .bind(campaignId,JSON.stringify(slugs)).all<{slug:string;item:number;name:string;category:string|null;inventory:string|null}>();
  if(models.results.length!==slugs.length)fail(409,'FORAGING_MATERIALS_MISSING','Materiali da associare o verificare nel catalogo.');
  let pokemon:{id:number;name:string}|null=null;
  if(support!==null){
    if(!review||!object(support)||support.mode!=='die'||typeof support.pokemonId!=='number'||
      !Number.isSafeInteger(support.pokemonId)||support.pokemonId<1||Object.keys(support).length!==2)
      fail(403,'FORAGING_SUPPORT_NOT_ALLOWED','Supporto Pokémon da autorizzare.');
    pokemon=(await foragingSupport(db,member)).find(entry=>entry.id===support.pokemonId)??null;
    if(!pokemon)fail(409,'FORAGING_SUPPORT_UNAVAILABLE','Pokémon di supporto non disponibile.');
  }
  const pokemonBonus=pokemon?1:0;
  const moduleBonus=module?2:0,timeBonus=table.time_bonus_by_ut[ut];
  const pool=attributeValue+skillValue+moduleBonus+timeBonus+pokemonBonus;
  if(mode==='digital'?evidence!==null:mode==='manual'?
    !Array.isArray(evidence)||evidence.length!==pool||!evidence.every(face=>validUT(face)&&face>=1&&face<=6):
    !validUT(evidence)||evidence>pool)fail(400,'INVALID_FORAGING_EVIDENCE','Dadi o successi dichiarati non validi.');
  const vitals=JSON.parse(snapshot.vitals??'{}') as {hpCurrent?:number;willCurrent?:number};
  if(pushFate&&(pool<1||!(Number(vitals.hpCurrent)>0)||!(Number(vitals.willCurrent)>0)))
    fail(409,'FORAGING_WILL_UNAVAILABLE','Pushing Fate non disponibile per questa ricerca.');
  const breakdown={attribute:rule.attribute,attributeValue,skill:rule.skill,skillValue,module,moduleBonus,pokemonBonus};
  const command={day,windowRevision,budgetRevision,positionRevision,mode,locationId,activity,resourceRevision,ut,target,module,pushFate,...(pokemon?{support:{pokemonId:pokemon.id,mode:'die'}}:{}),
    ...(evidence!==null?{evidence:evidence as number|number[]}:{})};
  const token=await hash(JSON.stringify([campaignId,trainerId,account,member.revision,command,breakdown,
    snapshot.roster_revision,snapshot.clockRevision,snapshot.remaining,policy,models.results]));
  const summary={kind:'foraging' as const,mode,costUT:ut,pool,breakdown,timeBonus,targetMinimum:target===null?null:first,token};
  return {summary,command,snapshot,snapshotArgs,tiers,models:models.results,profile:policy.profile,pokemon};
}

export async function foragingSupport(db:D1Database,member:Member){
  if(member.role!=='trainer'||!member.trainerId)return [];
  return (await db.prepare(`SELECT p.value->>'$.values.dbId' id,
      coalesce(p.value->>'$.values.name',p.value->>'$.values.species','Pokémon') name
    FROM roster r,json_each(r.state,'$.pokemon') p WHERE r.campaign=? AND r.trainer=?
      AND p.value->>'$.values.dbId'>0 AND coalesce(p.value->>'$.values.isReserve',0)=0
      AND p.value->>'$.values.hpCurrent'>0 AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects b
        WHERE b.campaign=r.campaign AND b.kind='pokemon' AND b.subject=p.value->>'$.values.dbId')
    ORDER BY id`).bind(member.campaignId,member.trainerId).all<{id:number;name:string}>()).results;
}
