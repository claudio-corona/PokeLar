import {Hono,type Context} from 'hono';
import {fail,hash} from './auth.ts';
import {ok,type ApiEnv} from './http.ts';

const users=`SELECT id userId,email,display_name displayName,
  CASE active WHEN 1 THEN 'active' ELSE inactive_status END status,
  platform_role platformRole,revision authRevision,google_sub<>'' AND google_sub NOT LIKE 'invite:%' verified FROM accounts`;
type User={userId:string;verified:number};
const project=(row:User)=>({...row,verified:!!row.verified});
const master=`EXISTS(SELECT 1 FROM active_members m JOIN accounts a ON a.id=m.account
  WHERE m.campaign=campaigns.id AND m.role='master' AND m.trainer IS NULL AND a.active=1 AND a.google_sub<>'')`;
const lifecycleBlock=`CASE
  WHEN status='archived' AND NOT ${master} THEN 'CAMPAIGN_NO_MASTER'
  WHEN status='active' AND EXISTS(SELECT 1 FROM battle_encounters b WHERE b.campaign=campaigns.id
    AND b.status IN ('active','paused')) THEN 'BATTLE_IN_PROGRESS'
  WHEN status='active' AND EXISTS(SELECT 1 FROM synergy_operations s WHERE s.campaign=campaigns.id
    AND s.status IN ('pending','authorized','rolled')) THEN 'SYNERGY_IN_PROGRESS' END`;

export const platform=new Hono<ApiEnv>();
platform.use('*',async(c,next)=>{
  if(c.get('session').platformRole!=='admin')fail(403,'ADMIN_REQUIRED');
  await next();
});
platform.get('/users',async c=>{
  const q=c.req.query('q')??'',after=c.req.query('after')??'0';
  if(new TextEncoder().encode(q).length>191||!/^\d{1,20}$/.test(after))fail(422,'ACCOUNT_SEARCH_INVALID');
  const term=q.trim().toLowerCase();
  const {results}=await c.env.DB.prepare(users+` WHERE CAST(id AS INTEGER)>CAST(? AS INTEGER)
    AND (instr(lower(email),?) OR instr(lower(display_name),?)) ORDER BY CAST(id AS INTEGER) LIMIT 201`)
    .bind(after,term,term).all<User>();
  return ok({users:results.slice(0,200).map(project),nextAfter:results.length>200?results[199].userId:null});
});
platform.get('/users/:id',async c=>{
  const user=await c.env.DB.prepare(users+' WHERE id=?').bind(c.req.param('id')).first<User>();
  if(!user)fail(404,'ACCOUNT_NOT_AVAILABLE');
  return ok({user:project(user)});
});
platform.get('/campaigns',async c=>{
  const {results}=await c.env.DB.prepare(`SELECT c.id campaignId,c.name,c.status,c.revision lifecycleRevision,
    count(m.account) activeMemberships,count(CASE WHEN m.role='master' AND m.trainer IS NULL
      AND a.active=1 AND a.google_sub<>'' THEN 1 END) activeMasters
    FROM campaigns c LEFT JOIN active_members m ON m.campaign=c.id LEFT JOIN accounts a ON a.id=m.account
    GROUP BY c.id ORDER BY c.name,c.id`).all();
  return ok({campaigns:results});
});
platform.get('/campaigns/:id/masters',async c=>{
  const id=c.req.param('id');
  if(!await c.env.DB.prepare('SELECT 1 FROM campaigns WHERE id=?').bind(id).first())fail(404,'CAMPAIGN_NOT_AVAILABLE');
  const {results}=await c.env.DB.prepare(`SELECT m.account userId,m.role,CASE m.revoked WHEN 1 THEN 'revoked' ELSE 'active' END status,m.revision,a.email,a.display_name displayName
    FROM members m JOIN accounts a ON m.account=a.id WHERE m.campaign=? ORDER BY CAST(m.account AS INTEGER)`).bind(id).all();
  return ok({members:results});
});
platform.patch('/campaigns/:id/status',async c=>{
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body))fail(422,'LIFECYCLE_INVALID');
  const {status,expectedLifecycleRevision:revision}=body;
  if(typeof status!=='string'||!['active','archived'].includes(status)||typeof revision!=='string'||!/^\d+$/.test(revision)||
    Object.keys(body).some(k=>!['status','expectedLifecycleRevision'].includes(k)))fail(422,'LIFECYCLE_INVALID');
  const db=c.env.DB,id=c.req.param('id'),actor=c.get('session').account.id;
  // Evaluate the blockers and write the audit entry in the same D1 transaction.
  const [before,update]=await db.batch<{revision:string;status:string;reason:string|null}>([
    db.prepare(`SELECT status,revision,${lifecycleBlock} reason FROM campaigns WHERE id=?`).bind(id),
    db.prepare(`UPDATE campaigns SET status=?,revision=revision+1 WHERE id=? AND revision=? AND status<>?
      AND (${lifecycleBlock}) IS NULL AND ${adminGuard}`)
      .bind(status,id,revision,status,await hash(c.get('session').token)),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(id,actor,'cam.lifecycle.'+status)
  ]);
  const row=before.results[0];
  if(!row)fail(404,'CAMPAIGN_NOT_AVAILABLE');
  if(row.revision!==revision)fail(409,'LIFECYCLE_STALE');
  if(row.status!==status&&!update.meta.changes)fail(409,String(row.reason??'LIFECYCLE_STALE'));
  return ok({});
});
platform.get('/status',async c=>{
  const counts=await c.env.DB.prepare(`SELECT (SELECT count(*) FROM campaigns) campaign_config,
    (SELECT count(*) FROM accounts) app_users,(SELECT count(*) FROM members) campaign_memberships`).first();
  const {results:audit}=await c.env.DB.prepare(`SELECT action,'campaign' entity_type,campaign entity_id,created_at
    FROM audit WHERE action LIKE 'cam.lifecycle.%' UNION ALL SELECT action,entity_type,entity_id,created_at FROM platform_audit ORDER BY created_at DESC LIMIT 50`).all();
  return ok({counts,audit,purgeEnabled:false});
});

