import {fail,membershipSQL,type Member} from './auth.ts';
import {prepareForaging} from './foraging-preview.ts';
import {roomAllowed,trainerInBattle} from './locations.ts';

const idPattern=/^[1-9]\d{0,14}$/;
const keyPattern=/^[A-Za-z0-9_-]{16,80}$/;
type Invite={
  id:number;campaign:string;principal:number;principal_account:string;principal_context:string;helper:number;
  helper_account:string|null;helper_context:string|null;helper_budget_revision:number|null;
  day:number;cost:number;command:string;token:string;summary:string;status:string;receipt_id:string|null;
};
type Command={windowRevision:string;budgetRevision:string};

function player(member:Member){
  if(member.role!=='trainer'||member.status!=='active'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  return member.trainerId;
}

export async function foragingInvite(db:D1Database,member:Member,id:unknown){
  if(typeof id!=='string'||!idPattern.test(id))fail(400,'INVALID_FORAGING_INVITE');
  const row=await db.prepare('SELECT * FROM foraging_invites WHERE campaign=? AND id=?')
    .bind(member.campaignId,id).first<Invite>();
  if(!row)fail(404,'FORAGING_INVITE_MISSING','Invito non disponibile.');
  return row;
}

const visibleRoom=(alias:string)=>`JOIN location_directory d ON d.campaign=${alias}.campaign AND d.location=${alias}.location
    LEFT JOIN scene_location_acl a ON a.campaign=${alias}.campaign AND a.location=${alias}.location AND a.trainer=${alias}.trainer`;

export function cooperationContext(campaign:string,principal:number,helper:number,day:number,cost:number,command:Command,helperRevision?:number){
  const guard=`EXISTS(SELECT 1 FROM scene_positions p
      JOIN scene_positions h ON h.campaign=p.campaign AND h.location=p.location AND h.trainer=?
      ${visibleRoom('p')}
      LEFT JOIN scene_location_acl ha ON ha.campaign=h.campaign AND ha.location=h.location AND ha.trainer=h.trainer
      JOIN campaign_clock k ON k.campaign=p.campaign
      JOIN activity_windows w ON w.campaign=k.campaign AND w.day=CAST(k.hour/24 AS INTEGER)
      JOIN activity_budgets b ON b.campaign=p.campaign AND b.day=w.day AND b.trainer=p.trainer
      JOIN activity_budgets hb ON hb.campaign=p.campaign AND hb.day=w.day AND hb.trainer=h.trainer
      WHERE p.campaign=? AND p.trainer=? AND ${roomAllowed('d','a')} AND ${roomAllowed('d','ha')}
      AND w.day=? AND w.enabled=1 AND CAST(w.revision AS TEXT)=?
      AND b.enabled=1 AND CAST(b.revision AS TEXT)=? AND b.budget-b.spent>=?
      AND hb.enabled=1 AND hb.budget-hb.spent>=? ${helperRevision===undefined?'':'AND hb.revision=?'})
    AND NOT ${trainerInBattle} AND NOT ${trainerInBattle}`;
  return {guard,args:[helper,campaign,principal,day,command.windowRevision,command.budgetRevision,cost,cost,
    ...(helperRevision===undefined?[]:[helperRevision]),campaign,principal,campaign,helper]};
}

const activeTrainer=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=?
  AND role='trainer' AND status='active' AND revision=?)`;

export function acceptedInviteContext(invite:Invite){
  if(invite.status!=='accepted'||!invite.helper_account||!invite.helper_context||invite.helper_budget_revision===null)
    fail(409,'FORAGING_INVITE_NOT_ACCEPTED','L’aiutante deve accettare la collaborazione.');
  const {campaign,helper,principal,day,cost}=invite;
  const context=cooperationContext(campaign,principal,helper,day,cost,JSON.parse(invite.command),invite.helper_budget_revision);
  const guard=`EXISTS(SELECT 1 FROM foraging_invites WHERE campaign=? AND id=? AND status='accepted'
    AND helper_account=? AND helper_context=? AND helper_budget_revision=?)
    AND ${activeTrainer} AND ${context.guard}`;
  return {guard,args:[campaign,invite.id,invite.helper_account,invite.helper_context,invite.helper_budget_revision,
    campaign,invite.helper_account,String(helper),invite.helper_context,...context.args]};
}

export async function inviteForaging(db:D1Database,member:Member,account:string,body:unknown){
  const principal=Number(player(member)),c=member.campaignId;
  const input=body as {helperId?:unknown;requestKey?:unknown;token?:unknown}|null;
  if(!input||typeof input.helperId!=='number'||!Number.isSafeInteger(input.helperId)||input.helperId<1||input.helperId===principal||
    typeof input.requestKey!=='string'||!keyPattern.test(input.requestKey))fail(400,'INVALID_FORAGING_INVITE');
  const helper=input.helperId;
  const plan=await prepareForaging(db,member,account,body);
  if(plan.summary.token!==input.token)fail(409,'FORAGING_PREVIEW_STALE','Calcola di nuovo l’anteprima.');
  const day=plan.command.day,cost=plan.summary.costUT;
  const context=cooperationContext(c,principal,helper,day,cost,plan.command);
  const command=JSON.stringify(plan.command);
  const summary={label:plan.command.activity,target:plan.command.target,pool:plan.summary.pool+1,costUT:cost,inputs:{}};
  await db.prepare(`INSERT INTO foraging_invites(campaign,principal,principal_account,principal_context,helper,day,cost,request_key,command,token,summary)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${activeTrainer} AND ${context.guard}
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND trainerId=? AND role='trainer' AND status='active')
    ON CONFLICT(campaign,principal_account,request_key) DO NOTHING`)
    .bind(c,principal,account,member.revision,helper,day,cost,input.requestKey,command,plan.summary.token,JSON.stringify(summary),
      c,account,String(principal),member.revision,...context.args,c,String(helper)).run();
  const saved=await db.prepare('SELECT * FROM foraging_invites WHERE campaign=? AND principal_account=? AND request_key=?')
    .bind(c,account,input.requestKey).first<Invite>();
  if(!saved||saved.command!==command||saved.principal!==principal||saved.helper!==helper||saved.token!==plan.summary.token)
    fail(409,'FORAGING_INVITE_CONFLICT','Collaborazione non disponibile. Verifica presenza e budget di entrambi gli allenatori.');
  return {id:String(saved.id),status:saved.status};
}

export async function updateForagingInvite(db:D1Database,member:Member,account:string,body:unknown,cancel:boolean){
  const trainer=Number(player(member)),c=member.campaignId;
  const input=body as {id?:unknown;accept?:unknown}|null;
  if(!input||!cancel&&typeof input.accept!=='boolean')fail(400,'INVALID_FORAGING_INVITE');
  const row=await foragingInvite(db,member,input.id);
  if(cancel?(row.principal!==trainer||row.principal_account!==account):
    (row.helper!==trainer||row.helper_account!==null&&row.helper_account!==account))
    fail(404,'FORAGING_INVITE_MISSING','Invito non disponibile.');
  const status=cancel?'cancelled':input.accept?'accepted':'declined';
  if(row.status===status&&(status!=='accepted'||row.helper_context===member.revision))return {id:String(row.id),status};
  const command=JSON.parse(row.command) as Command;
  const context=cooperationContext(c,row.principal,row.helper,row.day,row.cost,command);
  const extra=status==='accepted'?`AND ${activeTrainer} AND ${context.guard}`:'';
  const extraArgs=status==='accepted'?[c,row.principal_account,String(row.principal),row.principal_context,...context.args]:[];
  const result=await db.prepare(`UPDATE foraging_invites SET status=?,
    helper_account=CASE WHEN ?=0 THEN ? ELSE helper_account END,
    helper_context=CASE WHEN ?=0 THEN ? ELSE helper_context END,
    helper_budget_revision=CASE WHEN ?='accepted' THEN
      (SELECT revision FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?) ELSE helper_budget_revision END
    WHERE campaign=? AND id=? AND status=? AND status IN ('pending','accepted')
      AND helper_account IS ? AND helper_context IS ? AND ${activeTrainer} ${extra}`)
    .bind(status,Number(cancel),account,Number(cancel),member.revision,status,c,row.helper,row.day,
      c,row.id,row.status,row.helper_account,row.helper_context,c,account,String(trainer),member.revision,...extraArgs).run();
  if(!result.meta.changes)fail(409,'FORAGING_INVITE_CONFLICT','Invito modificato o condizioni della collaborazione cambiate.');
  return {id:String(row.id),status};
}

type InviteView=Pick<Invite,'id'|'status'|'day'|'cost'|'principal'|'summary'> & {principal_name:string;helper_name:string};

async function inviteRows(db:D1Database,member:Member,account:string,master:boolean,before?:string){
  const t=member.trainerId,c=member.campaignId;
  return (await db.prepare(`SELECT i.id,i.status,i.day,i.cost,i.principal,i.summary,p.name principal_name,h.name helper_name
    FROM foraging_invites i JOIN trainers p ON p.campaign=i.campaign AND p.id=i.principal
    JOIN trainers h ON h.campaign=i.campaign AND h.id=i.helper
    WHERE i.campaign=? AND i.id<CAST(? AS INTEGER)
      ${master?'':'AND ((i.principal=? AND i.principal_account=?) OR (i.helper=? AND (i.helper_account IS NULL OR i.helper_account=?)))'}
    ORDER BY i.id DESC LIMIT ?`)
    .bind(c,before??'9223372036854775807',...(master?[]:[t,account,t,account]),before!==undefined||master?21:100)
    .all<InviteView>()).results.map(row=>({id:String(row.id),kind:'foraging',status:row.status,day:row.day,costUT:row.cost,
      direction:master?'master':String(row.principal)===String(t)?'outgoing':'incoming',principalName:row.principal_name,
      helperName:row.helper_name,summary:JSON.parse(row.summary)}));
}

export async function foragingCooperation(db:D1Database,member:Member,account:string){
  const t=player(member),c=member.campaignId;
  const candidates=(await db.prepare(`SELECT h.trainer id,t.name FROM scene_positions p
    JOIN scene_positions h ON h.campaign=p.campaign AND h.location=p.location AND h.trainer<>p.trainer
    JOIN trainers t ON t.campaign=h.campaign AND t.id=h.trainer AND t.trainerType='PG'
    ${visibleRoom('p')}
    LEFT JOIN scene_location_acl ha ON ha.campaign=h.campaign AND ha.location=h.location AND ha.trainer=h.trainer
    WHERE p.campaign=? AND p.trainer=? AND ${roomAllowed('d','a')} AND ${roomAllowed('d','ha')}
      AND NOT ${trainerInBattle}
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) m WHERE m.campaignId=h.campaign AND CAST(m.trainerId AS INTEGER)=h.trainer
        AND m.role='trainer' AND m.status='active') ORDER BY t.name,h.trainer`)
    .bind(c,t,c,t).all<{id:number;name:string}>()).results;
  return {ready:true,candidates,proposals:await inviteRows(db,member,account,false)};
}

export async function foragingInviteHistory(db:D1Database,member:Member,account:string,master:boolean,before?:string){
  if(master&&member.role!=='master')fail(403,'MASTER_ONLY');
  if(!master)player(member);
  if(before!==undefined&&!idPattern.test(before))fail(400,'INVALID_HISTORY_CURSOR');
  const result=await inviteRows(db,member,account,master,before??'9223372036854775807');
  const rows=result.slice(0,20);
  return {ready:true,rows,nextBefore:result.length>20?rows.at(-1)!.id:null};
}
