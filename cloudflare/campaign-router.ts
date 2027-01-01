import {fail,hash,membershipSQL} from './auth.ts';
import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {confirmRest} from './item-effects.ts';
import {battery,pokemonCenter,collectiveMeal,advanceClock,cancelCampaignEffects} from './battery.ts';
import {rules} from './rules.ts';

export const campaignRouter=new Hono<ApiEnv>();

campaignRouter.all('/progression/rules',async c=>ok(await rules(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));
for(const [path,run] of Object.entries({
  center:pokemonCenter,feed:collectiveMeal,time:advanceClock,'effects/cancel':cancelCampaignEffects
})){
  campaignRouter.all('/admin/campaign/'+path,async c=>ok(await run(c.env.DB,c.get('member'),c.req.raw,notifyCampaign(c,'inventory'))));
}
campaignRouter.all('/admin/campaign/rest/:id',async(c,next)=>{
  const raw=c.req.path.split('/').at(-1)??'';
  if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw)))return next();
  return ok(await confirmRest(c.env.DB,c.get('member'),c.req.raw,Number(raw),notifyCampaign(c,'inventory')));
});
for(const path of ['/admin/campaign','/admin/campaign/battery-rate','/admin/campaign/battery-adjust','/trainers/me/device']){
  campaignRouter.all(path,async(c,next)=>{
    if(path==='/trainers/me/device'&&c.req.raw.method!=='GET')return next();
    return ok(await battery(c.env.DB,c.get('member'),c.get('session').account.id,path,c.req.raw));
  });
}

campaignRouter.get('/admin/users',async c=>{
  const member=c.get('member');
  if(member.role!=='master')fail(403,'MASTER_REQUIRED');
  const {results}=await c.env.DB.prepare(`SELECT m.account userId,m.role,m.revision,a.email,a.display_name displayName,
    CASE WHEN m.revoked THEN 'revoked' WHEN m.pending THEN 'pending' ELSE 'active' END status,
    CAST(t.id AS TEXT) trainerId FROM members m JOIN accounts a ON a.id=m.account
    LEFT JOIN trainers t ON t.campaign=m.campaign AND t.id=m.trainer
    WHERE m.campaign=? ORDER BY CAST(m.account AS INTEGER)`).bind(member.campaignId).all();
  return ok({users:results});
});