// Recheck the actor inside the same D1 batch as each security mutation.
const adminGuard=`EXISTS(SELECT 1 FROM accounts a JOIN sessions s ON s.account=a.id
  WHERE a.platform_role='admin' AND a.active=1 AND s.digest=? AND s.revision=a.revision AND s.expires>unixepoch())`;
function record(db:D1Database,actor:string,action:string,entity:string,id:string,target:string|null=null){
  return db.prepare(`INSERT INTO platform_audit(actor,action,entity_type,entity_id,target)
    SELECT ?,?,?,?,? WHERE changes()=1`).bind(actor,action,entity,id,target);
}
async function fields(c:Context<ApiEnv>,allowed:string[]){
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))
    fail(422,'INVALID_FIELDS');
  return body;
}
const validRevision=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,18}$/.test(v);

platform.post('/users',async c=>{
  const body=await fields(c,['email']);
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  if(email.length>191||!/^[_a-z0-9+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)||email.includes('..'))
    fail(422,'INVITATION_INVALID');
  const db=c.env.DB,{account,token}=c.get('session');
  // Keep the numeric client contract without reusing IDs absent from a partial export.
  const id=String(100000000000000+Number.parseInt(crypto.randomUUID().replaceAll('-','').slice(0,12),16));
  const [write]=await db.batch([
    db.prepare(`INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active,inactive_status)
      SELECT ?,?,?,?,'standard','1',0,'pending' WHERE ${adminGuard} AND NOT EXISTS(SELECT 1 FROM accounts WHERE email=?)`)
      .bind(id,email,'invite:'+crypto.randomUUID(),email,await hash(token),email),
    record(db,account.id,'cam.account.invite','account',id)
  ]);
  if(!write.meta.changes)fail(409,'ACCOUNT_ALREADY_EXISTS');
  return ok({userId:id});
});

