// Pokémon Training (S01) catalog: GET /activities/training and
// GET /admin/activities/training. Mirrors pokelar_as_training_catalog() from
// public/api/campaign_activity_training_api.php, including the per-entry
// session projection and the suspended flag. Read-only projection: never
// creates daily rows, never mutates the clock (PHP parity, line 89 of
// campaign_activities.php). Cutover is intentionally omitted (see
// TRAINING_IMPLEMENTATION_STATUS.md §5): the ready path is the only path.

import {fail,type Member} from './auth.ts';
import {trainerInBattle} from './locations.ts';
import {progressionRankIndex} from './battle-progression-helpers.ts';
import {projectItemTraits,type ItemProgression} from './item-progression.ts';
import {trainerRollSheet,profileColumns,profileJoins,type RollProfile} from './entity-rolls.ts';
import {pokemonSkillGroups,trainerSkillGroups,type TrainerSkillProfile} from '../src/data/pokeroleSkills.ts';
import type {State} from './roster.ts';
import {TRAINING_ERRORS,type AsSessionControlRow} from './training-types.ts';

function err(key:keyof typeof TRAINING_ERRORS):never{
  return fail(TRAINING_ERRORS[key][0],key.toUpperCase(),TRAINING_ERRORS[key][1]);
}

type RootRow={status:string;hour:number|null};
type WindowRow={enabled:number;revision:number};
type BudgetRow={enabled:number;budget:number;spent:number;revision:number};
type EntryRow={
  id:string;pokemon:number;canonical_day:number;status:string;revision:number;approval_json:string|null;
  trainer:number;description:string;operation_id:string|null;operation_status:string|null;
  operation_kind:string|null;operation_day:number|null;cost_ut:number|null;result_json:string|null;
  pokemon_name:string|null;trainer_name:string;roster_state:string|null;
};
type PokemonListRow={id:number;name:string;species:string|null;dexNumber:string|null;types:string|null;rank:string|null};

// pokelar_as_day_from_hour: null clock → null day, invalid hour → 409.
export function dayFromHour(hour:unknown):number|null{
  if(hour===null)return null;
  const value=Number(hour);
  if(!Number.isInteger(value)||value<0||value/24>2147483647)err('invalidClock');
  return Math.floor(value/24);
}

// pokelar_as_window: missing row → disabled day with revision '0'.
export async function trainingWindow(db:D1Database,campaign:string,day:number){
  const row=await db.prepare('SELECT enabled,revision FROM activity_windows WHERE campaign=? AND day=?')
    .bind(campaign,day).first<WindowRow>();
  return row?{enabled:!!row.enabled,revision:String(row.revision)}:{enabled:false,revision:'0'};
}

// pokelar_as_budget: missing row → default disabled budget (8 UT).
export async function trainingBudget(db:D1Database,campaign:string,trainer:number,day:number){
  const row=await db.prepare('SELECT enabled,budget,spent,revision FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?')
    .bind(campaign,trainer,day).first<BudgetRow>();
  if(!row)return {enabled:false,budgetUT:8,spentUT:0,remainingUT:8,revision:'0'};
  const budgetUT=row.budget??0,spentUT=row.spent??0;
  if(budgetUT<0||spentUT<0||spentUT>budgetUT||budgetUT>2147483647)err('ledgerReconcile');
  return {enabled:!!row.enabled,budgetUT,spentUT,remainingUT:budgetUT-spentUT,revision:String(row.revision)};
}

// R04 device readiness is unconditional on D1 (batteries.charge and
// campaign_clock.rate always exist), so only the power check remains.
async function devicePowered(db:D1Database,campaign:string,trainer:number){
  const row=await db.prepare('SELECT charge FROM batteries WHERE campaign=? AND trainer=?')
    .bind(campaign,trainer).first<{charge:number|null}>();
  return row!==null&&row.charge!==null&&row.charge>0&&row.charge<=100;
}

// pokelar_as_control_blocked: interruption, day/status drift, window or
// budget change and the device policy each suspend an open session.
export async function controlBlocked(db:D1Database,campaign:string,trainer:number,control:AsSessionControlRow,root:RootRow){
  if(control.interruption!==null)return true;
  const day=control.execution_day;
  if(root.status!=='active'||dayFromHour(root.hour)!==day)return true;
  const window=await trainingWindow(db,campaign,day);
  const budget=await trainingBudget(db,campaign,trainer,day);
  if(!window.enabled||!budget.enabled)return true;
  if(window.revision!==String(control.window_revision)||budget.revision!==String(control.budget_revision))return true;
  if(control.requires_device&&!(await devicePowered(db,campaign,trainer)))return true;
  return false;
}