campaignRouter.on(['POST','PATCH'],'/admin/users/:id?',async(c,next)=>{
  const post=c.req.method==='POST',pathId=c.req.param('id');
  if(post===!!pathId)return next();
  const member=c.get('member'),session=c.get('session'),db=c.env.DB;
  if(member.role!=='master')fail(403,'MASTER_REQUIRED');
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  const allowed=['status','trainerId','expectedMembershipRevision',...(post?['userId','email']:[])];
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail(422,'INVALID_FIELDS');
  const {status,expectedMembershipRevision:rev,trainerId:pg=null}=body;
  const validId=(id:unknown):id is string=>typeof id==='string'&&/^[1-9]\d{0,18}$/.test(id);
  if(status!=='pending'&&status!=='active'&&status!=='revoked')fail(422,'MEMBERSHIP_STATUS_INVALID');
  if(!(post&&rev===null)&&(typeof rev!=='string'||!/^\d{1,18}$/.test(rev)))fail(422,'MEMBERSHIP_STALE');
  if(pg!==null&&!validId(pg))fail(422,'PG_NOT_AVAILABLE');
  if(status==='active'&&!pg)fail(422,'PG_REQUIRED');
  let uid=pathId??body.userId;
  if('email' in body){
    if('userId' in body||status!=='pending'||pg!==null||rev!==null||typeof body.email!=='string'||
      body.email.length>191||!/^\S+@\S+\.\S+$/.test(body.email.trim()))fail(422,'INVITATION_INVALID');
    uid=await db.prepare(`SELECT id FROM accounts WHERE email=? AND active=1 AND google_sub<>'' AND google_sub NOT LIKE 'invite:%'`)
      .bind(body.email.trim().toLowerCase()).first<string>('id');
    if(!uid)fail(404,'ACCOUNT_NOT_AVAILABLE');
  }
  if(!validId(uid))fail(422,'ACCOUNT_INVALID');
  const campaign=member.campaignId,actor=session.account.id;
  const [prior,result]=await db.batch<{role:string|null;revision:string|null;verified:number;available:number}>([
    db.prepare(`SELECT m.role,m.revision,a.active AND a.google_sub<>'' AND a.google_sub NOT LIKE 'invite:%' verified,
      EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG'
        AND EXISTS(SELECT 1 FROM trainer_sheets ts WHERE ts.campaign=trainers.campaign AND ts.trainer=trainers.id
          AND coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0)=0)) available
      FROM accounts a LEFT JOIN members m ON m.account=a.id AND m.campaign=? WHERE a.id=?`).bind(campaign,pg,campaign,uid),
    db.prepare(`INSERT INTO members(campaign,account,role,trainer,revision,revoked,pending)
      SELECT ?,a.id,'trainer',CASE WHEN ? THEN m.trainer ELSE ? END,'1',?,?
      FROM accounts a LEFT JOIN members m ON m.account=a.id AND m.campaign=?
      WHERE a.id=? AND m.revision IS ? AND (m.role IS NULL OR m.role='trainer')
        AND (?=0 OR m.account IS NOT NULL)
        AND (?=0 OR (a.active=1 AND a.google_sub<>'' AND a.google_sub NOT LIKE 'invite:%'))
        AND (?=1 OR ? IS NULL OR EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG'
          AND EXISTS(SELECT 1 FROM trainer_sheets ts WHERE ts.campaign=trainers.campaign AND ts.trainer=trainers.id
            AND coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0)=0)))
        AND EXISTS(SELECT 1 FROM (${membershipSQL}) x JOIN sessions s ON s.account=x.account
          JOIN accounts u ON u.id=s.account AND u.revision=s.revision
          WHERE x.account=? AND x.campaignId=? AND x.role='master' AND x.status='active'
            AND x.revision=? AND s.digest=? AND s.expires>unixepoch())
      ON CONFLICT(campaign,account) DO UPDATE SET trainer=excluded.trainer,revision=members.revision+1,
        revoked=excluded.revoked,pending=excluded.pending`)
      .bind(campaign,Number(status==='revoked'),pg,Number(status==='revoked'),Number(status==='pending'),
        campaign,uid,rev,Number(status==='revoked'),Number(status==='active'||'email' in body),
        Number(status==='revoked'),pg,campaign,pg,actor,campaign,member.revision,await hash(session.token)),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
      .bind(campaign,actor,'cam.player.'+status+'/'+uid)
  ]);
  const row=prior.results[0];
  if(!row)fail(404,'ACCOUNT_NOT_AVAILABLE');
  if(row.revision!==rev)fail(409,'MEMBERSHIP_STALE');
  if(row.role==='master')fail(403,'MASTER_MANAGED_BY_PLATFORM');
  if(!row.role&&status==='revoked')fail(404,'MEMBERSHIP_NOT_AVAILABLE');
  if(status==='active'&&!row.verified)fail(422,'ACCOUNT_NOT_VERIFIED');
  if(pg&&status!=='revoked'&&!row.available)fail(422,'PG_NOT_AVAILABLE');
  if(!result.meta.changes)fail(409,'CONTEXT_STALE');
  return ok({});
});

campaignRouter.get('/admin/logs',async c=>{
  const m=c.get('member');
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  return ok({logs:await campaignLogs(c.env.DB,m.campaignId,200)});
});