platform.patch('/users/:id',async c=>{
  const {status,platformRole:role,expectedAuthRevision:rev}=await fields(c,['status','platformRole','expectedAuthRevision']);
  if(!validRevision(rev)||(role!=='admin'&&role!=='standard')||
    (status!=='active'&&status!=='disabled'&&status!=='revoked'))fail(422,'ACCOUNT_STATE_INVALID');
  const db=c.env.DB,id=c.req.param('id'),{account,token}=c.get('session');
  const [prior,write]=await db.batch<User&{authRevision:string}>([
    db.prepare(users+' WHERE id=?').bind(id),
    db.prepare(`UPDATE accounts SET active=?,inactive_status=?,platform_role=?,revision=revision+1
      WHERE id=? AND revision=? AND ${adminGuard}
      AND (?=0 OR (google_sub<>'' AND google_sub NOT LIKE 'invite:%'))
      AND (?=1 OR EXISTS(SELECT 1 FROM accounts a WHERE a.id<>? AND a.active=1
        AND a.platform_role='admin' AND a.google_sub<>'' AND a.google_sub NOT LIKE 'invite:%'))`)
      .bind(Number(status==='active'),status==='active'?'disabled':status,role,id,rev,await hash(token),
        Number(status==='active'),Number(status==='active'&&role==='admin'),id),
    record(db,account.id,'cam.account.security','account',id)
  ]);
  const user=prior.results[0];
  if(!user)fail(404,'ACCOUNT_NOT_AVAILABLE');
  if(user.authRevision!==rev)fail(409,'ACCOUNT_STALE');
  if(status==='active'&&!user.verified)fail(422,'ACCOUNT_NOT_VERIFIED');
  if(!write.meta.changes)fail(409,'LAST_ADMIN');
  return ok({});
});

platform.on(['PUT','DELETE'],'/campaigns/:campaign/masters/:id',async c=>{
  const grant=c.req.method==='PUT';
  const {expectedMembershipRevision:rev,replaceTrainer=false}=await fields(c,
    grant?['expectedMembershipRevision','replaceTrainer']:['expectedMembershipRevision']);
  if(typeof replaceTrainer!=='boolean'||(!validRevision(rev)&&!(grant&&rev===null)))fail(422,'MEMBERSHIP_INVALID');
  const db=c.env.DB,{account,token}=c.get('session'),campaign=c.req.param('campaign'),id=c.req.param('id');
  const digest=await hash(token);
  const write=grant?db.prepare(`INSERT INTO members(campaign,account,role,trainer,revision,revoked)
    SELECT ?,?,'master',NULL,'1',0 WHERE ${adminGuard}
      AND EXISTS(SELECT 1 FROM campaigns WHERE id=?)
      AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND active=1 AND google_sub<>'' AND google_sub NOT LIKE 'invite:%')
      AND (SELECT revision FROM members WHERE campaign=? AND account=?) IS ?
    ON CONFLICT(campaign,account) DO UPDATE SET role='master',trainer=NULL,revision=members.revision+1,revoked=0
      WHERE members.role='master' OR ?=1`).bind(campaign,id,digest,campaign,id,campaign,id,rev,Number(replaceTrainer))
    :db.prepare(`UPDATE members SET revoked=1,revision=revision+1 WHERE campaign=? AND account=?
      AND role='master' AND revoked=0 AND revision=? AND ${adminGuard}
      AND EXISTS(SELECT 1 FROM active_members m JOIN accounts a ON a.id=m.account
        WHERE m.campaign=? AND m.account<>? AND m.role='master' AND a.active=1 AND a.google_sub<>'')`)
      .bind(campaign,id,rev,digest,campaign,id);
  const [prior,result]=await db.batch<{role:string|null;revision:string|null;revoked:number;verified:number}>([
    db.prepare(`SELECT m.role,m.revision,m.revoked,a.active AND a.google_sub<>'' AND a.google_sub NOT LIKE 'invite:%' verified
      FROM accounts a CROSS JOIN campaigns c LEFT JOIN members m ON m.account=a.id AND m.campaign=c.id
      WHERE a.id=? AND c.id=?`).bind(id,campaign),write,
    record(db,account.id,grant?'cam.master.grant':'cam.master.revoke','campaign',campaign,id)
  ]);
  const row=prior.results[0];
  if(!row)fail(404,'ACCOUNT_OR_CAMPAIGN_NOT_AVAILABLE');
  if(row.revision!==rev)fail(409,'MEMBERSHIP_STALE');
  if(grant&&!row.verified)fail(422,'ACCOUNT_NOT_VERIFIED');
  if(grant&&row.role==='trainer'&&!replaceTrainer)fail(409,'ROLE_REPLACEMENT_REQUIRED');
  if(!grant&&(row.revoked||row.role!=='master'))fail(404,'MASTER_NOT_AVAILABLE');
  if(!result.meta.changes)fail(409,grant?'MEMBERSHIP_STALE':'LAST_MASTER');
  return ok({});
});

