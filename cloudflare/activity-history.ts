import {fail,type Member} from './auth.ts';

// Reserve a disjoint range so imports can never reorder or reuse live cursors.
const liveOffset=9000000000000000;
const sessionOffset=9002000000000000;
type Participant={trainerId:number;name:string;role:'principal'|'helper';debitUT:number};
type RecordRow={
  revision?:number|null;missing?:number;blocked?:number;
  id:string;kind:string;day:number;status:string;executionDay:number;interruption:string|null;
  wpSpent:number;wpRecovered:number;recoveryDay:number|null;canViewWill:number;participants:string;
};


// The activity ledger and Master inbox must agree on suspended sessions.
export const missingStepSql=`(c.operation IS NULL OR s.step_no IS NULL OR s.status<>'started')`;
export const blockedSessionSql=`(c.interruption IS NOT NULL OR k.hour IS NULL OR CAST(k.hour/24 AS INTEGER)<>c.execution_day
        OR w.enabled IS NOT 1 OR w.revision IS NOT c.window_revision
        OR b.enabled IS NOT 1 OR b.revision IS NOT c.budget_revision
        OR (c.requires_device AND NOT (coalesce(d.charge,0)>0 AND d.charge<=100)))`;
export const sessionJoinsSql=`LEFT JOIN as_session_control c ON c.campaign=o.campaign AND c.operation=o.id
    LEFT JOIN as_session_steps s ON s.campaign=o.campaign AND s.operation=o.id AND s.step_no=(
      SELECT max(step_no) FROM as_session_steps WHERE campaign=o.campaign AND operation=o.id)
    LEFT JOIN campaign_clock k ON k.campaign=o.campaign
    LEFT JOIN activity_windows w ON w.campaign=o.campaign AND w.day=c.execution_day
    LEFT JOIN activity_budgets b ON b.campaign=o.campaign AND b.day=c.execution_day AND b.trainer=o.trainer
    LEFT JOIN batteries d ON d.campaign=o.campaign AND d.trainer=o.trainer`;

