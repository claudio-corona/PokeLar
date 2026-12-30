import {fail,membershipSQL,type Member} from './auth.ts';
import {prepareCrafting} from './crafting-preview.ts';
import {cooperationContext} from './foraging-invites.ts';

const idPattern=/^c:([1-9]\d{0,14})$/;
const keyPattern=/^[A-Za-z0-9_-]{16,80}$/;

export type CraftingInviteRow={
  id:number;campaign:string;principal:number;principal_account:string;principal_context:string;helper:number;
  helper_account:string|null;helper_context:string|null;helper_budget_revision:number|null;
  day:number;cost:number;command:string;token:string;summary:string;status:string;receipt_id:string|null;
};

type Command={windowRevision:string;budgetRevision:string};

function player(member:Member){
  if(member.role!=='trainer'||member.status!=='active'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  return member.trainerId;
}

const activeTrainer=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=?
  AND role='trainer' AND status='active' AND revision=?)`;

export function isCraftingInviteId(id:unknown):boolean{
  return typeof id==='string'&&idPattern.test(id);
}

export async function craftingInvite(db:D1Database,member:Member,id:unknown){
  if(typeof id!=='string')fail(400,'INVALID_CRAFTING_INVITE');
  const match=idPattern.exec(id);
  if(!match)fail(400,'INVALID_CRAFTING_INVITE');
  const row=await db.prepare('SELECT * FROM crafting_invites WHERE campaign=? AND id=?')
    .bind(member.campaignId,Number(match[1])).first<CraftingInviteRow>();
  if(!row)fail(404,'CRAFTING_INVITE_MISSING','Invito non disponibile.');
  return row;
}

export function acceptedCraftingInviteContext(invite:CraftingInviteRow){
  if(invite.status!=='accepted'||!invite.helper_account||!invite.helper_context||invite.helper_budget_revision===null)
    fail(409,'CRAFTING_INVITE_NOT_ACCEPTED','L’aiutante deve accettare la collaborazione.');
  const {campaign,helper,principal,day,cost}=invite;
  const context=cooperationContext(campaign,principal,helper,day,cost,JSON.parse(invite.command),invite.helper_budget_revision);
  const guard=`EXISTS(SELECT 1 FROM crafting_invites WHERE campaign=? AND id=? AND status='accepted'
    AND helper_account=? AND helper_context=? AND helper_budget_revision=?)
    AND ${activeTrainer} AND ${context.guard}`;
  return {
    guard,
    args:[campaign,invite.id,invite.helper_account,invite.helper_context,invite.helper_budget_revision,
      campaign,invite.helper_account,String(helper),invite.helper_context,...context.args],
  };
}

export async function inviteCrafting(db:D1Database,member:Member,account:string,body:unknown){
  const principal=Number(player(member)),c=member.campaignId;
  const input=body as {kind?:unknown;command?:unknown;helperId?:unknown;requestKey?:unknown;token?:unknown}|null;
  if(!input||input.kind!=='crafting'||typeof input.helperId!=='number'||!Number.isSafeInteger(input.helperId)||
    input.helperId<1||input.helperId===principal||typeof input.requestKey!=='string'||!keyPattern.test(input.requestKey))
    fail(400,'INVALID_CRAFTING_INVITE');
  const helper=input.helperId;
  if(input.command&&typeof input.command==='object'&&'approvalId' in input.command)
    fail(403,'CRAFTING_INVITE_CONFLICT','Collaborazione non disponibile su lavorazione già autorizzata.');
  const plan=await prepareCrafting(db,member,account,input.command,false);
  if(plan.command.mode!=='digital'||plan.summary.pool===null)
    fail(403,'CRAFTING_INVITE_MODE','Collaborazione disponibile solo per prove digitali.');
  if(plan.summary.token!==input.token)fail(409,'CRAFTING_PREVIEW_STALE','Calcola di nuovo l’anteprima.');
  const day=plan.command.day,cost=plan.summary.costUT;
  const context=cooperationContext(c,principal,helper,day,cost,plan.command);
  const command=JSON.stringify(plan.command);
  const summary={label:plan.recipe.name,recipeId:plan.recipe.recipe_id,pool:plan.summary.pool+1,costUT:cost,inputs:plan.summary.inputs};
  await db.prepare(`INSERT INTO crafting_invites(campaign,principal,principal_account,principal_context,helper,day,cost,request_key,command,token,summary)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${activeTrainer} AND ${context.guard}
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND trainerId=? AND role='trainer' AND status='active')
    ON CONFLICT(campaign,principal_account,request_key) DO NOTHING`)
    .bind(c,principal,account,member.revision,helper,day,cost,input.requestKey,command,plan.summary.token,JSON.stringify(summary),
      c,account,String(principal),member.revision,...context.args,c,String(helper)).run();
  const saved=await db.prepare('SELECT * FROM crafting_invites WHERE campaign=? AND principal_account=? AND request_key=?')
    .bind(c,account,input.requestKey).first<CraftingInviteRow>();
  if(!saved||saved.command!==command||saved.principal!==principal||saved.helper!==helper||saved.token!==plan.summary.token)
    fail(409,'CRAFTING_INVITE_CONFLICT','Collaborazione non disponibile. Verifica presenza e budget di entrambi gli allenatori.');
  return {id:'c:'+saved.id,status:saved.status};
}

export async function updateCraftingInvite(db:D1Database,member:Member,account:string,body:unknown,cancel:boolean){
  const trainer=Number(player(member)),c=member.campaignId;
  const input=body as {id?:unknown;accept?:unknown}|null;
  if(!input||!cancel&&typeof input.accept!=='boolean')fail(400,'INVALID_CRAFTING_INVITE');
  const row=await craftingInvite(db,member,input.id);
  if(cancel?(row.principal!==trainer||row.principal_account!==account):
    (row.helper!==trainer||row.helper_account!==null&&row.helper_account!==account))
    fail(404,'CRAFTING_INVITE_MISSING','Invito non disponibile.');
  const status=cancel?'cancelled':input.accept?'accepted':'declined';
  if(row.status===status&&(status!=='accepted'||row.helper_context===member.revision))return {id:'c:'+row.id,status};
  const command=JSON.parse(row.command) as Command;
  const context=cooperationContext(c,row.principal,row.helper,row.day,row.cost,command);
  const extra=status==='accepted'?`AND ${activeTrainer} AND ${context.guard}`:'';
  const extraArgs=status==='accepted'?[c,row.principal_account,String(row.principal),row.principal_context,...context.args]:[];
  const result=await db.prepare(`UPDATE crafting_invites SET status=?,
    helper_account=CASE WHEN ?=0 THEN ? ELSE helper_account END,
    helper_context=CASE WHEN ?=0 THEN ? ELSE helper_context END,
    helper_budget_revision=CASE WHEN ?='accepted' THEN
      (SELECT revision FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?) ELSE helper_budget_revision END
    WHERE campaign=? AND id=? AND status=? AND status IN ('pending','accepted')
      AND helper_account IS ? AND helper_context IS ? AND ${activeTrainer} ${extra}`)
    .bind(status,Number(cancel),account,Number(cancel),member.revision,status,c,row.helper,row.day,
      c,row.id,row.status,row.helper_account,row.helper_context,c,account,String(trainer),member.revision,...extraArgs).run();
  if(!result.meta.changes)fail(409,'CRAFTING_INVITE_CONFLICT','Invito modificato o condizioni della collaborazione cambiate.');
  return {id:'c:'+row.id,status};
}

type InviteView=Pick<CraftingInviteRow,'id'|'status'|'day'|'cost'|'principal'|'summary'> & {principal_name:string;helper_name:string};

export async function craftingInviteRows(db:D1Database,member:Member,account:string,master:boolean,before?:string){
  if(master&&member.role!=='master')fail(403,'MASTER_ONLY');
  if(!master)player(member);
  const t=member.trainerId,c=member.campaignId;
  const cursor=before===undefined?'9223372036854775807':(idPattern.exec(before)?.[1]??null);
  if(cursor===null)fail(400,'INVALID_HISTORY_CURSOR');
  return (await db.prepare(`SELECT i.id,i.status,i.day,i.cost,i.principal,i.summary,p.name principal_name,h.name helper_name
    FROM crafting_invites i JOIN trainers p ON p.campaign=i.campaign AND p.id=i.principal
    JOIN trainers h ON h.campaign=i.campaign AND h.id=i.helper
    WHERE i.campaign=? AND i.id<CAST(? AS INTEGER)
      ${master?'':'AND ((i.principal=? AND i.principal_account=?) OR (i.helper=? AND (i.helper_account IS NULL OR i.helper_account=?)))'}
    ORDER BY i.id DESC LIMIT ?`)
    .bind(c,cursor,...(master?[]:[t,account,t,account]),before!==undefined||master?21:100)
    .all<InviteView>()).results.map(row=>({
      id:'c:'+row.id,
      kind:'crafting' as const,
      status:row.status,
      day:row.day,
      costUT:row.cost,
      direction:master?'master':String(row.principal)===String(t)?'outgoing':'incoming',
      principalName:row.principal_name,
      helperName:row.helper_name,
      summary:JSON.parse(row.summary),
    }));
}
