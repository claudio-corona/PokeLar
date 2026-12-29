// Pokémon Training (S01) core: single-subject validation, training pool and
// the R05.1b session engine (start/advance/control/reconcile + begin_locked +
// lock lifecycle). Mirrors pokelar_as_training_subject()/pokelar_as_training_test()/
// pokelar_training_pool() from public/api/campaign_activity_training.php,
// public/api/progression.php and the session engine of campaign_activity_
// sessions.php/control.php/operations.php. D1 has no FOR UPDATE, so the guards
// run without row locks; the trainer archive state is not checked (no
// Cloudflare flow sets it — activity-day.ts precedent). Willpower, TP history
// and the request/decide/start endpoints land in later tasks (see
// TRAINING_IMPLEMENTATION_STATUS.md §6).

import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {trainerInBattle} from './locations.ts';
import {trainerRollSheet,profileColumns,profileJoins,type RollProfile} from './entity-rolls.ts';
import {skillValue,trainerSkillEntries,type SkillKey} from '../src/data/pokeroleSkills.ts';
import {pokemonAttributes,trainerAttributes,pokemonSkillKeys,trainerSkillKeys,dayFromHour,trainingWindow,trainingBudget,controlBlocked} from './training-catalog.ts';
import {canonicalActivityCommandJson,isValidActivityRequestKey} from './battle-activity-operations-helpers.ts';
import {TRAINING_ERRORS,TRAINING_COST_UT,TRAINING_MODIFIER_MAX,TRAINING_NOTE_MAX,TRAINING_POOL_MAX,TRAINING_RANK_BONUS,TRAINING_RANK_BONUS_THRESHOLD,
  type AsOperationRow,type AsParticipantRow,type AsSessionControlRow,type AsSessionStepRow,type AsTrainingEntryRow,
  type SessionProjection,type TrainingApproval,type TrainingObedience,type TrainingOperationStatus,type TrainingSessionState,type TrainingTest} from './training-types.ts';

function err(key:keyof typeof TRAINING_ERRORS):never{
  return fail(TRAINING_ERRORS[key][0],key.toUpperCase(),TRAINING_ERRORS[key][1]);
}

export type TrainingSubject={
  trainer:{id:number;rank:number|null};
  pokemon:{id:number;rank:number|null};
  obedience:TrainingObedience;
};

// pokelar_as_training_subject: PG trainer and an active, non-reserve pokemon
// with hp, both in battle-free positions at the same location (follow/stay
// mode), with a defined rank and no extreme disobedience. The species row PHP
// returns is not needed here: Cloudflare traits come from the projected card
// profile (no species base_stats fallback, see status doc §6).
export async function trainingSubject(db:D1Database,campaign:string,trainerId:number,pokemonId:number):Promise<TrainingSubject>{
  const trainer=await db.prepare(`SELECT t.id FROM trainers t WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`)
    .bind(campaign,trainerId).first();
  const pokemon=await db.prepare(`SELECT p.value FROM roster r,json_each(r.state,'$.pokemon') p
    WHERE r.campaign=? AND r.trainer=? AND CAST(p.value->>'$.values.dbId' AS INTEGER)=?
      AND (p.value->>'$.values.isReserve' IS NULL OR p.value->>'$.values.isReserve' IN ('false','0'))
      AND CAST(p.value->>'$.values.hpCurrent' AS INTEGER)>0`)
    .bind(campaign,trainerId,pokemonId).first();
  if(!trainer||!pokemon)err('pokemonUnavailable');
  const trainerPosition=await db.prepare('SELECT location FROM scene_positions WHERE campaign=? AND trainer=?')
    .bind(campaign,trainerId).first<{location:number|null}>();
  const pokemonPosition=await db.prepare(`SELECT pos.value->>'$.location_id' location,pos.value->>'$.pokemon_mode' mode
    FROM scene_master_state ms,json_each(ms.data,'$.positions') pos
    WHERE ms.campaign=? AND CAST(pos.value->>'$.pokemon_id' AS INTEGER)=? LIMIT 1`)
    .bind(campaign,pokemonId).first<{location:string;mode:string}>();
  if(!trainerPosition?.location||!pokemonPosition||Number(pokemonPosition.location)!==trainerPosition.location||
    !['follow','stay'].includes(pokemonPosition.mode))err('pokemonAbsent');
  // trainerInBattle contributes two positional binds (campaign, trainer);
  // scene_battle_subjects covers the pokemon side of the PHP check.
  const battle=await db.prepare(`SELECT 1 WHERE ${trainerInBattle}
    OR EXISTS(SELECT 1 FROM scene_battle_subjects sbs
      WHERE sbs.campaign=? AND sbs.kind='pokemon' AND sbs.subject=?) LIMIT 1`)
    .bind(campaign,trainerId,campaign,pokemonId).first();
  if(battle)err('trainerInBattle');
  const ranks=await db.prepare(`SELECT pf.rank_index pokemonRank,s.rank_index ownerRank
    FROM profiles pf JOIN team_settings s ON s.campaign=pf.campaign AND s.trainer=?
    WHERE pf.campaign=? AND pf.pokemon=?`)
    .bind(campaign,trainerId,campaign,pokemonId).first<{pokemonRank:number|null;ownerRank:number|null}>();
  // pokelar_disobedience: diff 0 → none, 1 → low, higher → high; undefined
  // ranks mean undefined obedience. Only none/low pass.
  if(!ranks||ranks.pokemonRank===null||ranks.ownerRank===null)err('obedienceUndefined');
  const diff=Math.max(0,ranks.pokemonRank-ranks.ownerRank);
  if(diff>1)err('obedienceUndefined');
  return {trainer:{id:trainerId,rank:ranks.ownerRank},pokemon:{id:pokemonId,rank:ranks.pokemonRank},
    obedience:diff===0?'none':'low'};
}

