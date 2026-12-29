import {Hono} from 'hono';
import {fail} from './auth.ts';
import {ok,type ApiEnv} from './http.ts';

const users=`SELECT id userId,email,display_name displayName,
  CASE active WHEN 1 THEN 'active' ELSE 'disabled' END status,
  platform_role platformRole,revision authRevision,google_sub<>'' verified FROM accounts`;
type User={userId:string;verified:number};
const project=(row:User)=>({...row,verified:!!row.verified});
const master=`EXISTS(SELECT 1 FROM members m JOIN accounts a ON a.id=m.account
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
    FROM campaigns c LEFT JOIN members m ON m.campaign=c.id LEFT JOIN accounts a ON a.id=m.account
    GROUP BY c.id ORDER BY c.name,c.id`).all();
  return ok({campaigns:results});
});
platform.get('/campaigns/:id/masters',async c=>{
  const id=c.req.param('id');
  if(!await c.env.DB.prepare('SELECT 1 FROM campaigns WHERE id=?').bind(id).first())fail(404,'CAMPAIGN_NOT_AVAILABLE');
  const {results}=await c.env.DB.prepare(`SELECT m.account userId,m.role,'active' status,m.revision,a.email,a.display_name displayName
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
      AND (${lifecycleBlock}) IS NULL AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND active=1 AND platform_role='admin')`)
      .bind(status,id,revision,status,actor),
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
    FROM audit WHERE action LIKE 'cam.lifecycle.%' ORDER BY id DESC LIMIT 50`).all();
  return ok({counts,audit,purgeEnabled:false});
});