async function campaignLogs(db:D1Database,campaign:string,limit:15|200){
  const logs=await db.prepare(`SELECT id,actor_user_id,actor_email,actor_role,action,entity_type,entity_id,details_json,created_at
    FROM legacy_operations WHERE campaign=?
    UNION ALL SELECT -id,account,NULL,NULL,action,'campaign',campaign,NULL,created_at
    FROM audit WHERE campaign=? ORDER BY created_at DESC,id DESC LIMIT ?`).bind(campaign,campaign,limit).all();
  return logs.results;
}

campaignRouter.get('/admin/dashboard',async c=>{
  const m=c.get('member');
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  const db=c.env.DB,id=m.campaignId;
  const [campaign,counts,pendingUsers,recentLogs]=await Promise.all([
    db.prepare(`SELECT c.name campaign_name,coalesce(l.data_mode,'db_only') data_mode,l.updated_at
      FROM campaigns c LEFT JOIN legacy_campaign_summary l ON l.campaign=c.id WHERE c.id=?`).bind(id).first(),
    db.prepare(`SELECT
      (SELECT count(*) FROM trainers WHERE campaign=c.id)+coalesce(l.archived_trainers,0) trainersTotal,
      coalesce(l.archived_trainers,0) trainersArchived,
      (SELECT count(*) FROM trainers WHERE campaign=c.id AND trainerType='PG') trainersPg,
      (SELECT count(*) FROM trainers WHERE campaign=c.id AND trainerType='PNG') trainersPng,
      (SELECT count(*) FROM active_members m JOIN accounts a ON m.account=a.id WHERE m.campaign=c.id AND a.active=1) usersActive,
      (SELECT count(*) FROM members WHERE campaign=c.id AND pending=1) usersPending,
      (SELECT count(*) FROM admin_pokemon WHERE campaign=c.id) pokemonTotal,
      (SELECT count(*) FROM admin_pokemon WHERE campaign=c.id AND coalesce(card->>'$.isReserve',0)=0) pokemonActive,
      (SELECT count(*) FROM admin_pokemon WHERE campaign=c.id AND card->>'$.isReserve'=1) pokemonReserve,
      (SELECT count(*) FROM catalog_metadata WHERE kind='items') items,
      (SELECT count(*) FROM documents WHERE campaign=c.id) archiveDocs,
      (SELECT count(*) FROM location_directory WHERE campaign=c.id) locations,
      (SELECT count(*) FROM species) species,(SELECT count(*) FROM battle_move_catalog) moves,
      (SELECT count(*) FROM battle_ability_catalog) abilities,
      (SELECT count(*) FROM legacy_distribution_rows WHERE campaign=c.id AND source='warehouse') warehouseItems,
      (SELECT count(*) FROM legacy_distribution_rows WHERE campaign=c.id AND source='mensa') mensaItems
      FROM campaigns c LEFT JOIN legacy_campaign_summary l ON l.campaign=c.id WHERE c.id=?`).bind(id).first(),
    db.prepare(`SELECT a.id,a.email,a.display_name,NULL avatar_url,'pending' status,m.trainer trainer_id,
      NULL access_note,NULL last_login_at,NULL created_at FROM members m JOIN accounts a ON a.id=m.account
      WHERE m.campaign=? AND m.pending=1 AND m.role='trainer' ORDER BY a.id`).bind(id).all(),
    campaignLogs(db,id,15)
  ]);
  return ok({campaign,counts,pendingUsers:pendingUsers.results,recentLogs});
});