// pokelar_as_training_unused: a pokemon already charged today, scheduled for
// execution today, or locked in a started operation cannot be trained again.
export async function trainingUnused(db:D1Database,campaign:string,pokemonId:number,day:number){
  const row=await db.prepare(`SELECT e.id FROM as_training_entries e
    LEFT JOIN as_operations o ON o.campaign=e.campaign AND o.id=e.operation
    LEFT JOIN as_session_control ctl ON ctl.campaign=e.campaign AND ctl.operation=e.operation
    WHERE e.campaign=? AND e.pokemon=? AND (e.charged_day=? OR ctl.execution_day=? OR o.status='started') LIMIT 1`)
    .bind(campaign,pokemonId,day,day).first();
  if(row)err('pokemonBusy');
}

// pokelar_as_training_test + pokelar_training_pool: the test keys must stay
// inside attribute/skill/modifier with an integer modifier within ±50, the
// subject must hold the requested attribute and a skill of its progression
// list (strict, canonical keys only), and the pool (projected attribute +
// skill value + rank bonus + modifier) must stay within 0..50.
export async function trainingTest(db:D1Database,campaign:string,subject:TrainingSubject,test:unknown,pokemon:boolean){
  if(!test||typeof test!=='object'||Array.isArray(test)||
    Object.keys(test).some(key=>!['attribute','skill','modifier'].includes(key)))err('invalidTest');
  const shape=test as TrainingTest;
  const modifier=shape.modifier;
  if(typeof modifier!=='number'||!Number.isInteger(modifier)||
    modifier<-TRAINING_MODIFIER_MAX||modifier>TRAINING_MODIFIER_MAX)err('invalidTest');
  const allowed=pokemon?pokemonSkillKeys:trainerSkillKeys;
  let attributes:Record<string,number>,points:number,rank:number|null;
  if(pokemon){
    const row=await db.prepare(`SELECT p.profile,g.profile progression,k.effects,k.hour
      FROM profiles p
      LEFT JOIN item_progression g ON g.campaign=p.campaign AND g.subject=p.pokemon AND g.kind='pokemon'
      LEFT JOIN campaign_clock k ON k.campaign=p.campaign
      WHERE p.campaign=? AND p.pokemon=?`)
      .bind(campaign,subject.pokemon.id).first<{profile:string;progression:string|null;effects:string|null;hour:number|null}>();
    // A pokemon without a card profile cannot build traits: PHP would reject
    // the attribute lookup (skillNotAllowed) on the broken projection.
    if(!row)err('skillNotAllowed');
    attributes=pokemonAttributes(row,subject.pokemon.id);
    const profile=JSON.parse(row.profile) as {skills?:Record<string,unknown>};
    points=skillValue(profile.skills??{},shape.skill as SkillKey);
    rank=subject.pokemon.rank;
  }else{
    const device=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins}
      WHERE r.campaign=? AND r.trainer=?`).bind(campaign,subject.trainer.id).first<RollProfile>();
    const sheet=device?trainerRollSheet(device,String(subject.trainer.id)):null;
    if(!sheet)err('skillNotAllowed');
    attributes=trainerAttributes(sheet);
    points=trainerSkillEntries(sheet).find(entry=>entry.key===shape.skill)?.value??0;
    rank=subject.trainer.rank;
  }
  if(typeof shape.attribute!=='string'||!Object.hasOwn(attributes,shape.attribute)||
    typeof shape.skill!=='string'||!allowed.includes(shape.skill as SkillKey))err('skillNotAllowed');
  const bonus=rank!==null&&rank>=TRAINING_RANK_BONUS_THRESHOLD?TRAINING_RANK_BONUS:0;
  const pool=attributes[shape.attribute]+points+bonus+modifier;
  if(pool<0||pool>TRAINING_POOL_MAX)err('invalidReserve');
  return pool;
}

// ── R05.1b session engine ───────────────────────────────────────────────────
// PHP savepoints become single D1 batches: the first statement is an anchor
// INSERT ... SELECT whose WHERE holds every precondition as an EXISTS guard
// (ON CONFLICT DO NOTHING absorbs the race), and every later write is gated on
// the anchor row — the foraging-resolve.ts idiom. A batch that loses the race
// changes nothing; the post-batch replay lookup by (actor, request_key) then
// tells a genuine replay from a stolen step slot.

function camUint(value:unknown):string|null{
  return typeof value==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(value)&&BigInt(value)<=18446744073709551615n?value:null;
}

type SessionRoot={status:string;hour:number|null};

async function trainingRoot(db:D1Database,campaign:string):Promise<SessionRoot>{
  const root=await db.prepare('SELECT c.status,k.hour FROM campaigns c LEFT JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?')
    .bind(campaign).first<SessionRoot>();
  if(!root)err('campaignMissing');
  return root!;
}

// pokelar_as_assert_no_battle (trainer side): an active/paused encounter with
// the trainer participating, or the trainer registered as a battle subject.
async function assertNoBattle(db:D1Database,campaign:string,trainer:number){
  const busy=await db.prepare(`SELECT 1 WHERE ${trainerInBattle}
    OR EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?) LIMIT 1`)
    .bind(campaign,trainer,campaign,trainer).first();
  if(busy)err('trainerInBattle');
}

// pokelar_as_session_projection.
const sessionProjection=(row:AsOperationRow,step:AsSessionStepRow):SessionProjection=>({
  ok:true,id:row.id,kind:row.kind,day:row.canonical_day,costUT:row.cost_ut,
  revision:step.step_no,status:step.status,result:JSON.parse(step.result_json)});

const stepWritten=`EXISTS(SELECT 1 FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=? AND actor=? AND request_key=?)`;
const stepGuardBinds=(campaign:string,id:string,stepNo:number,actor:string,requestKey:string)=>[campaign,id,stepNo,actor,requestKey];

export type SessionApplyContext={
  campaign:string;trainer:number;row:AsOperationRow;control:AsSessionControlRow;day:number;state:TrainingSessionState;
  stepNo:number;actor:string;requestKey:string;
};
export type SessionApplyOutcome={
  status:TrainingOperationStatus;
  result:TrainingSessionState;
  // Extra writes appended to the same atomic batch. They must carry their own
  // guard, typically stepWritten bound with stepGuardBinds(), so a batch that
  // loses the step-slot race cannot apply them.
  writes?:D1PreparedStatement[];
};
export type SessionReconcileContext={
  campaign:string;trainer:number;row:AsOperationRow;control:AsSessionControlRow;latest:AsSessionStepRow;day:number|null;
  action:'resume'|'force_close';reason:string|undefined;
};

// pokelar_as_session_start (kind pokemon_training): command validation, replay
// of an identical request, then one batch locking budget, sibling controls,
// operation, participant, control, entry link, step 0 and the deletion lock.
export async function trainingSessionStart(db:D1Database,member:Member,actor:string,requestKey:unknown,command:unknown):Promise<SessionProjection>{
  if(!command||typeof command!=='object'||Array.isArray(command)||
    Object.keys(command).some(key=>!['day','windowRevision','budgetRevision','entryId','entryRevision'].includes(key))||
    typeof(command as Record<string,unknown>).entryId!=='string'||typeof(command as Record<string,unknown>).entryRevision!=='string')
    err('invalidTraining');
  const cmd=command as Record<string,unknown>;
  if(!isValidActivityRequestKey(requestKey))err('invalidRequestKey');
  if(!Number.isInteger(cmd.day)||(cmd.day as number)<0||!camUint(cmd.windowRevision)||!camUint(cmd.budgetRevision))err('invalidContext');
  const day=cmd.day as number,entryId=cmd.entryId as string,entryRevision=cmd.entryRevision as string;
  const canonical=canonicalActivityCommandJson('pokemon_training',cmd);
  if(!canonical.ok)err('commandNotNormalized');
  const payloadHash=await hash(canonical.payload);
  if(member.role!=='trainer'||!member.trainerId)err('accessDenied');
  const trainer=Number(member.trainerId),campaign=member.campaignId;
  const root=await trainingRoot(db,campaign);
  if(root.status!=='active')err('campaignUnavailable');
  const existing=await db.prepare('SELECT * FROM as_operations WHERE campaign=? AND actor=? AND request_key=?')
    .bind(campaign,actor,requestKey).first<AsOperationRow>();
  if(existing){
    if(existing.trainer!==trainer||existing.kind!=='pokemon_training'||existing.payload_hash!==payloadHash)err('requestUsed');
    const step=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
      .bind(campaign,existing.id,actor,requestKey).first<AsSessionStepRow>();
    if(!step||step.step_no!==0||step.payload_hash!==payloadHash)err('sessionReconcile');
    return sessionProjection(existing,step);
  }
  if(dayFromHour(root.hour)!==day)err('dayChanged');
  const window=await trainingWindow(db,campaign,day);
  const budget=await trainingBudget(db,campaign,trainer,day);
  if(!window.enabled||!budget.enabled)err('secondaryClosed');
  if(window.revision!==cmd.windowRevision||budget.revision!==cmd.budgetRevision)err('sessionContextChanged');
  const busy=await db.prepare(`SELECT 1 FROM as_operations WHERE campaign=? AND trainer=? AND status='started' AND kind<>'pokemon_training' LIMIT 1`)
    .bind(campaign,trainer).first();
  if(busy)err('trainerBusy');
  await assertNoBattle(db,campaign,trainer);
  // prepare callback: the approved entry must still match trainer, actor,
  // revision, canonical day and batch context revision.
  const entry=await db.prepare(`SELECT e.*,b.trainer batch_trainer,b.actor batch_actor,b.context_revision
    FROM as_training_entries e JOIN as_training_batches b ON b.campaign=e.campaign AND b.id=e.batch
    WHERE e.campaign=? AND e.id=?`).bind(campaign,entryId)
    .first<AsTrainingEntryRow&{batch_trainer:number;batch_actor:string;context_revision:string}>();
  if(!entry||entry.batch_trainer!==trainer||entry.batch_actor!==actor)err('entryUnavailable');
  if(entry.status!=='approved'||String(entry.revision)!==entryRevision||entry.canonical_day!==day||entry.context_revision!==member.revision)
    err('authorizationStale');
  const approval=JSON.parse(entry.approval_json??'null') as TrainingApproval|null;
  if(!approval||!approval.pokemonTest||!approval.trainerTest)err('authorizationStale');
  const subject=await trainingSubject(db,campaign,trainer,entry.pokemon);
  await trainingUnused(db,campaign,entry.pokemon,day);
  const pool=await trainingTest(db,campaign,subject,approval.pokemonTest,true);
  await trainingTest(db,campaign,subject,approval.trainerTest,false);
  if(TRAINING_COST_UT>budget.remainingUT)err('insufficientUT');
  const id=crypto.randomUUID();
  const state:TrainingSessionState={pokemonId:entry.pokemon,activity:approval.activity,difficulty:approval.difficulty,
    phase:'pokemon',attempt:1,test:approval.pokemonTest,pool,rolls:[],reducedAward:subject.obedience==='low',earned:0};
  const stepResult=JSON.stringify(state);
  const written=`EXISTS(SELECT 1 FROM as_operations WHERE campaign=? AND id=?)`;
  const writes=[
    // Anchor: every start precondition re-evaluated atomically at batch time.
    db.prepare(`INSERT INTO as_operations(id,campaign,trainer,canonical_day,actor,request_key,payload_hash,kind,status,cost_ut)
      SELECT ?,?,?,?,?,?,?,'started',?
      WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer' AND status='active' AND revision=?)
      AND EXISTS(SELECT 1 FROM as_training_entries e JOIN as_training_batches b ON b.campaign=e.campaign AND b.id=e.batch
        WHERE e.campaign=? AND e.id=? AND e.status='approved' AND e.revision=? AND e.canonical_day=? AND b.trainer=? AND b.actor=? AND b.context_revision=?)
      AND EXISTS(SELECT 1 FROM activity_windows WHERE campaign=? AND day=? AND enabled=1 AND revision=?)
      AND EXISTS(SELECT 1 FROM activity_budgets WHERE campaign=? AND trainer=? AND day=? AND enabled=1 AND revision=? AND budget-spent>=?)
      AND EXISTS(SELECT 1 FROM trainers t WHERE t.campaign=? AND t.id=? AND t.trainerType='PG')
      AND NOT (${trainerInBattle})
      AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?)
      AND NOT EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=? AND o.trainer=? AND o.status='started' AND o.kind<>'pokemon_training')
      AND NOT EXISTS(SELECT 1 FROM as_training_entries e2
        LEFT JOIN as_operations o2 ON o2.campaign=e2.campaign AND o2.id=e2.operation
        LEFT JOIN as_session_control c2 ON c2.campaign=e2.campaign AND c2.operation=e2.operation
        WHERE e2.campaign=? AND e2.pokemon=? AND (e2.charged_day=? OR c2.execution_day=? OR o2.status='started'))
      ON CONFLICT(campaign,actor,request_key) DO NOTHING`)
      .bind(id,campaign,trainer,day,actor,requestKey,payloadHash,TRAINING_COST_UT,
        campaign,actor,String(trainer),member.revision,
        campaign,entryId,entry.revision,day,trainer,actor,member.revision,
        campaign,day,Number(cmd.windowRevision),
        campaign,trainer,day,Number(cmd.budgetRevision),TRAINING_COST_UT,
        campaign,trainer,
        campaign,trainer,campaign,trainer,
        campaign,trainer,
        campaign,entry.pokemon,day,day,entry.pokemon),
    // begin_locked: budget debit (no revision guard — the anchor EXISTS guards
    // were evaluated in the same batch).
    db.prepare(`UPDATE activity_budgets SET spent=spent+?,revision=revision+1
      WHERE campaign=? AND trainer=? AND day=? AND ${written}`)
      .bind(TRAINING_COST_UT,campaign,trainer,day,campaign,id),
    // begin_locked sibling refresh (parallelTraining): open training sessions
    // of the same trainer/day follow the new budget revision.
    db.prepare(`UPDATE as_session_control SET budget_revision=(SELECT revision FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?)
      WHERE campaign=? AND interruption IS NULL AND execution_day=? AND budget_revision=? AND window_revision=?
      AND EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=as_session_control.campaign AND o.id=as_session_control.operation
        AND o.trainer=? AND o.kind='pokemon_training' AND o.status='started')
      AND ${written}`)
      .bind(campaign,trainer,day,campaign,day,Number(cmd.budgetRevision),Number(cmd.windowRevision),trainer,campaign,id),
    db.prepare(`INSERT INTO as_participants(campaign,operation,canonical_day,trainer,participation_role,debit_ut,open_trainer)
      SELECT ?,?,?,?,?,?,NULL WHERE ${written}`)
      .bind(campaign,id,day,trainer,'principal',TRAINING_COST_UT,campaign,id),
    // control_start: window revision pre-debit, budget revision post-debit.
    db.prepare(`INSERT INTO as_session_control(campaign,operation,canonical_day,execution_day,window_revision,budget_revision,requires_device)
      SELECT ?,?,?,?,?,(SELECT revision FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?),0 WHERE ${written}`)
      .bind(campaign,id,day,day,Number(cmd.windowRevision),campaign,trainer,day,campaign,id),
    db.prepare(`UPDATE as_training_entries SET status='started',operation=?,charged_day=?,revision=revision+1
      WHERE campaign=? AND id=? AND status='approved' AND ${written}`)
      .bind(id,day,campaign,entryId,campaign,id),
    db.prepare(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json)
      SELECT ?,?,?,?,?,?,?,?,'started',? WHERE ${written}`)
      .bind(campaign,id,day,0,actor,requestKey,payloadHash,stepResult,campaign,id),
    // Lock lifecycle: the deletion guard on admin_pokemon now has its writer.
    db.prepare(`INSERT INTO pokemon_training_locks(campaign,pokemon) SELECT ?,? WHERE ${written}`)
      .bind(campaign,entry.pokemon,campaign,id),
  ];
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_operations WHERE campaign=? AND actor=? AND request_key=?')
      .bind(campaign,actor,requestKey).first<AsOperationRow>();
    if(raced){
      if(raced.trainer!==trainer||raced.kind!=='pokemon_training'||raced.payload_hash!==payloadHash)err('requestUsed');
      const step=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
        .bind(campaign,raced.id,actor,requestKey).first<AsSessionStepRow>();
      if(!step||step.step_no!==0||step.payload_hash!==payloadHash)err('sessionReconcile');
      return sessionProjection(raced,step);
    }
    err('sessionContextChanged');
  }
  return {ok:true,id,kind:'pokemon_training',day,costUT:TRAINING_COST_UT,revision:0,status:'started',result:state};
}