// Shared subject guard (pokelar_as_training_subject minus the FOR UPDATE
// locks): PG trainer, trainer and pokemon out of battle, pokemon following or
// staying at the trainer location, defined rank without extreme disobedience.
// The trainerInBattle fragment contributes two positional binds (campaign,
// trainer) at its position in the statement.
// The rank gate reads the authoritative column trainers.rank (single field, as
// PHP rank_label): the index is computed in TS and inlined as an integer
// literal (bounded 0..7, no injection); an unknown rank makes the guard false,
// like the NULL mirror did before.
const subjectGuard=(ownerRankIndex:number|null)=>`NOT (${trainerInBattle})
  AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs
    WHERE sbs.campaign=r.campaign AND sbs.kind='pokemon' AND sbs.subject=CAST(p.value->>'$.values.dbId' AS INTEGER))
  AND EXISTS(SELECT 1 FROM scene_positions sp JOIN scene_master_state ms ON ms.campaign=sp.campaign
    JOIN json_each(ms.data,'$.positions') pos ON CAST(pos.value->>'$.location_id' AS INTEGER)=sp.location
    WHERE sp.campaign=r.campaign AND sp.trainer=r.trainer
      AND CAST(pos.value->>'$.pokemon_id' AS INTEGER)=CAST(p.value->>'$.values.dbId' AS INTEGER)
      AND pos.value->>'$.pokemon_mode' IN ('follow','stay'))
  AND ${ownerRankIndex===null?'0=1':`EXISTS(SELECT 1 FROM profiles pf
    WHERE pf.campaign=r.campaign AND pf.pokemon=CAST(p.value->>'$.values.dbId' AS INTEGER)
      AND pf.rank_index IS NOT NULL AND pf.rank_index<=${ownerRankIndex+1})`}
  AND EXISTS(SELECT 1 FROM trainers t WHERE t.campaign=r.campaign AND t.id=r.trainer AND t.trainerType='PG')`;

async function ownerRankIndexFor(db:D1Database,campaign:string,trainerId:number):Promise<number|null>{
  const row=await db.prepare('SELECT rank FROM trainers WHERE campaign=? AND id=?')
    .bind(campaign,trainerId).first<{rank:string|null}>();
  return progressionRankIndex(row?.rank??null);
}

const entrySelect=`SELECT e.id,e.pokemon,e.canonical_day,e.status,e.revision,e.approval_json,
  b.trainer,b.description,o.id operation_id,o.status operation_status,o.kind operation_kind,
  o.canonical_day operation_day,o.cost_ut,o.result_json,
  coalesce(h.name,pf.profile->>'$.name','Pokémon') pokemon_name,t.name trainer_name,pr.state roster_state
  FROM as_training_entries e
  JOIN as_training_batches b ON b.campaign=e.campaign AND b.id=e.batch
  JOIN trainers t ON t.campaign=b.campaign AND t.id=b.trainer
  LEFT JOIN holders h ON h.campaign=e.campaign AND h.pokemon=e.pokemon
  LEFT JOIN profiles pf ON pf.campaign=e.campaign AND pf.pokemon=e.pokemon
  LEFT JOIN roster pr ON pr.campaign=e.campaign AND pr.trainer=b.trainer
  LEFT JOIN as_operations o ON o.campaign=e.campaign AND o.id=e.operation`;

export const pokemonSkillKeys=pokemonSkillGroups.flatMap(group=>group.keys);
export const trainerSkillKeys=trainerSkillGroups.flatMap(group=>group.keys);
const pokemonAttributeKeys=['str','dex','vit','spe','ins'] as const;
const pokemonSocialKeys=['tough','cool','beauty','cute','clever'] as const;

// pokelar_pokemon_traits equivalent: stats+social projected with the active
// item effects, filtered to the canonical attribute/social keys.
export function pokemonAttributes(row:{profile:string;progression:string|null;effects:string|null;hour:number|null},pokemonId:number){
  const profile=JSON.parse(row.profile) as {stats?:Record<string,number>;socialStats?:Record<string,number>};
  const values={...profile.stats,...profile.socialStats};
  let projected=values;
  if(row.progression){
    const base=JSON.parse(row.progression) as ItemProgression;
    const records=JSON.parse(row.effects??'[]') as {state:string;pokemon_id:number|null;expire_hour:number|null;effect_json:string}[];
    const effects=records.filter(e=>e.state==='active'&&Number(e.pokemon_id)===pokemonId&&
      (row.hour===null||e.expire_hour===null||e.expire_hour>row.hour)).map(e=>JSON.parse(e.effect_json));
    projected={...values,...projectItemTraits(base,effects,'attributes',true),...projectItemTraits(base,effects,'social',true)};
  }
  return Object.fromEntries([...pokemonAttributeKeys,...pokemonSocialKeys].map(key=>[key,projected[key]??0]));
}

