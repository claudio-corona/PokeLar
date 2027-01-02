import {editableItemFields,platformItem} from './platform-items.ts';
import {Hono,type Context} from 'hono';
import {defaultCampaignRules} from './rules.ts';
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
  const {results}=await c.env.DB.prepare(`SELECT m.account userId,m.role,CASE WHEN m.revoked THEN 'revoked' WHEN m.pending THEN 'pending' ELSE 'active' END status,m.revision,a.email,a.display_name displayName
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
    ON CONFLICT(campaign,account) DO UPDATE SET role='master',trainer=NULL,revision=members.revision+1,revoked=0,pending=0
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
    db.prepare('SELECT campaign,fingerprint FROM campaign_creation_receipts WHERE actor=? AND request_hash=?').bind(actor,key),
    // Every campaign starts with a clock row: without it the master time panel stays locked.
    db.prepare(`INSERT INTO campaign_clock(campaign,hour,revision,rate,effects)
      SELECT ?,NULL,0,11,'[]' WHERE EXISTS(SELECT 1 FROM campaigns WHERE id=?)
      AND NOT EXISTS(SELECT 1 FROM campaign_clock WHERE campaign=?)`).bind(id,id,id),
    db.prepare(`INSERT INTO rules(campaign,settings)
      SELECT ?,? WHERE EXISTS(SELECT 1 FROM campaigns WHERE id=?)
      AND NOT EXISTS(SELECT 1 FROM rules WHERE campaign=?)`).bind(id,JSON.stringify(defaultCampaignRules()),id,id)
  ]);
  const receipt=results[5].results[0];
  if(!receipt)fail(422,'ACCOUNT_NOT_VERIFIED');
  if(receipt.fingerprint!==fingerprint)fail(409,'CREATE_REQUEST_CONFLICT');
  return ok({campaignId:receipt.campaign,replayed:receipt.campaign!==id});
});

// Counts describe references in this campaign. Shared R2 objects must never be purged here.
platform.get('/campaigns/:id/deletion-impact',async c=>{
  const id=c.req.param('id');
  const media=['resources','audio_files','archive_files','uploads','scene_map_assets','scene_player_maps',
    'scene_machinery_media','scene_portraits','camera_location_assets'];
  const tables={trainer_pokemon:'admin_pokemon',locations:'location_directory',
    archive_documents:'documents',battle_encounters:'battle_encounters',campaign_memberships:'members',
    campaign_module_settings:'module_defs',com_messages:'messages',master_module_responses:'responses',
    master_dex_target:'dex_targets',dex_scan_logs:'dex_scans',synergy_settings:'synergy_settings',
    synergy_responses:'synergy_responses',distribution_stock:'scene_distribution_stock'};
  const counts=Object.entries(tables).map(([key,table])=>`(SELECT count(*) FROM ${table} WHERE campaign=c.id) ${key}`);
  const row=await c.env.DB.prepare(`SELECT c.name,c.status,c.revision lifecycleRevision,
    EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=c.id AND status IN ('active','paused')) battle,
    EXISTS(SELECT 1 FROM synergy_operations WHERE campaign=c.id AND status IN ('pending','authorized','rolled')) synergy,
    (SELECT count(*) FROM trainers WHERE campaign=c.id)+coalesce((SELECT archived_trainers FROM legacy_campaign_summary WHERE campaign=c.id),0) trainers,
    (SELECT count(*) FROM legacy_operations WHERE campaign=c.id)+(SELECT count(*) FROM audit WHERE campaign=c.id) operation_logs,
    (SELECT count(*) FROM legacy_distribution_rows WHERE campaign=c.id AND source='warehouse') warehouse_items,
    (SELECT count(*) FROM legacy_distribution_rows WHERE campaign=c.id AND source='mensa') mensa_items,
    (SELECT count(*) FROM legacy_excluded_effects WHERE campaign=c.id)+(SELECT count(*) FROM legacy_closed_effects WHERE campaign=c.id)+coalesce((SELECT json_array_length(effects) FROM campaign_clock WHERE campaign=c.id),0) campaign_item_effects,
    (SELECT count(*) FROM dice_rolls WHERE campaign_id=c.id) dice_roll_logs,
    (SELECT count(*) FROM (${media.map(t=>'SELECT object_key FROM '+t+' WHERE campaign=c.id').join(' UNION ')})) media_assets,
    ${counts.join(',')} FROM campaigns c WHERE c.id=?`).bind(id).first();
  if(!row)fail(404,'CAMPAIGN_NOT_AVAILABLE');
  const {name,status,lifecycleRevision,battle,synergy,...totals}=row;
  const blockers=['PURGE_DB_STORAGE_GATE'];
  if(status!=='archived')blockers.push('CAMPAIGN_NOT_ARCHIVED');
  if(battle)blockers.push('BATTLE_IN_PROGRESS');
  if(synergy)blockers.push('SYNERGY_IN_PROGRESS');
  return ok({campaignId:id,name,status,lifecycleRevision,counts:totals,completeManifest:false,deleteAllowed:false,blockers});
});

async function saveItem(c:Context<ApiEnv>){
  const db=c.env.DB,{account,token}=c.get('session'),id=c.req.param('id');
  const body=await fields(c,[...editableItemFields,'isCustom',...(id?['expectedModelRevision']:[])]);
  const prior=id?await db.prepare(`SELECT m.id,m.record,l.inventory FROM catalog_metadata m
    LEFT JOIN scene_loot_catalog l ON l.item=m.id WHERE m.kind='items' AND m.id=?`)
    .bind(id).first<{id:number;record:string;inventory:string|null}>():null;
  if(id&&!prior)fail(404,'ITEM_NOT_AVAILABLE');
  const dbId=prior?.id??await db.prepare(`SELECT max(coalesce((SELECT max(id) FROM catalog_metadata WHERE kind='items'),0),
    coalesce((SELECT max(item) FROM scene_loot_catalog),0),coalesce((SELECT max(id) FROM teaching_items),0))+1 next`).first<number>('next');
  if(!dbId||!Number.isSafeInteger(dbId))fail(409,'ITEM_ID_INVALID');
  const {item,model}=platformItem(body,dbId,prior?.record??null,prior?.inventory??null);
  const digest=await hash(token);
  // Only a successful compare-and-set may change the model used by loot and distribution.
  const write=prior?db.prepare(`UPDATE catalog_metadata SET record=? WHERE kind='items' AND id=? AND record=?
      AND (SELECT inventory FROM scene_loot_catalog WHERE item=?) IS ? AND ${adminGuard}`)
      .bind(JSON.stringify(item),dbId,prior.record,dbId,prior.inventory,digest)
    :db.prepare(`INSERT INTO catalog_metadata(kind,id,record) SELECT 'items',?,? WHERE ${adminGuard}
      AND NOT EXISTS(SELECT 1 FROM scene_loot_catalog WHERE item=?)
      AND NOT EXISTS(SELECT 1 FROM teaching_items WHERE id=?) ON CONFLICT DO NOTHING`)
      .bind(dbId,JSON.stringify(item),digest,dbId,dbId);
  const [result]=await db.batch([
    write,
    db.prepare(`INSERT INTO scene_loot_catalog(item,name,category,inventory) SELECT ?,?,?,? WHERE changes()=1
      ON CONFLICT(item) DO UPDATE SET name=excluded.name,category=excluded.category,inventory=excluded.inventory`)
      .bind(dbId,item.name,item.category,JSON.stringify(model)),
    record(db,account.id,'cam.catalog.save_item','items',String(dbId)),
    ...(!prior?[db.prepare('INSERT INTO teaching_items(id,profile) SELECT ?,NULL WHERE changes()=1').bind(dbId)]:[])
  ]);
  if(!result.meta.changes)fail(409,prior?'ITEM_MODEL_STALE':'ITEM_CONFLICT','Aggiorna il catalogo e verifica il nome dello strumento.');
  return ok({dbId});
}
platform.post('/catalog/items',saveItem);
platform.patch('/catalog/items/:id',saveItem);
const metadataFields:Record<string,Record<string,number>>={
  species:{category_it:160,pokedex_description_it:60000,pokedex_description_source:180,notes:60000},
  natures:{temperament:60000,description:60000},
  moves:{short_description:60000,comments:60000},
  abilities:{description:60000,trigger_text:255},
  'move-properties':{description:60000,notes:60000}
};
function catalogSource(kind:string){
  if(!Object.hasOwn(metadataFields,kind))fail(404,'CATALOG_NOT_AVAILABLE');
  const table=kind==='moves'?'battle_move_catalog':kind==='abilities'?'battle_ability_catalog':'catalog_metadata';
  const label=table==='catalog_metadata'?'name':'name_it';
  const filter=table==='catalog_metadata'?'kind=?':kind==='abilities'?"CAST(record->>'$.is_custom' AS INTEGER)=0":'1=1';
  return {table,label,filter,params:table==='catalog_metadata'?[kind]:[],limits:metadataFields[kind]};
}
platform.get('/catalog/items/:id?',async c=>{
  const id=c.req.param('id');
  const {results}=await c.env.DB.prepare(`SELECT record FROM catalog_metadata WHERE kind='items'
    ${id?'AND id=?':''} ORDER BY record->>'$.name' COLLATE NOCASE,id`).bind(...(id?[id]:[])).all<{record:string}>();
  if(id&&!results.length)fail(404,'ITEM_NOT_AVAILABLE');
  const items=results.map(row=>JSON.parse(row.record));
  return ok(id?{item:items[0]}:{items});
});
platform.get('/catalog/:kind/:id?',async c=>{
  const kind=c.req.param('kind'),id=c.req.param('id');
  const {table,label,filter,params,limits}=catalogSource(kind);
  const keys=Object.keys(limits);
  const columns=keys.map(k=>`record->>'$.${k}' AS ${k}`);
  const {results}=await c.env.DB.prepare(`SELECT id,record->>'$.${label}' name,${columns.join(',')}
    FROM ${table} WHERE ${filter}${id?' AND id=?':''} ORDER BY name COLLATE NOCASE,id`)
    .bind(...params,...(id?[id]:[])).all();
  const entries=await Promise.all(results.map(async({id:dbId,name,...fields})=>({
    dbId,name,fields,modelRevision:await hash(JSON.stringify([kind,dbId,name,...keys.map(k=>fields[k])]))
  })));
  if(id&&!entries.length)fail(404,'CATALOG_NOT_AVAILABLE');
  return ok(id?{entry:entries[0]}:{entries});
});
platform.patch('/catalog/:kind/:id',async c=>{
  const kind=c.req.param('kind'),id=c.req.param('id');
  const {table,label,filter,params,limits}=catalogSource(kind);
  const {fields:changes,expectedModelRevision}=await fields(c,['fields','expectedModelRevision']);
  if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length||
    typeof expectedModelRevision!=='string')fail(422,'CATALOG_FIELDS_INVALID');
  const edits=Object.entries(changes);
  for(const [key,value] of edits){
    if(!Object.hasOwn(limits,key)||(value!==null&&(typeof value!=='string'||[...value].length>limits[key])))
      fail(422,'CATALOG_FIELDS_INVALID');
  }
  const db=c.env.DB,{account,token}=c.get('session');
  const row=await db.prepare(`SELECT id,record FROM ${table} WHERE ${filter} AND id=?`)
    .bind(...params,id).first<{id:number;record:string}>();
  if(!row)fail(404,'CATALOG_NOT_AVAILABLE');
  const current=JSON.parse(row.record);
  const revision=await hash(JSON.stringify([kind,row.id,current[label],...Object.keys(limits).map(k=>current[k])]));
  if(revision!==expectedModelRevision)fail(409,'CATALOG_STALE');
  const [write]=await db.batch([
    db.prepare(`UPDATE ${table} SET record=json_set(record,${edits.map(()=> '?,?').join(',')})
      WHERE ${filter} AND id=? AND record=? AND ${adminGuard}`)
      .bind(...edits.flatMap(([k,v])=>['$.'+k,v]),...params,id,row.record,await hash(token)),
    record(db,account.id,'cam.catalog.metadata',kind,id)
  ]);
  if(!write.meta.changes)fail(409,'CATALOG_STALE');
  return ok({});
});