platform.post('/campaigns',async c=>{
  const body=await fields(c,['name','masterUserId','requestKey']);
  const name=typeof body.name==='string'?body.name.trim():'',uid=body.masterUserId??null;
  if(!name||[...name].length>120||/[\x00-\x1f\x7f]/.test(name)||
    typeof body.requestKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(body.requestKey)||
    (uid!==null&&(typeof uid!=='string'||!/^[1-9]\d*$/.test(uid))))fail(422,'CAMPAIGN_CREATE_INVALID');
  const db=c.env.DB,{account,token}=c.get('session'),actor=account.id;
  const key=await hash(body.requestKey),fingerprint=await hash(JSON.stringify([name,uid]));
  const id=crypto.randomUUID().replaceAll('-','');
  const scene={revision:0,mode:'locked',areas:[],positions:[],pois:[],links:[],visibility:[],trainers:[],pokemon:[]};
  const results=await db.batch<{campaign:string;fingerprint:string}>([
    db.prepare(`INSERT INTO campaigns SELECT ?,?,'active','0' WHERE ${adminGuard}
      AND NOT EXISTS(SELECT 1 FROM campaign_creation_receipts WHERE actor=? AND request_hash=?)
      AND (? IS NULL OR EXISTS(SELECT 1 FROM accounts WHERE id=? AND active=1 AND google_sub<>'' AND google_sub NOT LIKE 'invite:%'))`)
      .bind(id,name,await hash(token),actor,key,uid,uid),
    db.prepare('INSERT INTO campaign_creation_receipts SELECT ?,?,?,? WHERE changes()=1').bind(actor,key,fingerprint,id),
    db.prepare('INSERT INTO scene_master_state SELECT ?,? WHERE changes()=1').bind(id,JSON.stringify(scene)),
    record(db,actor,'cam.campaign.create','campaign',id,uid),
    db.prepare(`INSERT INTO members(campaign,account,role,trainer,revision)
      SELECT ?,?,'master',NULL,'1' WHERE changes()=1 AND ? IS NOT NULL`).bind(id,uid,uid),
    db.prepare('SELECT campaign,fingerprint FROM campaign_creation_receipts WHERE actor=? AND request_hash=?').bind(actor,key)
  ]);
  const receipt=results[5].results[0];
  if(!receipt)fail(422,'ACCOUNT_NOT_VERIFIED');
  if(receipt.fingerprint!==fingerprint)fail(409,'CREATE_REQUEST_CONFLICT');
  return ok({campaignId:receipt.campaign,replayed:receipt.campaign!==id});
});
