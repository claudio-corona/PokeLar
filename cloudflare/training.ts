// Pokémon Training (S01) core: single-subject validation, training pool, the
// R05.1b session engine (start/advance/control/reconcile + begin_locked + lock
// lifecycle) and the roll step (dice, Pushing Fate, Willpower recovery, TP
// award and train_roll history). Mirrors pokelar_as_training_subject()/
// pokelar_as_training_test()/pokelar_training_pool()/pokelar_as_training_roll()
// from public/api/campaign_activity_training.php, public/api/activity_will.php,
// public/api/progression.php and the session engine of campaign_activity_
// sessions.php/control.php/operations.php. D1 has no FOR UPDATE, so the guards
// run without row locks; the trainer archive state is not checked (no
// Cloudflare flow sets it — activity-day.ts precedent). The request/decide/
// reconcile endpoints complete the module (see TRAINING_IMPLEMENTATION_STATUS.md).

import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {trainerInBattle} from './locations.ts';
import {progressionRankIndex} from './battle-progression-helpers.ts';
import {trainerRollSheet,profileColumns,profileJoins,type RollProfile} from './entity-rolls.ts';
import {skillValue,trainerSkillEntries,type SkillKey} from '../src/data/pokeroleSkills.ts';
import {pokemonAttributes,trainerAttributes,pokemonSkillKeys,trainerSkillKeys,dayFromHour,trainingWindow,trainingBudget,controlBlocked} from './training-catalog.ts';
import {canonicalActivityCommandJson,isValidActivityRequestKey} from './battle-activity-operations-helpers.ts';
import {countActivitySuccesses} from './battle-craft-rules.ts';
import {applyActivityFateRoll} from './battle-activity-will.ts';
import {draw} from './foraging-resolve.ts';
import {TRAINING_ERRORS,TRAINING_COST_UT,TRAINING_MODIFIER_MAX,TRAINING_NOTE_MAX,TRAINING_POINTS_MAX,TRAINING_POOL_MAX,TRAINING_RANK_BONUS,TRAINING_RANK_BONUS_THRESHOLD,TRAINING_RECOVERY_POINTS,
  type AsOperationRow,type AsParticipantRow,type AsSessionControlRow,type AsSessionStepRow,type AsTrainingBatchRow,type AsTrainingEntryRow,
  type SessionProjection,type TrainingApproval,type TrainingBatchView,type TrainingDecision,type TrainingEntryStatus,type TrainingObedience,type TrainingOperationStatus,type TrainingRollMode,type TrainingRollRecord,type TrainingSessionState,type TrainingTest,type TrainingWillRecovery,type TrainingWillSnapshot} from './training-types.ts';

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
      AND (p.value->>'$.values.isReserve' IS NULL OR p.value->>'$.values.isReserve' IN (0,'false','0'))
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
  // Il rango del proprietario è la colonna autorevole trainers.rank (campo unico);
  // lo specchio team_settings non è più fonte dei cancelli di disobbedienza.
  const ranks=await db.prepare(`SELECT pf.rank_index pokemonRank,tr.rank ownerRank
    FROM profiles pf JOIN trainers tr ON tr.campaign=pf.campaign AND tr.id=?
    WHERE pf.campaign=? AND pf.pokemon=?`)
    .bind(trainerId,campaign,pokemonId).first<{pokemonRank:number|null;ownerRank:string|null}>();
  const ownerRank=ranks?progressionRankIndex(ranks.ownerRank):null;
  // pokelar_disobedience: diff 0 → none, 1 → low, higher → high; undefined
  // ranks mean undefined obedience. Only none/low pass.
  if(!ranks||ranks.pokemonRank===null||ownerRank===null)err('obedienceUndefined');
  const diff=Math.max(0,ranks.pokemonRank-ownerRank);
  if(diff>1)err('obedienceUndefined');
  return {trainer:{id:trainerId,rank:ownerRank},pokemon:{id:pokemonId,rank:ranks.pokemonRank},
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
  stepNo:number;actor:string;requestKey:string;command:Record<string,unknown>;
};
export type SessionApplyOutcome={
  status:TrainingOperationStatus;
  result:TrainingSessionState;
  // Extra writes appended to the same atomic batch. They must carry their own
  // guard, typically stepWritten bound with stepGuardBinds(), so a batch that
  // loses the step-slot race cannot apply them.
  writes?:D1PreparedStatement[];
  // Extra guards appended to the anchor WHERE (params bound last). Domains
  // whose writes must stay consistent with a snapshot read outside the batch
  // (roster revision) add one; the anchor re-evaluates it inside the batch.
  guards?:{sql:string;params:unknown[]};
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
      SELECT ?,?,?,?,?,?,?,'pokemon_training','started',?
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
        campaign,entry.pokemon,day,day),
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
      SELECT ?,?,?,?,?,?,?,'started',? WHERE ${written}`)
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
  const id=typeof sessionId==='string'&&sessionId.trim()&&sessionId.length<=128?sessionId:null;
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
  const outcome=await apply({campaign,trainer,row,control,day,state,stepNo:revision+1,actor,requestKey,command:cmd});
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
      AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?)${outcome.guards?'\n      AND '+outcome.guards.sql:''}
      ON CONFLICT DO NOTHING`)
      .bind(campaign,id,row.canonical_day,stepNo,actor,requestKey,payloadHash,outcome.status,stepResult,
        campaign,id,trainer,
        campaign,id,revision,
        campaign,id,campaign,campaign,campaign,
        campaign,campaign,trainer,campaign,trainer,
        campaign,day,Number(cmd.windowRevision),
        campaign,trainer,day,
        campaign,id,trainer,row.cost_ut,
        campaign,trainer,campaign,trainer,
        ...(outcome.guards?.params??[])),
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
  const id=typeof sessionId==='string'&&sessionId.trim()&&sessionId.length<=128?sessionId:null;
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
      // PHP control.php:129 -> device.php:46 require_power message (the
      // control.php:128 !device_ready branch is a schema gate, always true on D1).
      if(!powered||powered.charge===null||powered.charge<=0||powered.charge>100)err('deviceOff');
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