// pokelar_trainer_traits equivalent: the four trainer attributes (special
// excluded) plus the five social traits, already projected with the item
// effects by the roll sheet; PHP intvals every value, so missing keys are 0.
export function trainerAttributes(sheet:TrainerSkillProfile){
  return {
    str:sheet.stats?.strength??0,dex:sheet.stats?.dexterity??0,
    vit:sheet.stats?.vitality??0,ins:sheet.stats?.insight??0,
    tough:sheet.socialStats?.tough??0,cool:sheet.socialStats?.cool??0,
    beauty:sheet.socialStats?.beauty??0,cute:sheet.socialStats?.cute??0,
    clever:sheet.socialStats?.clever??0,
  };
}

// Master choices for a requested entry (php lines 62-69): subject must hold,
// otherwise the entry keeps choices=null like the PHP catch(DomainException).
async function entryChoices(db:D1Database,campaign:string,row:EntryRow){
  try{
    const ownerRank=await ownerRankIndexFor(db,campaign,row.trainer);
    const subject=await db.prepare(`SELECT 1 AS available FROM roster r,json_each(r.state,'$.pokemon') p
      WHERE r.campaign=? AND r.trainer=? AND ${subjectGuard(ownerRank)} AND CAST(p.value->>'$.values.dbId' AS INTEGER)=? LIMIT 1`)
      .bind(campaign,row.trainer,campaign,row.trainer,row.pokemon).first();
    if(!subject)return null;
    const pokemonProfile=await db.prepare(`SELECT p.profile,g.profile progression,k.effects,k.hour
      FROM profiles p
      LEFT JOIN item_progression g ON g.campaign=p.campaign AND g.subject=p.pokemon AND g.kind='pokemon'
      LEFT JOIN campaign_clock k ON k.campaign=p.campaign WHERE p.campaign=? AND p.pokemon=?`)
      .bind(campaign,row.pokemon).first<{profile:string;progression:string|null;effects:string|null;hour:number|null}>();
    const device=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins}
      WHERE r.campaign=? AND r.trainer=?`).bind(campaign,String(row.trainer)).first<RollProfile>();
    const sheet=device?trainerRollSheet(device,String(row.trainer)):null;
    if(!pokemonProfile||!sheet)return null;
    return {
      pokemon:{attributes:pokemonAttributes(pokemonProfile,row.pokemon),skills:pokemonSkillKeys},
      trainer:{attributes:trainerAttributes(sheet),skills:trainerSkillKeys},
    };
  }catch{return null;}
}

// pokelar_as_session_projection plus the catalog-only suspended flag.
async function entryView(db:D1Database,campaign:string,root:RootRow,r:EntryRow,master:boolean){
  let rosterState:State|null=null;
  if(r.roster_state!==null)try{rosterState=JSON.parse(r.roster_state) as State;}catch{rosterState=null;}
  const will={
    pokemon:rosterState?Math.max(0,rosterState.pokemon.find(entry=>entry.values.dbId===r.pokemon)?.values.willCurrent??0):0,
    trainer:rosterState?Math.max(0,rosterState.trainer.willCurrent??0):0,
  };
  const view:Record<string,unknown>={
    id:r.id,pokemonId:r.pokemon,pokemonName:r.pokemon_name,trainerName:r.trainer_name,will,
    day:r.canonical_day,status:r.status,revision:String(r.revision),description:r.description,
    approval:r.approval_json===null?null:JSON.parse(r.approval_json),session:null,
  };
  if(r.operation_id!==null){
    if(r.operation_kind!=='pokemon_training')err('sessionReconcile');
    const step=await db.prepare('SELECT step_no,status,result_json FROM as_session_steps WHERE campaign=? AND operation=? ORDER BY step_no DESC LIMIT 1')
      .bind(campaign,r.operation_id).first<{step_no:number;status:string;result_json:string}>();
    if(!step||step.status!==r.operation_status)err('sessionReconcile');
    const control=await db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?')
      .bind(campaign,r.operation_id).first<AsSessionControlRow>();
    // pokelar_as_control_row: a started operation without its control row is
    // a reconcile error, not a suspended session (the table always exists on
    // D1, so the PHP control_ready check is a no-op here).
    if(r.operation_status==='started'&&!control)err('sessionAuthMissing');
    view.session={ok:true,id:r.operation_id,kind:'pokemon_training',day:r.operation_day,costUT:r.cost_ut??0,
      revision:step.step_no,status:step.status,result:JSON.parse(step.result_json),
      suspended:r.operation_status==='started'&&(!control||await controlBlocked(db,campaign,r.trainer,control,root))};
  }
  if(master&&r.status==='requested')view.choices=await entryChoices(db,campaign,r);
  return view;
}

export async function trainingCatalog(db:D1Database,member:Member,account:string,masterRoute=false){
  // PHP line 78: the route role must match the caller role exactly.
  const master=masterRoute?member.role==='master':member.role==='trainer';
  if(!master)fail(403,'ACCESS_DENIED',TRAINING_ERRORS.accessDenied[1]);
  const campaign=member.campaignId;
  const root=await db.prepare('SELECT c.status,k.hour FROM campaigns c LEFT JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?')
    .bind(campaign).first<RootRow>();
  if(!root)err('campaignMissing');
  const day=dayFromHour(root.hour);
  let trainerId:number|null=null;
  if(!master){
    if(!member.trainerId||member.status!=='active')fail(403,'TRAINER_REQUIRED');
    trainerId=Number(member.trainerId);
    const trainer=await db.prepare(`SELECT t.id FROM trainers t WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`)
      .bind(campaign,trainerId).first();
    if(!trainer)err('trainerUnavailable');
  }
  // pokelar_as_read_day projection for trainers, null for masters.
  let budget:unknown=null;
  if(!master&&trainerId!==null){
    if(day===null)budget={ok:true,trainerId,day:null,available:false,window:null,budget:null};
    else{
      const window=await trainingWindow(db,campaign,day);
      const dayBudget=await trainingBudget(db,campaign,trainerId,day);
      budget={ok:true,trainerId,day,available:root.status==='active'&&window.enabled&&dayBudget.enabled,window,budget:dayBudget};
    }
  }
  const pokemon:PokemonListRow[]=[];
  if(!master&&day!==null&&trainerId!==null){
    const ownerRank=await ownerRankIndexFor(db,campaign,trainerId);
    const rows=await db.prepare(`SELECT CAST(p.value->>'$.values.dbId' AS INTEGER) id,
      coalesce(h.name,pf.profile->>'$.name','Pokémon') name,
      pf.profile->>'$.species' species,pf.profile->>'$.dexNumber' dexNumber,
      pf.profile->>'$.types' types,pf.profile->>'$.rank' rank
      FROM roster r,json_each(r.state,'$.pokemon') p
      LEFT JOIN holders h ON h.campaign=r.campaign AND h.trainer=r.trainer AND h.pokemon=CAST(p.value->>'$.values.dbId' AS INTEGER)
      LEFT JOIN profiles pf ON pf.campaign=r.campaign AND pf.pokemon=CAST(p.value->>'$.values.dbId' AS INTEGER)
      WHERE r.campaign=? AND r.trainer=? AND ${subjectGuard(ownerRank)}
      AND CAST(p.value->>'$.values.dbId' AS INTEGER)>0
      AND (p.value->>'$.values.isReserve' IS NULL OR p.value->>'$.values.isReserve' IN (0,'false','0'))
      AND CAST(p.value->>'$.values.hpCurrent' AS INTEGER)>0
      AND NOT EXISTS(SELECT 1 FROM as_training_entries e
        LEFT JOIN as_operations o ON o.campaign=e.campaign AND o.id=e.operation
        LEFT JOIN as_session_control ctl ON ctl.campaign=e.campaign AND ctl.operation=e.operation
        WHERE e.campaign=r.campaign AND e.pokemon=CAST(p.value->>'$.values.dbId' AS INTEGER)
          AND (e.charged_day=? OR ctl.execution_day=? OR o.status='started'))
      ORDER BY id`).bind(campaign,trainerId,campaign,trainerId,day,day).all<PokemonListRow>();
    pokemon.push(...rows.results);
  }
  const entries:Record<string,unknown>[]=[];
  if(master){
    // PHP line 49: requested/started entries first (no limit), then up to 100
    // closed entries, newest batch first (uuid ids have no insertion order).
    const open=await db.prepare(`${entrySelect} WHERE e.campaign=? AND (e.canonical_day=? OR o.status='started')
      AND (e.status='requested' OR o.status='started') ORDER BY b.rowid DESC,e.rowid DESC`).bind(campaign,day).all<EntryRow>();
    const closed=await db.prepare(`${entrySelect} WHERE e.campaign=? AND (e.canonical_day=? OR o.status='started')
      AND e.status<>'requested' AND (o.status IS NULL OR o.status<>'started') ORDER BY b.rowid DESC,e.rowid DESC LIMIT 100`).bind(campaign,day).all<EntryRow>();
    for(const row of [...open.results,...closed.results])entries.push(await entryView(db,campaign,root,row,true));
  }else{
    const rows=await db.prepare(`${entrySelect} WHERE e.campaign=? AND (e.canonical_day=? OR o.status='started')
      AND b.trainer=? AND b.actor=? ORDER BY b.rowid DESC,e.rowid DESC LIMIT 100`)
      .bind(campaign,day,trainerId,account).all<EntryRow>();
    for(const row of rows.results)entries.push(await entryView(db,campaign,root,row,false));
  }
  return {ok:true,ready:true,day,writable:root.status==='active',entries,pokemon,budget};
}