export async function activityHistory(db:D1Database,member:Member,master:boolean,before?:string,sessions=false){
  if(master?member.role!=='master':member.role!=='trainer'||!member.trainerId||member.status!=='active')
    fail(403,'ACTIVITY_HISTORY_FORBIDDEN','Registro non disponibile.');
  if(before!==undefined&&(!/^[1-9]\d{0,19}$/.test(before)||BigInt(before)>9223372036854775807n))
    fail(400,'INVALID_HISTORY_CURSOR','Pagina non valida.');
  const campaign=member.campaignId,trainer=member.trainerId;
  // Filter by campaign and participation before pagination. Only project the
  // public ledger fields, never the session result or the roll details.
  const cursor=before??'9223372036854775807';
  const page=await db.prepare(`WITH records AS (
    SELECT i.id seq,o.campaign,o.id operation,o.kind,o.trainer,o.canonical_day day,o.status,
      coalesce(o.result_json,s.result_json,'{}') result,s.step_no revision,
      coalesce(c.execution_day,o.canonical_day) executionDay,c.interruption,
      ${missingStepSql} missing,
      ${blockedSessionSql} blocked
    FROM activity_session_index i JOIN as_operations o ON o.campaign=i.campaign AND o.id=i.operation
    ${sessionJoinsSql}
    WHERE i.campaign=? AND i.id<CAST(? AS INTEGER)-${sessionOffset}
      AND (o.status='started')=? AND (?=1 OR EXISTS(
        SELECT 1 FROM as_participants p WHERE p.campaign=o.campaign AND p.operation=o.id AND p.trainer=?))
    ORDER BY i.id DESC LIMIT 21
  )
  SELECT CAST(${sessionOffset}+r.seq AS TEXT) id,r.kind,r.day,r.status,r.executionDay,r.interruption,
    r.revision,r.missing,r.blocked,(?=1 OR r.trainer=?) canViewWill,
    (SELECT coalesce(sum(atom),0) FROM json_tree(r.result) WHERE key='spent' AND type='integer') wpSpent,
    (SELECT coalesce(sum(atom),0) FROM json_tree(r.result) WHERE key='recovered' AND type='integer') wpRecovered,
    coalesce(r.result->>'$.willRecovery.pokemon.day',r.result->>'$.willRecovery.trainer.day') recoveryDay,
    (SELECT json_group_array(json_object('trainerId',p.trainer,'name',t.name,'role',p.participation_role,'debitUT',p.debit_ut))
      FROM as_participants p JOIN trainers t ON t.campaign=p.campaign AND t.id=p.trainer
      WHERE p.campaign=r.campaign AND p.operation=r.operation AND (?=1 OR p.trainer=?)) participants
  FROM records r ORDER BY r.seq DESC`)
    .bind(campaign,cursor,Number(sessions),Number(master),trainer,Number(master),trainer,Number(master),trainer)
    .all<RecordRow>();
  const results=page.results;
  if(!sessions&&results.length<21){
    const history=await db.prepare(`WITH legacy AS (
    SELECT h.id seq,CAST(h.id AS TEXT) id,h.kind,h.day,h.status,h.execution_day executionDay,h.interruption,
      h.wp_spent wpSpent,h.wp_recovered wpRecovered,h.recovery_day recoveryDay,
      (?=1 OR h.trainer=?) canViewWill,
      (SELECT json_group_array(json_object('trainerId',p.trainer,'name',p.name,'role',p.role,'debitUT',p.debit))
        FROM legacy_activity_participants p WHERE p.campaign=h.campaign AND p.operation=h.id AND (?=1 OR p.trainer=?)) participants
    FROM legacy_activity_history h WHERE h.campaign=? AND h.id<CAST(? AS INTEGER)
      AND (?=1 OR EXISTS(SELECT 1 FROM legacy_activity_participants p WHERE p.campaign=h.campaign AND p.operation=h.id AND p.trainer=?))
    ORDER BY h.id DESC LIMIT 21
  ), live AS (
    SELECT ${liveOffset}+i.id seq,CAST(${liveOffset}+i.id AS TEXT) id,'foraging' kind,
      r.receipt->>'$.day' day,r.receipt->>'$.status' status,r.receipt->>'$.day' executionDay,NULL interruption,
      COALESCE(r.receipt->>'$.result.roll.will.spent',0) wpSpent,0 wpRecovered,NULL recoveryDay,(?=1 OR i.trainer=?) canViewWill,
      (SELECT json_group_array(json_object('trainerId',p.id,'name',p.name,'role',
        CASE WHEN p.id=i.trainer THEN 'principal' ELSE 'helper' END,'debitUT',r.receipt->>'$.costUT'))
        FROM trainers p WHERE p.campaign=i.campaign AND p.id IN (i.trainer,f.helper) AND (?=1 OR p.id=?)) participants
    FROM foraging_history_index i JOIN foraging_receipts r ON r.id=i.receipt_id
    LEFT JOIN foraging_invites f ON f.receipt_id=r.id AND f.campaign=i.campaign
    WHERE i.campaign=? AND i.id<CAST(? AS INTEGER)-${liveOffset} AND (?=1 OR i.trainer=? OR f.helper=?)
    ORDER BY i.id DESC LIMIT 21
  ), crafting AS (
    SELECT 9001000000000000+i.id seq,CAST(9001000000000000+i.id AS TEXT) id,'crafting' kind,
      r.receipt->>'$.day' day,r.receipt->>'$.status' status,r.receipt->>'$.day' executionDay,NULL interruption,
      COALESCE(r.receipt->>'$.result.roll.will.spent',0) wpSpent,0 wpRecovered,NULL recoveryDay,(?=1 OR i.trainer=?) canViewWill,
      (SELECT json_group_array(json_object('trainerId',p.id,'name',p.name,'role',
        CASE WHEN p.id=i.trainer THEN 'principal' ELSE 'helper' END,'debitUT',r.receipt->>'$.costUT'))
        FROM trainers p WHERE p.campaign=i.campaign AND p.id IN (i.trainer,ci.helper) AND (?=1 OR p.id=?)) participants
    FROM crafting_history_index i JOIN crafting_receipts r ON r.id=i.receipt_id
    LEFT JOIN crafting_invites ci ON ci.receipt_id=r.id AND ci.campaign=i.campaign
    WHERE i.campaign=? AND i.id<CAST(? AS INTEGER)-9001000000000000 AND (?=1 OR i.trainer=? OR ci.helper=?)
    ORDER BY i.id DESC LIMIT 21
  )
  SELECT * FROM legacy UNION ALL SELECT * FROM live UNION ALL SELECT * FROM crafting ORDER BY seq DESC LIMIT 21`)
    .bind(Number(master),trainer,Number(master),trainer,campaign,cursor,Number(master),trainer,
      Number(master),trainer,Number(master),trainer,campaign,cursor,Number(master),trainer,trainer,
      Number(master),trainer,Number(master),trainer,campaign,cursor,Number(master),trainer,trainer).all<RecordRow>();
    results.push(...history.results);
  }
  const rows=results.slice(0,20).map(row=>{
    const participants=JSON.parse(row.participants) as Participant[];
    if(!participants.length)fail(409,'ACTIVITY_RECONCILE','Registro da riconciliare.');
    const costUT=participants.reduce((total,each)=>total+each.debitUT,0);
    return {id:row.id,kind:row.kind,day:row.day,status:row.status,executionDay:row.executionDay,interruption:row.interruption,
      ...(sessions?{
        revision:row.revision,suspended:member.status!=='active'||!!row.missing||!!row.blocked,
        needsReconciliation:!!row.missing}:{}),
      participants,costUT,...(row.canViewWill?{wp:{spent:row.wpSpent,recovered:row.wpRecovered},recoveryDay:row.recoveryDay}:{})};
  });
  return {ready:true,rows,nextBefore:results.length>20?rows.at(-1)!.id:null};
}