// pokelar_as_training_reconcile: the training domain decision for the master
// reconcile engine (PHP 220-246). The PHP closure runs inside the savepoint
// with FOR UPDATE locks; on D1 the engine's batch anchor re-evaluates the
// operation/step preconditions, so the closure only reads. The training_ready
// and cutover checks PHP performs are no-ops here (migration 0075 is the
// cutover and the tables always exist — training-catalog.ts precedent).
export async function trainingReconcile(db:D1Database,member:Member,actor:string,sessionId:unknown,requestKey:unknown,command:unknown):Promise<SessionProjection>{
  return trainingMasterReconcile(db,member,actor,sessionId,requestKey,command,async context=>{
    if(context.row.kind!=='pokemon_training')return false;
    const campaign=context.campaign;
    const entry=await db.prepare(`SELECT e.id,e.pokemon,e.approval_json,b.trainer,b.actor,b.context_revision
      FROM as_training_entries e JOIN as_training_batches b ON b.campaign=e.campaign AND b.id=e.batch
      WHERE e.campaign=? AND e.operation=? AND e.status='started'`)
      .bind(campaign,context.row.id).first<{id:string;pokemon:number;approval_json:string|null;trainer:number;actor:string;context_revision:string}>();
    if(!entry)return false;
    // pokelar_as_training_actor_current: the revision triple captured when the
    // request was accepted must still match (membershipSQL composite).
    const access=await db.prepare(`SELECT (a.revision||':'||m.revision||':'||c.revision) current FROM members m
      JOIN accounts a ON a.id=m.account JOIN campaigns c ON c.id=m.campaign
      WHERE m.campaign=? AND m.trainer=? AND m.account=? AND m.revoked=0 AND m.pending=0 AND m.role='trainer' AND a.active=1`)
      .bind(campaign,String(entry.trainer),entry.actor).first<{current:string}>();
    const current=!!access&&access.current===entry.context_revision;
    if(context.action==='force_close'){
      if(context.reason==='access_revoked')return !current;
      if(context.reason!=='domain_impossible')return false;
      // Transferred or owner-archived, not simply absent: the pokemon must no
      // longer sit with an active PG trainer (PHP trainer_pokemon+is_archived).
      const held=await db.prepare(`SELECT 1 FROM holders h
        JOIN trainers t ON t.campaign=h.campaign AND t.id=h.trainer
        LEFT JOIN trainer_sheets s ON s.campaign=h.campaign AND s.trainer=h.trainer
        WHERE h.campaign=? AND h.pokemon=? AND h.trainer=? AND t.trainerType='PG'
        AND coalesce(s.summary->>'$.is_archived','0') NOT IN (1,'1','true')`)
        .bind(campaign,entry.pokemon,entry.trainer).first();
      return !held;
    }
    if(!current)return false;
    const day=context.day;
    if(day===null||day<context.row.canonical_day)return false;
    const clash=await db.prepare(`SELECT 1 FROM as_training_entries e
      LEFT JOIN as_session_control c ON c.campaign=e.campaign AND c.operation=e.operation
      WHERE e.campaign=? AND e.pokemon=? AND e.id<>? AND (e.charged_day=? OR c.execution_day=?)`)
      .bind(campaign,entry.pokemon,entry.id,day,day).first();
    if(clash)return false;
    const subject=await trainingSubject(db,campaign,entry.trainer,entry.pokemon);
    const state=JSON.parse(context.latest.result_json) as {phase?:string;pool?:number};
    const approval=JSON.parse(entry.approval_json??'null') as TrainingApproval;
    const pokemon=state.phase==='pokemon';
    if(!pokemon&&state.phase!=='trainer')return false;
    return await trainingTest(db,campaign,subject,pokemon?approval.pokemonTest:approval.trainerTest,pokemon)===state.pool;
  });
}