// pokelar_as_session_advance: validates the command, replays an identical
// request, checks the open session (latest step, control, day, window, budget,
// participation, battle), runs the domain apply callback and appends the next
// step — plus terminal operation/participant/lock writes when the domain ends
// the session — in one batch.
export async function trainingSessionAdvance(db:D1Database,member:Member,actor:string,sessionId:unknown,requestKey:unknown,command:unknown,
  apply:(context:SessionApplyContext)=>Promise<SessionApplyOutcome>):Promise<SessionProjection>{
  if(!isValidActivityRequestKey(requestKey))err('invalidRequestKey');
  const id=camUint(sessionId);
  const cmd=command&&typeof command==='object'&&!Array.isArray(command)?command as Record<string,unknown>:null;
  if(!id||id==='0'||!cmd||typeof cmd.revision!=='number'||!Number.isInteger(cmd.revision)||cmd.revision<0||!camUint(cmd.windowRevision))
    err('invalidSessionContext');
  const revision=cmd.revision as number;
  const canonical=canonicalActivityCommandJson(`session-step:${id}`,cmd);
  if(!canonical.ok)err('commandNotNormalized');
  const payloadHash=await hash(canonical.payload);
  if(member.role!=='trainer'||!member.trainerId)err('accessDenied');
  const trainer=Number(member.trainerId),campaign=member.campaignId;
  const root=await trainingRoot(db,campaign);
  if(root.status!=='active')err('campaignUnavailable');
  const row=await db.prepare(`SELECT * FROM as_operations WHERE campaign=? AND trainer=? AND id=? AND kind IN ('repair','pokemon_training')`)
    .bind(campaign,trainer,id).first<AsOperationRow>();
  if(!row)err('sessionUnavailable');
  const replayed=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
    .bind(campaign,id,actor,requestKey).first<AsSessionStepRow>();
  if(replayed){
    if(replayed.payload_hash!==payloadHash)err('requestUsed');
    return sessionProjection(row,replayed);
  }
  const latest=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? ORDER BY step_no DESC LIMIT 1')
    .bind(campaign,id).first<AsSessionStepRow>();
  if(!latest||latest.status!==row.status||row.status!=='started'||latest.step_no!==revision||revision>=2147483647)err('sessionTerminated');
  const control=await db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?')
    .bind(campaign,id).first<AsSessionControlRow>();
  if(!control)err('sessionAuthMissing');
  if(await controlBlocked(db,campaign,trainer,control,root))err('sessionSuspended');
  const day=control.execution_day;
  if(dayFromHour(root.hour)!==day)err('dayChanged');
  const window=await trainingWindow(db,campaign,day);
  const budget=await trainingBudget(db,campaign,trainer,day);
  if(!window.enabled||!budget.enabled)err('sessionSuspendedSoft');
  if(window.revision!==cmd.windowRevision)err('windowChanged');
  const participant=await db.prepare(`SELECT * FROM as_participants WHERE campaign=? AND operation=? AND trainer=? AND participation_role='principal'`)
    .bind(campaign,id,trainer).first<AsParticipantRow>();
  if(!participant||participant.debit_ut!==row.cost_ut)err('participationReconcile');
  await assertNoBattle(db,campaign,trainer);
  const state=JSON.parse(latest.result_json) as TrainingSessionState;
  const outcome=await apply({campaign,trainer,row,control,day,state,stepNo:revision+1,actor,requestKey});
  if(!['started','succeeded','failed'].includes(outcome.status))err('sessionTerminated');
  const stepNo=revision+1,stepResult=JSON.stringify(outcome.result);
  const written=`EXISTS(SELECT 1 FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=? AND actor=? AND request_key=?)`;
  const writes=[
    db.prepare(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=? AND o.id=? AND o.trainer=? AND o.status='started' AND o.kind IN ('repair','pokemon_training'))
      AND (SELECT MAX(step_no) FROM as_session_steps WHERE campaign=? AND operation=?)=?
      AND EXISTS(SELECT 1 FROM as_session_control c WHERE c.campaign=? AND c.operation=? AND c.interruption IS NULL
        AND (SELECT status FROM campaigns WHERE id=?)='active'
        AND (SELECT hour FROM campaign_clock WHERE campaign=?)>=c.execution_day*24
        AND (SELECT hour FROM campaign_clock WHERE campaign=?)<(c.execution_day+1)*24
        AND EXISTS(SELECT 1 FROM activity_windows w WHERE w.campaign=? AND w.day=c.execution_day AND w.enabled=1 AND w.revision=c.window_revision)
        AND EXISTS(SELECT 1 FROM activity_budgets b WHERE b.campaign=? AND b.trainer=? AND b.day=c.execution_day AND b.enabled=1 AND b.revision=c.budget_revision)
        AND (c.requires_device=0 OR EXISTS(SELECT 1 FROM batteries bt WHERE bt.campaign=? AND bt.trainer=? AND bt.charge>0 AND bt.charge<=100)))
      AND EXISTS(SELECT 1 FROM activity_windows w2 WHERE w2.campaign=? AND w2.day=? AND w2.enabled=1 AND w2.revision=?)
      AND EXISTS(SELECT 1 FROM activity_budgets b2 WHERE b2.campaign=? AND b2.trainer=? AND b2.day=? AND b2.enabled=1)
      AND EXISTS(SELECT 1 FROM as_participants p WHERE p.campaign=? AND p.operation=? AND p.trainer=? AND p.participation_role='principal' AND p.debit_ut=?)
      AND NOT (${trainerInBattle})
      AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?)
      ON CONFLICT DO NOTHING`)
      .bind(campaign,id,row.canonical_day,stepNo,actor,requestKey,payloadHash,outcome.status,stepResult,
        campaign,id,trainer,
        campaign,id,revision,
        campaign,id,campaign,campaign,campaign,
        campaign,campaign,trainer,campaign,campaign,
        campaign,day,Number(cmd.windowRevision),
        campaign,trainer,day,
        campaign,id,trainer,row.cost_ut,
        campaign,trainer,campaign,trainer),
    ...outcome.writes??[],
  ];
  if(outcome.status!=='started'){
    const entry=await db.prepare('SELECT pokemon FROM as_training_entries WHERE campaign=? AND operation=?')
      .bind(campaign,id).first<{pokemon:number}>();
    writes.push(
      db.prepare(`UPDATE as_operations SET status=?,result_json=? WHERE campaign=? AND id=? AND status='started' AND ${written}`)
        .bind(outcome.status,stepResult,campaign,id,...stepGuardBinds(campaign,id,stepNo,actor,requestKey)),
      db.prepare(`UPDATE as_participants SET open_trainer=NULL WHERE campaign=? AND operation=? AND trainer=? AND ${written}`)
        .bind(campaign,id,trainer,...stepGuardBinds(campaign,id,stepNo,actor,requestKey)),
    );
    if(entry)writes.push(
      db.prepare(`DELETE FROM pokemon_training_locks WHERE campaign=? AND pokemon=? AND ${written}`)
        .bind(campaign,entry.pokemon,...stepGuardBinds(campaign,id,stepNo,actor,requestKey)),
    );
  }
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
      .bind(campaign,id,actor,requestKey).first<AsSessionStepRow>();
    if(raced){
      if(raced.payload_hash!==payloadHash)err('requestUsed');
      return sessionProjection(row,raced);
    }
    err('sessionTerminated');
  }
  return sessionProjection(row,{...latest,step_no:stepNo,status:outcome.status,result_json:stepResult});
}

// pokelar_as_master_reconcile: Master-only resume/force_close of a suspended
// session. The domain callback confirms the canonical state (read-only for
// pokemon_training); resume re-authorizes the unchanged phase, force_close
// closes the operation without awarding anything.
export async function trainingMasterReconcile(db:D1Database,member:Member,actor:string,sessionId:unknown,requestKey:unknown,command:unknown,
  domain:(context:SessionReconcileContext)=>Promise<boolean>):Promise<SessionProjection>{
  if(member.role!=='master'||member.status!=='active')err('reconcileUnavailable');
  const campaign=member.campaignId;
  const root=await trainingRoot(db,campaign);
  if(root.status!=='active')err('reconcileUnavailable');
  if(!actor||actor==='0')err('invalidSession');
  const id=camUint(sessionId);
  if(!id||id==='0')err('invalidSession');
  if(!isValidActivityRequestKey(requestKey))err('invalidRequestKey');
  const cmd=command&&typeof command==='object'&&!Array.isArray(command)?command as Record<string,unknown>:null;
  if(!cmd||Object.keys(cmd).some(key=>!['action','reason','note','revision'].includes(key))||
    typeof cmd.revision!=='number'||!Number.isInteger(cmd.revision)||cmd.revision<0||cmd.revision>=2147483647||
    typeof cmd.note!=='string'||!cmd.note.trim()||cmd.note.length>TRAINING_NOTE_MAX||
    (cmd.action!=='resume'&&cmd.action!=='force_close')||
    (cmd.action==='resume'&&cmd.reason!=='window_or_day')||
    (cmd.action==='force_close'&&!['device_zero','access_revoked','domain_impossible'].includes(String(cmd.reason))))
    err('invalidMasterDecision');
  const action=cmd.action as 'resume'|'force_close',reason=typeof cmd.reason==='string'?cmd.reason:undefined,revision=cmd.revision as number;
  const canonical=canonicalActivityCommandJson(`master-reconcile:${id}`,cmd);
  if(!canonical.ok)err('commandNotNormalized');
  const payloadHash=await hash(canonical.payload);
  const row=await db.prepare(`SELECT * FROM as_operations WHERE campaign=? AND id=? AND kind IN ('repair','pokemon_training')`)
    .bind(campaign,id).first<AsOperationRow>();
  if(!row)err('sessionUnavailable');
  const replayed=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
    .bind(campaign,id,actor,requestKey).first<AsSessionStepRow>();
  if(replayed){
    if(replayed.payload_hash!==payloadHash)err('requestUsed');
    return sessionProjection(row,replayed);
  }
  const control=await db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?')
    .bind(campaign,id).first<AsSessionControlRow>();
  const latest=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? ORDER BY step_no DESC LIMIT 1')
    .bind(campaign,id).first<AsSessionStepRow>();
  if(!control||!latest||row.status!=='started'||latest.status!=='started'||latest.step_no!==revision)err('sessionTerminated');
  const trainer=row.trainer,day=dayFromHour(root.hour);
  if(action==='resume'){
    if(control.interruption!==null||day===null||!(await controlBlocked(db,campaign,trainer,control,root)))err('sessionNotResumable');
    const pg=await db.prepare(`SELECT 1 FROM trainers t WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`).bind(campaign,trainer).first();
    if(!pg)err('trainerUnavailable');
    const window=await trainingWindow(db,campaign,day);
    const budget=await trainingBudget(db,campaign,trainer,day);
    if(!window.enabled||!budget.enabled)err('windowUnavailable');
    if(control.requires_device){
      const powered=await db.prepare('SELECT charge FROM batteries WHERE campaign=? AND trainer=?').bind(campaign,trainer).first<{charge:number|null}>();
      if(!powered||powered.charge===null||powered.charge<=0||powered.charge>100)err('deviceUnavailable');
    }
    await assertNoBattle(db,campaign,trainer);
  }else if(control.interruption!==null&&reason!==control.interruption){
    err('interruptionMismatch');
  }else if(reason==='device_zero'&&control.interruption!=='device_zero'){
    err('batteryNotRecorded');
  }
  const participant=await db.prepare(`SELECT debit_ut FROM as_participants WHERE campaign=? AND operation=? AND trainer=? AND participation_role='principal'`)
    .bind(campaign,id,trainer).first<{debit_ut:number}>();
  if(!participant||participant.debit_ut!==row.cost_ut)err('participationReconcile');
  const confirmed=await domain({campaign,trainer,row,control,latest,day,action,reason});
  if(confirmed!==true)err('canonicalNotConfirmed');
  const written=`EXISTS(SELECT 1 FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=? AND actor=? AND request_key=?)`;
  const resume=action==='resume';
  const result=(resume?JSON.parse(latest.result_json):{...(JSON.parse(latest.result_json) as Record<string,unknown>),forcedClosure:reason}) as TrainingSessionState;
  const stepResult=JSON.stringify(result);
  const status=resume?'started':'failed';
  const writes=[
    // Anchor: the reconcile step slot, guarded on the still-open operation.
    db.prepare(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=? AND o.id=? AND o.status='started')
      AND (SELECT MAX(step_no) FROM as_session_steps WHERE campaign=? AND operation=?)=?
      ON CONFLICT DO NOTHING`)
      .bind(campaign,id,row.canonical_day,revision+1,actor,requestKey,payloadHash,status,stepResult,
        campaign,id,campaign,id,revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1`)
      .bind(campaign,actor,'as.reconcile'),
  ];
  if(resume){
    const window=await trainingWindow(db,campaign,day as number);
    const budget=await trainingBudget(db,campaign,trainer,day as number);
    writes.push(db.prepare(`UPDATE as_session_control SET execution_day=?,window_revision=?,budget_revision=?
      WHERE campaign=? AND operation=? AND ${written}`)
      .bind(day,Number(window.revision),Number(budget.revision),campaign,id,...stepGuardBinds(campaign,id,revision+1,actor,requestKey)));
  }else{
    writes.push(
      db.prepare(`UPDATE as_session_control SET interruption=? WHERE campaign=? AND operation=? AND ${written}`)
        .bind(reason,campaign,id,...stepGuardBinds(campaign,id,revision+1,actor,requestKey)),
      db.prepare(`UPDATE as_operations SET status='failed',result_json=? WHERE campaign=? AND id=? AND status='started' AND ${written}`)
        .bind(stepResult,campaign,id,...stepGuardBinds(campaign,id,revision+1,actor,requestKey)),
      db.prepare(`UPDATE as_participants SET open_trainer=NULL WHERE campaign=? AND operation=? AND trainer=? AND ${written}`)
        .bind(campaign,id,trainer,...stepGuardBinds(campaign,id,revision+1,actor,requestKey)),
    );
    const entry=await db.prepare('SELECT pokemon FROM as_training_entries WHERE campaign=? AND operation=?')
      .bind(campaign,id).first<{pokemon:number}>();
    if(entry)writes.push(db.prepare(`DELETE FROM pokemon_training_locks WHERE campaign=? AND pokemon=? AND ${written}`)
      .bind(campaign,entry.pokemon,...stepGuardBinds(campaign,id,revision+1,actor,requestKey)));
  }
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
      .bind(campaign,id,actor,requestKey).first<AsSessionStepRow>();
    if(raced){
      if(raced.payload_hash!==payloadHash)err('requestUsed');
      return sessionProjection(row,raced);
    }
    err('sessionTerminated');
  }
  return sessionProjection(row,{...latest,step_no:revision+1,status,result_json:stepResult});
}