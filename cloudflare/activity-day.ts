import {fail,membershipSQL,type Member} from './auth.ts';

type DayRow={
  day:number|null;window_enabled:number|null;window_revision:number|null;
  trainer:number|null;name:string|null;budget_enabled:number|null;
  budget:number|null;spent:number|null;budget_revision:number|null;
};

const windowState=(row:DayRow)=>row.day===null?null:{
  enabled:!!row.window_enabled,revision:String(row.window_revision??0)
};
const budgetState=(row:DayRow)=>row.day===null?null:{
  enabled:!!row.budget_enabled,revision:String(row.budget_revision??0),
  budgetUT:row.budget??8,spentUT:row.spent??0,remainingUT:(row.budget??8)-(row.spent??0)
};

export async function activityDay(db:D1Database,member:Member){
  const master=member.role==='master';
  if(!master&&(member.role!=='trainer'||!member.trainerId||member.status!=='active'))fail(403,'TRAINER_REQUIRED');
  const {results}=await db.prepare(`SELECT CAST(clock.hour/24 AS INTEGER) day,w.enabled window_enabled,
    w.revision window_revision,t.id trainer,t.name,b.enabled budget_enabled,b.budget,b.spent,b.revision budget_revision
    FROM campaigns c LEFT JOIN campaign_clock clock ON c.id=clock.campaign
    LEFT JOIN activity_windows w ON w.campaign=c.id AND w.day=CAST(clock.hour/24 AS INTEGER)
    LEFT JOIN trainers t ON t.campaign=c.id AND t.trainerType='PG' AND (?=1 OR t.id=?)
    LEFT JOIN activity_budgets b ON b.campaign=c.id AND b.day=CAST(clock.hour/24 AS INTEGER) AND b.trainer=t.id
    WHERE c.id=? ORDER BY t.name COLLATE NOCASE,t.id`)
    .bind(Number(master),member.trainerId,member.campaignId).all<DayRow>();
  const row=results[0];
  if(!row||(!master&&row.trainer===null))fail(403,'TRAINER_REQUIRED');
  const shared={ready:true,day:row.day,window:windowState(row)};
  if(master)return {...shared,writable:member.status==='active',
    trainers:results.flatMap(entry=>entry.trainer===null?[]:[{trainerId:entry.trainer,name:entry.name,budget:budgetState(entry)}])};
  const budget=budgetState(row);
  return {...shared,trainerId:row.trainer,budget,available:!!(shared.window?.enabled&&budget?.enabled)};
}

const validUT=(value:unknown):value is number=>
  typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=2147483647;
const activeMaster=`EXISTS(SELECT 1 FROM (${membershipSQL})
  WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;

export async function updateActivityDay(db:D1Database,member:Member,account:string,req:Request,kind:'window'|'budget'){
  if(member.role!=='master'||member.status!=='active')fail(403,'MASTER_ONLY');
  const body=await req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||!validUT(body.day)||typeof body.enabled!=='boolean'||typeof body.expectedRevision!=='string'||
    !/^(0|[1-9][0-9]{0,19})$/.test(body.expectedRevision))fail(400,'INVALID_ACTIVITY_SETTINGS');
  const {day,enabled,expectedRevision}=body;
  const campaign=member.campaignId;
  const auth=[campaign,account,member.revision];
  const clockDay='EXISTS(SELECT 1 FROM campaign_clock WHERE campaign=? AND CAST(hour/24 AS INTEGER)=?)';
  let write:D1PreparedStatement;
  let action:string;
  if(kind==='window'){
    write=db.prepare(`INSERT INTO activity_windows(campaign,day,enabled,revision)
      SELECT ?,?,?,1 WHERE ${clockDay} AND ${activeMaster}
        AND COALESCE((SELECT CAST(revision AS TEXT) FROM activity_windows WHERE campaign=? AND day=?),'0')=?
      ON CONFLICT(campaign,day) DO UPDATE SET enabled=excluded.enabled,revision=activity_windows.revision+1`)
      .bind(campaign,day,Number(enabled),campaign,day,...auth,campaign,day,expectedRevision);
    action='activity.window/'+day;
  }else{
    const {trainerId,totalBudgetUT}=body;
    if(typeof trainerId!=='number'||!Number.isSafeInteger(trainerId)||trainerId<1||!validUT(totalBudgetUT))
      fail(400,'INVALID_ACTIVITY_BUDGET');
    write=db.prepare(`INSERT INTO activity_budgets(campaign,trainer,day,enabled,budget,spent,revision)
      SELECT ?,?,?,?,?,0,1 WHERE ${clockDay} AND ${activeMaster}
        AND EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG')
        AND COALESCE((SELECT CAST(revision AS TEXT) FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?),'0')=?
      ON CONFLICT(campaign,trainer,day) DO UPDATE SET enabled=excluded.enabled,budget=excluded.budget,
        revision=activity_budgets.revision+1 WHERE excluded.budget>=activity_budgets.spent`)
      .bind(campaign,trainerId,day,Number(enabled),totalBudgetUT,campaign,day,...auth,campaign,trainerId,
        campaign,trainerId,day,expectedRevision);
    action='activity.budget/'+day+'/'+trainerId;
  }
  const [result]=await db.batch([write,db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(campaign,account,action)]);
  if(result.meta.changes!==1)fail(409,'ACTIVITY_SETTINGS_CONFLICT','Giorno o registro modificato, oppure budget inferiore alle UT già spese.');
  return {};
}