// ── Pokémon Training roll ────────────────────────────────────────────────────
// pokelar_as_training_roll: one roll step of an open session. The wrapper
// validates the command shape; the apply callback re-checks entry/batch
// authorization and phase, builds the dice roll (digital/manual/successes per
// the pokelar_cf_roll contract), applies optional Pushing Fate (vitals -1,
// pool<1 rejected before any vitals read), transitions the phase and, in the
// trainer phase, awards TP, runs the daily Willpower recovery and records the
// train_roll history row. PHP holds FOR UPDATE row locks; the CF batch anchor
// re-evaluates the step preconditions and an extra roster-revision guard keeps
// the vitals/TP writes consistent with the snapshot read before the batch.

// The daily recovery marker: PHP persists lastTrainingRecoveryDay inside the
// progression state (trainer_pokemon.progression_json / trainers.progression_
// json). Cloudflare has no progression column yet (3.01 not ported), so the
// marker lives next to the live roster values, where 3.01 can migrate it.
export async function trainingRoll(db:D1Database,member:Member,actor:string,sessionId:unknown,requestKey:unknown,command:unknown):Promise<SessionProjection>{
  const cmd=command&&typeof command==='object'&&!Array.isArray(command)?command as Record<string,unknown>:null;
  if(!cmd||Object.keys(cmd).some(key=>!['revision','windowRevision','phase','attempt','mode','evidence','pushFate'].includes(key))||
    !['digital','manual','successes'].includes(String(cmd.mode))||typeof cmd.attempt!=='number'||!Number.isInteger(cmd.attempt))
    err('invalidTest');
  if(cmd.pushFate!==undefined&&typeof cmd.pushFate!=='boolean')err('invalidFate');
  return trainingSessionAdvance(db,member,actor,sessionId,requestKey,command,async context=>{
    if(context.row.kind!=='pokemon_training')err('sessionUnavailable');
    const {campaign,trainer,row}=context,command2=context.command;
    // pokelar_as_training_entry + batch: the started entry must still belong to
    // this operation and the batch actor/context revision must be unchanged.
    const entry=await db.prepare(`SELECT e.*,b.actor batch_actor,b.context_revision
      FROM as_training_entries e JOIN as_training_batches b ON b.campaign=e.campaign AND b.id=e.batch
      WHERE e.campaign=? AND e.operation=? AND e.status='started'`).bind(campaign,row.id)
      .first<AsTrainingEntryRow&{batch_actor:string;context_revision:string}>();
    if(!entry)err('sessionReconcile');
    if(entry.batch_actor!==actor||entry.context_revision!==member.revision)err('authorizationChanged');
    const state=context.state;
    if(state.phase!==(command2.phase??null)||state.attempt!==command2.attempt)err('phaseChanged');
    const subject=await trainingSubject(db,campaign,trainer,entry.pokemon);
    const approval=JSON.parse(entry.approval_json??'null') as TrainingApproval;
    const pokemon=state.phase==='pokemon';
    const pool=await trainingTest(db,campaign,subject,approval[pokemon?'pokemonTest':'trainerTest'],pokemon);
    if(pool!==state.pool)err('reserveChanged');
    // pokelar_cf_roll.
    const mode=String(command2.mode) as TrainingRollMode;
    const evidence=command2.evidence;
    let dice:number[]|null=null;
    let successes:number;
    if(mode==='successes'){
      if(typeof evidence!=='number'||!Number.isInteger(evidence)||evidence<0||evidence>pool)
        fail(400,'INVALID_TRAINING_ROLL','Successi non validi.');
      successes=evidence;
    }else if(mode==='digital'){
      if(evidence!==null)fail(400,'INVALID_TRAINING_ROLL','Lancio digitale non valido.');
      dice=Array.from({length:pool},()=>draw(6)+1);
      successes=countActivitySuccesses(dice);
    }else{
      if(!Array.isArray(evidence)||evidence.length!==pool)fail(400,'INVALID_TRAINING_ROLL','Numero di dadi non valido.');
      dice=[...evidence] as number[];
      if(dice.some(face=>!Number.isInteger(face)||face<1||face>6))fail(400,'INVALID_TRAINING_ROLL','Dado non valido.');
      successes=countActivitySuccesses(dice);
    }
    // pokelar_activity_push_fate: the battle-encounter lookup of the PHP
    // original cannot match here because the engine already asserted the
    // trainer is battle-free, so the vitals read is the roster snapshot.
    const pushFate=command2.pushFate===true;
    const roster=await db.prepare(`SELECT r.state,r.revision,p.key idx FROM roster r
      ,json_each(r.state,'$.pokemon') p
      WHERE r.campaign=? AND r.trainer=? AND CAST(p.value->>'$.values.dbId' AS INTEGER)=?`)
      .bind(campaign,trainer,entry.pokemon).first<{state:string;revision:number;idx:string}>();
    if(!roster){if(pushFate)err('willInsufficient');err('willUnavailable');}
    const live=JSON.parse(roster.state) as {
      trainer?:{willCurrent?:unknown;willMax?:unknown;lastTrainingRecoveryDay?:unknown};
      pokemon?:Array<{values?:{hpCurrent?:unknown;willCurrent?:unknown;willMax?:unknown;trainingPoints?:unknown;lastTrainingRecoveryDay?:unknown}}>};
    const pokemonValues=live.pokemon?.[Number(roster.idx)]?.values;
    const pushValues=(pokemon?pokemonValues:live.trainer) as {hpCurrent?:unknown;willCurrent?:unknown}|undefined;
    const patches:[string,number|string][]=[];
    let will:TrainingWillSnapshot|null=null;
    if(pushFate){
      if(pool<1)err('fateUnavailable');
      const hpCurrent=Number(pushValues?.hpCurrent??0),willCurrent=Number(pushValues?.willCurrent??0);
      if(!(hpCurrent>0)||!(willCurrent>0))err('willInsufficient');
      will={before:willCurrent,after:willCurrent-1,spent:1,automatic:1,protected:true,
        pokemonId:pokemon?entry.pokemon:null,trainerId:trainer};
      patches.push([pokemon?`$.pokemon[${Number(roster.idx)}].values.willCurrent`:'$.trainer.willCurrent',willCurrent-1]);
    }
    // pokelar_activity_fate_roll: Pushing Fate turns the roll into a protected
    // automatic success (combat interpretation).
    const roll=applyActivityFateRoll({mode,dice,successes},will);
    const record:TrainingRollRecord={mode,dice,successes:roll.successes,phase:state.phase,attempt:state.attempt,pool};
    if(roll.rawSuccesses!==undefined)record.rawSuccesses=roll.rawSuccesses;
    if(roll.automatic!==undefined)record.automatic=roll.automatic;
    if(roll.willFate!==undefined)record.willFate=roll.willFate;
    if(roll.will!==undefined)record.will=roll.will;
    const next:TrainingSessionState={...state,rolls:[...state.rolls,record]};
    const writes:D1PreparedStatement[]=[];
    let status:TrainingOperationStatus='started';
    if(pokemon){
      if(roll.successes>=approval.difficulty){
        next.phase='trainer';next.attempt=1;next.test=approval.trainerTest;
        next.pool=await trainingTest(db,campaign,subject,approval.trainerTest,false);
      }else if(state.attempt===1)next.attempt=2;
      else{next.phase='failed';status='failed';}
    }else{
      let delta=roll.successes+approval.difficulty;
      if(state.reducedAward||subject.obedience==='low')delta=Math.floor(delta/2);
      const points=Number(pokemonValues?.trainingPoints??0)+delta;
      if(points>TRAINING_POINTS_MAX)err('pointsOutOfRange');
      // pokelar_activity_training_recovery: +2 Willpower per subject, at most
      // once per campaign day, read after the Pushing Fate write.
      const recovery:{pokemon?:TrainingWillRecovery;trainer?:TrainingWillRecovery}={};
      for(const who of ['pokemon','trainer'] as const){
        const values=who==='pokemon'?pokemonValues:live.trainer;
        if(!values||typeof values.willMax!=='number')err('willUnavailable');
        if(Number(values.lastTrainingRecoveryDay??-1)>=context.day)continue;
        const pushed=pushFate&&(pokemon?who==='pokemon':who==='trainer');
        const current=Number(values.willCurrent??0)-(pushed?1:0);
        const after=Math.min(values.willMax,current+TRAINING_RECOVERY_POINTS);
        recovery[who]={before:current,after,recovered:after-current,day:context.day};
        patches.push([who==='pokemon'?`$.pokemon[${Number(roster.idx)}].values.willCurrent`:'$.trainer.willCurrent',after]);
        patches.push([who==='pokemon'?`$.pokemon[${Number(roster.idx)}].values.lastTrainingRecoveryDay`:'$.trainer.lastTrainingRecoveryDay',context.day]);
      }
      next.willRecovery=recovery;
      next.phase='complete';next.earned=delta;status='succeeded';
      patches.push([`$.pokemon[${Number(roster.idx)}].values.trainingPoints`,points]);
      // train_roll history row; the deterministic request key makes a second
      // insert for the same operation a no-op.
      const details=JSON.stringify({asOperationId:row.id,gameDay:context.day,earned:delta,rolls:next.rolls,willRecovery:recovery});
      writes.push(db.prepare(`INSERT INTO pokemon_training_history(campaign,pokemon,request_id,actor,action,points_delta,points_after,details)
        SELECT ?,?,?,?,?,?,?,? WHERE ${stepWritten} ON CONFLICT(campaign,pokemon,request_id) DO NOTHING`)
        .bind(campaign,entry.pokemon,await hash(`as-training:${campaign}:${row.id}`),'','train_roll',delta,points,details,
          ...stepGuardBinds(campaign,row.id,context.stepNo,context.actor,context.requestKey)));
    }
    if(patches.length){
      let chain='state';
      const binds:unknown[]=[];
      for(const [path,value] of patches){binds.push(path,value);chain=`json_set(${chain},?,?)`;}
      writes.push(db.prepare(`UPDATE roster SET state=${chain},revision=revision+1 WHERE campaign=? AND trainer=? AND ${stepWritten}`)
        .bind(...binds,campaign,trainer,...stepGuardBinds(campaign,row.id,context.stepNo,context.actor,context.requestKey)));
    }
    return {status,result:next,
      writes:writes.length?writes:undefined,
      guards:patches.length?{sql:'EXISTS(SELECT 1 FROM roster r WHERE r.campaign=? AND r.trainer=? AND r.revision=?)',params:[campaign,trainer,roster.revision]}:undefined};
  });
}