// POST /admin/campaign/cleanup — port of public/api/campaign_cleanup.php.
// Campaign-scoped maintenance that never touches configurations, stock, resource
// ledgers or daily limits. PHP builds its retention guards from information_schema;
// here they are static NOT EXISTS per D1 foreign key. The PHP steps for tables that
// do not exist in D1 are skipped: location_action_requests, cf_invite_proposals
// (PHP continue), as_collaboration_invites, trainer_pokemon progression (3.01 not
// ported, no progression column yet) and location_runtime. PHP joins as_operations
// by id only; D1 keys operations by (campaign,id,canonical_day), so every operation
// join here carries the full key.
campaignRouter.post('/admin/campaign/cleanup',async c=>{
  const member=c.get('member'),db=c.env.DB,campaign=member.campaignId;
  // PHP: DomainException('Accesso riservato al Master.',403).
  if(member.role!=='master')fail(403,'MASTER_REQUIRED');
  // pokelar_read_json_body: an empty body reads as [], invalid JSON or a scalar
  // answers 400 before any campaign logic runs; a JSON array passes through and is
  // rejected by the keys check below, exactly like PHP's array_keys diff.
  const text=await c.req.text().catch(()=>null);
  let body:unknown=[];
  if(text!==null&&text.trim()!==''){
    try{body=JSON.parse(text);}catch{fail(400,'INVALID_JSON','Payload JSON non valido.');}
    if(typeof body!=='object'||body===null)fail(400,'INVALID_JSON','Payload JSON non valido.');
  }
  const fields=body as Record<string,unknown>;
  // PHP line 7: unexpected keys, mode and confirmation share a single 400.
  if(Object.keys(fields).some(key=>!['domain','mode','confirmation'].includes(key))||
    (fields.mode!=='history'&&fields.mode!=='reset')||fields.confirmation!=='PULISCI '+campaign)
    fail(400,'CLEANUP_CONFIRMATION_INVALID','Conferma di pulizia non valida.');
  const domain=fields.domain;
  // PHP groups, with entity_operations kept as scene_entity_operations (0033).
  const groups:string[]|null=domain==='locations'?[]
    :domain==='entities'?['scene_entity_operations']
    :domain==='activities'?['as_training_entries','as_training_batches','as_repair_links','as_session_control','as_session_steps','as_participants','as_operations']
    :domain==='battles'?['battle_encounters']
    :null;
  if(!groups)fail(400,'CLEANUP_DOMAIN_INVALID','Ambito non valido.');
  const reset=fields.mode==='reset';
  const statements:D1PreparedStatement[]=[];
  const counted:[number,string][]=[];
  const run=(sql:string,table?:string)=>{
    if(table!==undefined)counted.push([statements.length,table]);
    statements.push(db.prepare(sql).bind(campaign));
  };
  if(reset){
    if(domain==='entities'){
      // PHP also clears open_key; D1's scene_entity_operations has no such column.
      run("UPDATE scene_entity_operations SET status='cancelled' WHERE campaign=? AND status='pending'");
    }
    if(domain==='battles')run("UPDATE battle_encounters SET status='ended',revision=revision+1 WHERE campaign=? AND status<>'ended'");
    if(domain==='activities'){
      // as_collaboration_invites does not exist in D1, PHP table_exists skips it.
      run("UPDATE scene_entity_operations SET status='cancelled' WHERE campaign=? AND status='pending' AND EXISTS(SELECT 1 FROM as_repair_links r WHERE r.campaign=scene_entity_operations.campaign AND r.entity_operation_id=scene_entity_operations.id)");
      run(`UPDATE as_operations SET status='failed',result_json='{"maintenanceReset":true}' WHERE campaign=? AND status='started'`);
      run('UPDATE as_participants SET open_trainer=NULL WHERE campaign=?');
      run("UPDATE as_training_entries SET status='declined',approval_json=NULL WHERE campaign=? AND status IN ('requested','approved')");
    }
    if(domain==='entities'){
      // Operations linked by a repair link to an entity operation cancelled above.
      run(`UPDATE as_operations SET status='failed',result_json='{"maintenanceReset":true}' WHERE campaign=? AND status='started' AND EXISTS(SELECT 1 FROM as_repair_links l JOIN scene_entity_operations e ON e.id=l.entity_operation_id WHERE l.campaign=as_operations.campaign AND l.operation_id=as_operations.id AND e.status='cancelled')`);
      run("UPDATE as_participants SET open_trainer=NULL WHERE campaign=? AND EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=as_participants.campaign AND o.id=as_participants.operation AND o.canonical_day=as_participants.canonical_day AND o.status<>'started')");
    }
  }
  if(domain==='activities'){
    // PHP clears trainer_pokemon.progression_json (trainingRequest/training); D1 has
    // no progression column yet, so there is nothing to clear. History rows follow
    // the campaign directly and, like PHP, are not reported in the deleted map.
    run('DELETE FROM pokemon_training_history WHERE campaign=?');
  }
  for(const table of groups){
    if(table==='scene_entity_operations'){
      run(`DELETE FROM scene_entity_operations WHERE campaign=? AND status<>'pending' AND NOT EXISTS(SELECT 1 FROM as_repair_links r WHERE r.campaign=scene_entity_operations.campaign AND r.entity_operation_id=scene_entity_operations.id)`,table);
    }else if(table==='battle_encounters'){
      // PHP retains every referenced ledger row; the D1 battle children would
      // otherwise cascade, so the guard mirrors the PHP retention behaviour.
      run(`DELETE FROM battle_encounters WHERE campaign=? AND status='ended' AND NOT EXISTS(SELECT 1 FROM battle_memberships r WHERE r.battle=battle_encounters.id) AND NOT EXISTS(SELECT 1 FROM battle_events r WHERE r.battle=battle_encounters.id) AND NOT EXISTS(SELECT 1 FROM battle_request_receipts r WHERE r.battle=battle_encounters.id)`,table);
    }else if(table==='as_training_entries'){
      run(`DELETE FROM as_training_entries WHERE campaign=? AND (status='declined' OR EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=as_training_entries.campaign AND o.id=as_training_entries.operation AND o.canonical_day=as_training_entries.canonical_day AND o.status<>'started'))`,table);
    }else if(table==='as_training_batches'){
      run(`DELETE FROM as_training_batches WHERE campaign=? AND NOT EXISTS(SELECT 1 FROM as_training_entries r WHERE r.campaign=as_training_batches.campaign AND r.batch=as_training_batches.id AND r.canonical_day=as_training_batches.canonical_day)`,table);
    }else if(table==='as_operations'){
      // PHP filter: status<>'started'. The information_schema guards become the
      // five child NOT EXISTS (participants, control, steps, entries, repair links).
      run(`DELETE FROM as_operations WHERE campaign=? AND status<>'started' AND NOT EXISTS(SELECT 1 FROM as_participants r WHERE r.campaign=as_operations.campaign AND r.operation=as_operations.id AND r.canonical_day=as_operations.canonical_day) AND NOT EXISTS(SELECT 1 FROM as_session_control r WHERE r.campaign=as_operations.campaign AND r.operation=as_operations.id AND r.canonical_day=as_operations.canonical_day) AND NOT EXISTS(SELECT 1 FROM as_session_steps r WHERE r.campaign=as_operations.campaign AND r.operation=as_operations.id AND r.canonical_day=as_operations.canonical_day) AND NOT EXISTS(SELECT 1 FROM as_training_entries r WHERE r.campaign=as_operations.campaign AND r.operation=as_operations.id AND r.canonical_day=as_operations.canonical_day) AND NOT EXISTS(SELECT 1 FROM as_repair_links r WHERE r.campaign=as_operations.campaign AND r.operation_id=as_operations.id AND r.canonical_day=as_operations.canonical_day)`,table);
    }else{
      // Default PHP filter: the linked operation is no longer started. Only
      // as_repair_links names its column operation_id.
      const column=table==='as_repair_links'?'operation_id':'operation';
      run(`DELETE FROM ${table} WHERE campaign=? AND EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=${table}.campaign AND o.id=${table}.${column} AND o.canonical_day=${table}.canonical_day AND o.status<>'started')`,table);
    }
  }
  const results=statements.length?await db.batch(statements):[];
  const deleted:Record<string,number>={};
  for(const [index,table] of counted)deleted[table]=results[index].meta.changes??0;
  return ok({deleted,message:'Pulizia completata. Conservati configurazioni, risorse, limiti giornalieri e record ancora referenziati.'});
});
