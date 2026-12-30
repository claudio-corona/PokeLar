import {fail,type Member} from './auth.ts';

// Reserve a disjoint range so imports can never reorder or reuse live cursors.
const liveOffset=9000000000000000;
type Participant={trainerId:number;name:string;role:'principal'|'helper';debitUT:number};
type RecordRow={
  id:string;kind:string;day:number;status:string;executionDay:number;interruption:string|null;
  wpSpent:number;wpRecovered:number;recoveryDay:number|null;canViewWill:number;participants:string;
};

export async function activityHistory(db:D1Database,member:Member,master:boolean,before?:string){
  if(master?member.role!=='master':member.role!=='trainer'||!member.trainerId||member.status!=='active')
    fail(403,'ACTIVITY_HISTORY_FORBIDDEN','Registro non disponibile.');
  if(before!==undefined&&(!/^[1-9]\d{0,19}$/.test(before)||BigInt(before)>9223372036854775807n))
    fail(400,'INVALID_HISTORY_CURSOR','Pagina non valida.');
  const campaign=member.campaignId,trainer=member.trainerId;
  const {results}=await db.prepare(`WITH legacy AS (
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
    .bind(Number(master),trainer,Number(master),trainer,campaign,before??'9223372036854775807',Number(master),trainer,
      Number(master),trainer,Number(master),trainer,campaign,before??'9223372036854775807',Number(master),trainer,trainer,
      Number(master),trainer,Number(master),trainer,campaign,before??'9223372036854775807',Number(master),trainer,trainer).all<RecordRow>();
  const rows=results.slice(0,20).map(row=>{
    const participants=JSON.parse(row.participants) as Participant[];
    const costUT=participants.reduce((total,each)=>total+each.debitUT,0);
    return {id:row.id,kind:row.kind,day:row.day,status:row.status,executionDay:row.executionDay,interruption:row.interruption,
      participants,costUT,...(row.canViewWill?{wp:{spent:row.wpSpent,recovered:row.wpRecovered},recoveryDay:row.recoveryDay}:{})};
  });
  return {ready:true,rows,nextBefore:results.length>20?rows.at(-1)!.id:null};
}