// ── R05.1c request / decide ───────────────────────────────────────────────
// pokelar_as_training_request / pokelar_as_training_decide. Requests are free
// (each Pokémon start is a separate AS debit); the legacy pre-cutover request
// path (progression-service train_request, PHP api lines 79-87) belongs to
// 3.01 and stays out, like the other unported legacy fallbacks.

// pokelar_as_training_batch_view: the public shape of a batch's entries.
async function trainingBatchView(db:D1Database,campaign:string,batchId:string):Promise<TrainingBatchView>{
  const entries=await db.prepare('SELECT id,pokemon,status,revision,operation FROM as_training_entries WHERE campaign=? AND batch=? ORDER BY id')
    .bind(campaign,batchId)
    .all<{id:string;pokemon:number;status:TrainingEntryStatus;revision:number;operation:string|null}>();
  return {ok:true,id:batchId,entries:entries.results.map(entry=>({id:entry.id,pokemonId:entry.pokemon,
    status:entry.status,revision:String(entry.revision),operationId:entry.operation}))};
}

// pokelar_as_training_request: a free multi-Pokémon training request. One
// batch inserts the batch row — the anchor re-evaluates membership, window,
// budget, PG trainer, battle and busy-operation guards atomically — plus one
// entry per Pokémon gated on the anchor row. A lost race changes nothing and
// the replay lookup by (actor, request_key) tells a genuine replay from a
// stolen key. PHP holds FOR UPDATE row locks and wraps the inserts in a
// savepoint; the CF anchor plus gated inserts cover both.
export async function trainingRequest(db:D1Database,member:Member,actor:string,requestKey:unknown,command:unknown):Promise<TrainingBatchView>{
  if(member.role!=='trainer'||!member.trainerId)err('accessDenied');
  if(!isValidActivityRequestKey(requestKey))err('invalidRequestKey');
  const cmd=command&&typeof command==='object'&&!Array.isArray(command)?command as Record<string,unknown>:null;
  if(!cmd||Object.keys(cmd).some(key=>!['pokemonIds','description','day','windowRevision','budgetRevision'].includes(key))||
    !Array.isArray(cmd.pokemonIds)||cmd.pokemonIds.length===0||cmd.pokemonIds.length>50||
    typeof cmd.description!=='string'||!cmd.description.trim()||cmd.description.length>1000||
    !Number.isInteger(cmd.day)||(cmd.day as number)<0)err('invalidRequest');
  const ids=cmd.pokemonIds as number[],day=cmd.day as number;
  for(const pid of ids)if(!Number.isInteger(pid)||(pid as number)<1)err('invalidPokemon');
  if(new Set(ids).size!==ids.length)err('duplicatePokemon');
  if(!camUint(cmd.windowRevision)||!camUint(cmd.budgetRevision))err('invalidContext');
  const canonical=canonicalActivityCommandJson('training-batch',cmd);
  if(!canonical.ok)err('commandNotNormalized');
  const payloadHash=await hash(canonical.payload);
  const trainer=Number(member.trainerId),campaign=member.campaignId;
  const root=await trainingRoot(db,campaign);
  if(root.status!=='active')err('campaignUnavailable');
  const existing=await db.prepare('SELECT * FROM as_training_batches WHERE campaign=? AND actor=? AND request_key=?')
    .bind(campaign,actor,requestKey).first<AsTrainingBatchRow>();
  if(existing){
    if(existing.trainer!==trainer||existing.payload_hash!==payloadHash)err('requestUsed');
    return trainingBatchView(db,campaign,existing.id);
  }
  if(dayFromHour(root.hour)!==day)err('dayChanged');
  const window=await trainingWindow(db,campaign,day);
  const budget=await trainingBudget(db,campaign,trainer,day);
  if(!window.enabled||!budget.enabled)err('activitiesClosed');
  if(window.revision!==cmd.windowRevision||budget.revision!==cmd.budgetRevision||2*ids.length>budget.remainingUT)err('contextChanged');
  // assert_idle without the training exclusion: an open training session also
  // blocks a new request (PHP passes no allowTraining flag on this path).
  const busy=await db.prepare(`SELECT 1 FROM as_operations WHERE campaign=? AND trainer=? AND status='started' LIMIT 1`)
    .bind(campaign,trainer).first();
  if(busy)err('trainerBusy');
  await assertNoBattle(db,campaign,trainer);
  for(const pid of ids){await trainingSubject(db,campaign,trainer,pid);await trainingUnused(db,campaign,pid,day);}
  const batch=crypto.randomUUID();
  const writes=[
    // Anchor: request preconditions re-evaluated atomically at batch time.
    db.prepare(`INSERT INTO as_training_batches(id,campaign,trainer,actor,context_revision,canonical_day,request_key,payload_hash,description)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer' AND status='active' AND revision=?)
      AND EXISTS(SELECT 1 FROM activity_windows WHERE campaign=? AND day=? AND enabled=1 AND revision=?)
      AND EXISTS(SELECT 1 FROM activity_budgets WHERE campaign=? AND trainer=? AND day=? AND enabled=1 AND revision=? AND budget-spent>=?)
      AND EXISTS(SELECT 1 FROM trainers t WHERE t.campaign=? AND t.id=? AND t.trainerType='PG')
      AND NOT (${trainerInBattle})
      AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?)
      AND NOT EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=? AND o.trainer=? AND o.status='started')
      ON CONFLICT(campaign,actor,request_key) DO NOTHING`)
      .bind(batch,campaign,trainer,actor,member.revision,day,requestKey,payloadHash,(cmd.description as string).trim(),
        campaign,actor,String(trainer),member.revision,
        campaign,day,Number(cmd.windowRevision),
        campaign,trainer,day,Number(cmd.budgetRevision),2*ids.length,
        campaign,trainer,
        campaign,trainer,campaign,trainer,
        campaign,trainer),
    // Entries: one per Pokémon, gated on the anchor row; charged_day and
    // operation stay NULL so the requested-state CHECKs hold.
    ...ids.map(pid=>db.prepare(`INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day)
      SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM as_training_batches WHERE campaign=? AND id=?)`)
      .bind(crypto.randomUUID(),campaign,batch,pid,day,campaign,batch)),
  ];
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_training_batches WHERE campaign=? AND actor=? AND request_key=?')
      .bind(campaign,actor,requestKey).first<AsTrainingBatchRow>();
    if(raced){
      if(raced.trainer!==trainer||raced.payload_hash!==payloadHash)err('requestUsed');
      return trainingBatchView(db,campaign,raced.id);
    }
    err('contextChanged');
  }
  return trainingBatchView(db,campaign,batch);
}

// pokelar_as_training_decide: Master approval or rejection of a requested
// entry. PHP locks the entry FOR UPDATE; the CF UPDATE carries the
// status/revision guard instead and the audit row lands in the same batch,
// gated on the write via changes(). Approval re-validates the challenge shape,
// the subject, the daily-unused rule and both tests before writing.
export async function trainingDecide(db:D1Database,member:Member,actor:string,entryId:unknown,revision:unknown,approval:unknown):Promise<TrainingDecision>{
  if(member.role!=='master'||member.status!=='active')err('accessDenied');
  const campaign=member.campaignId;
  const root=await trainingRoot(db,campaign);
  if(root.status!=='active')err('campaignUnavailable');
  // PHP rejects non-uint ids with 'Richiesta non valida.'; Cloudflare entry
  // ids are uuid texts, so the guard covers only the empty/non-string case.
  if(typeof entryId!=='string'||!entryId)err('invalidBody');
  const entry=await db.prepare(`SELECT e.*,b.trainer,b.actor FROM as_training_entries e
    JOIN as_training_batches b ON b.campaign=e.campaign AND b.id=e.batch
    WHERE e.campaign=? AND e.id=?`).bind(campaign,entryId)
    .first<AsTrainingEntryRow&{trainer:number;actor:string}>();
  if(!entry)err('entryUnavailable');
  if(entry.status!=='requested'||String(entry.revision)!==revision)err('entryChanged');
  let status:'approved'|'declined'='declined';
  let approvalJson:string|null=null;
  if(approval!==null){
    if(dayFromHour(root.hour)!==entry.canonical_day)err('dayChanged');
    const ap=approval as Record<string,unknown>;
    if(!approval||typeof approval!=='object'||Array.isArray(approval)||
      Object.keys(ap).some(key=>!['activity','difficulty','pokemonTest','trainerTest'].includes(key))||
      typeof ap.activity!=='string'||!ap.activity.trim()||ap.activity.length>1000||
      typeof ap.difficulty!=='number'||!Number.isInteger(ap.difficulty)||ap.difficulty<1||ap.difficulty>50||
      !ap.pokemonTest||typeof ap.pokemonTest!=='object'||Array.isArray(ap.pokemonTest)||
      !ap.trainerTest||typeof ap.trainerTest!=='object'||Array.isArray(ap.trainerTest))err('invalidChallenge');
    const subject=await trainingSubject(db,campaign,entry.trainer,entry.pokemon);
    await trainingUnused(db,campaign,entry.pokemon,entry.canonical_day);
    await trainingTest(db,campaign,subject,ap.pokemonTest,true);
    await trainingTest(db,campaign,subject,ap.trainerTest,false);
    status='approved';
    approvalJson=JSON.stringify(ap);
  }
  const [changed]=await db.batch([
    db.prepare(`UPDATE as_training_entries SET status=?,approval_json=?,revision=revision+1
      WHERE campaign=? AND id=? AND status='requested' AND revision=?`)
      .bind(status,approvalJson,campaign,entryId,entry.revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1`)
      .bind(campaign,actor,'as.training.decide'),
  ]);
  if(!changed.meta.changes)err('entryChanged');
  return {ok:true,id:entryId,status,revision:String(entry.revision+1)};
}