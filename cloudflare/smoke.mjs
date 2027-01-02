import './pokemon-map-sprites.smoke.mjs';
import './distribution-presentation.smoke.mjs';
import './battle-clash-hooks.smoke.mjs';
import './foraging-flow.smoke.mjs';
import './battle-modules.smoke.mjs';
import './battle-items-revive.smoke.mjs';
import './battle-conditions-held-will.smoke.mjs';
import './training.smoke.mjs';
import './battle-condition-bypass.smoke.mjs';
import {relinkAudioTrack} from '../src/services/relinkAudioTrack.ts';
import './screensaver-upload.smoke.mjs';
import './ordinary-roll-rules.smoke.mjs';
import './battle-items-quickfeet.smoke.mjs';
import './battle-hooks-multi-immune.smoke.mjs';
import './skill-roll.smoke.mjs';
import './crafting-flow.smoke.mjs';
import './progression-planner.smoke.mjs';
import './repair.smoke.mjs';
import './audio-reconcile.smoke.mjs';
import './battle-charges-and-cover.smoke.mjs';
import './battle-form-transition-planner.smoke.mjs';
import './battle-hp-planner.smoke.mjs';
import './battle-identity-transitions.smoke.mjs';
import './battle-lineup-and-deploy.smoke.mjs';
import './battle-move-profile-helpers.smoke.mjs';
import './battle-move-usage-planner.smoke.mjs';
import './battle-scene-closeout-planner.smoke.mjs';
import './battle-setup-planner.smoke.mjs';
import './battle-stat-moves-planner.smoke.mjs';
import './battle-status-lifecycle.smoke.mjs';
import './battle-targeting-planner.smoke.mjs';
import './repair-planner.smoke.mjs';
import './battle-ability-choices-planner.smoke.mjs';
import './battle-closeout-apply.smoke.mjs';
import './battle-commander-and-shields.smoke.mjs';
import './battle-ability-selection-planner.smoke.mjs';
import './battle-automation-planner.smoke.mjs';
import './battle-catalog-effects.smoke.mjs';
import './battle-closeout-runtime.smoke.mjs';
import './battle-conditions-planner.smoke.mjs';
import './battle-field-apply.smoke.mjs';
import './battle-field-state.smoke.mjs';
import './battle-held-berries-planner.smoke.mjs';
import './battle-held-events-planner.smoke.mjs';
import './battle-item-held-round.smoke.mjs';
import './battle-maneuvers-planner.smoke.mjs';
import './battle-move-extension-apply.smoke.mjs';
import './battle-move-items-state.smoke.mjs';
import './battle-move-profile-resolver.smoke.mjs';
import './battle-move-timing-state.smoke.mjs';
import './battle-routes-helpers.smoke.mjs';
import './battle-switcher-state.smoke.mjs';
import './battle-v6-healing.smoke.mjs';
import './battle-v6-periodic.smoke.mjs';
import './battle-v6-preparation.smoke.mjs';
import './battle-v6-secret-power.smoke.mjs';
import './battle-v6-stockpile.smoke.mjs';
import './battle-closeout-delayed.smoke.mjs';
import './battle-closeout-fury.smoke.mjs';
import './battle-closeout-restrictions.smoke.mjs';
import './battle-closeout-scene.smoke.mjs';
import './battle-closeout-stats.smoke.mjs';
import './battle-identity-abilities.smoke.mjs';
import './battle-mega-state.smoke.mjs';
import './battle-v6-lifecycle.smoke.mjs';
import './battle-ability-choices.smoke.mjs';
import './battle-entry-abilities.smoke.mjs';
import './battle-field-events.smoke.mjs';
import './battle-followup-abilities.smoke.mjs';
import './battle-form-abilities.smoke.mjs';
import './battle-on-hit-abilities.smoke.mjs';
import './battle-round-abilities.smoke.mjs';
import './battle-ability-combat.smoke.mjs';
import './battle-activity-operations-helpers.smoke.mjs';
import './battle-activity-will.smoke.mjs';
import './battle-attack-effectiveness.smoke.mjs';
import './battle-automation-helpers.smoke.mjs';
import './battle-campaign-time.smoke.mjs';
import './battle-catalog-moves.smoke.mjs';
import './battle-closeout-moves.smoke.mjs';
import './battle-closeout-hit.smoke.mjs';
import './battle-combat-modifiers.smoke.mjs';
import './battle-conditions-helpers.smoke.mjs';
import './battle-craft-rules.smoke.mjs';
import './battle-damage-base.smoke.mjs';
import './battle-damage-effects.smoke.mjs';
import './battle-dance-and-maneuvers.smoke.mjs';
import './battle-disobedience-helpers.smoke.mjs';
import './battle-effective-move.smoke.mjs';
import './battle-effects-helpers.smoke.mjs';
import './battle-evolution-helpers.smoke.mjs';
import './battle-field-profiles.smoke.mjs';
import './battle-forage-rules.smoke.mjs';
import './battle-held-event-helpers.smoke.mjs';
import './battle-held-passives.smoke.mjs';
import './battle-held-unit-split.smoke.mjs';
import './battle-identity-helpers.smoke.mjs';
import './battle-item-history.smoke.mjs';
import './battle-item-triggers.smoke.mjs';
import './battle-item-use-rules.smoke.mjs';
import './battle-log-details.smoke.mjs';
import './battle-machine-circuit.smoke.mjs';
import './battle-medicine-rules.smoke.mjs';
import './battle-mega-helpers.smoke.mjs';
import './battle-move-extensions.smoke.mjs';
import './battle-move-items.smoke.mjs';
import './battle-move-mechanics.smoke.mjs';
import './battle-move-switcher.smoke.mjs';
import './battle-move-timing.smoke.mjs';
import './battle-pokemon-skill-cleanup.smoke.mjs';
import './battle-progression-helpers.smoke.mjs';
import './battle-protection.smoke.mjs';
import './battle-puzzle-evaluator.smoke.mjs';
import './battle-redirect-targets.smoke.mjs';
import './battle-v6-helpers.smoke.mjs';
import './battle-vitamin-rules.smoke.mjs';
import './battle-will-helpers.smoke.mjs';
import './battle-wounds.smoke.mjs';
import './legacy-distribution.smoke.mjs';
import './admin-catalog.smoke.mjs';
import './admin-workspace.smoke.mjs';
import './admin-inventory.smoke.mjs';
import './campaign-cleanup.smoke.mjs';
import {battleDefenseGuardSQL,readBattleDefense} from './battle-defense.ts';
import {battleConditionImmune,battleStatusDamageSuppressed} from './battle-condition-immunity.ts';
import {battleCatalogueMetadata} from './battle-catalogue.ts';
import {battleFormulaPool} from './battle-formulas.ts';
import {escalateCondition,progressiveDamageRoll} from './battle-rules.ts';
import {craftingOutcome} from './crafting-outcome.ts';
import {damageEnvironment,computeDamageWithWeather,conditionBlockedByField,damageAfterType,typeModifier} from './battle-rules.ts';
import {mock} from 'node:test';
import {readFileSync as readMigration} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import assert from 'node:assert/strict';
import worker from './worker.ts';
import {hash} from './auth.ts';
import {createPuzzle,checkPuzzle,puzzleChallenge,puzzleSequence,puzzleNow} from './entity-puzzles.ts';

assert.equal(battleFormulaPool('Grazia + 1',{socialStats:{cute:3}}),4);
assert.equal(battleFormulaPool('(Destrezza o Forza) + Rissa',{stats:{dex:3,str:5},skills:{brawl:2}}),7);
assert.equal(battleFormulaPool('Speciale + Potenza',{stats:{spe:4}},2),6);
assert.equal(battleFormulaPool('formula sconosciuta',{stats:{spe:4}}),null);
assert.equal(battleFormulaPool('('.repeat(30)+'1'+')'.repeat(30),{}),null);

assert.throws(()=>battleCatalogueMetadata({mechanics_json:JSON.stringify({version:1,mechanics:[{kind:'unknown'}]})}));
assert.deepEqual(battleCatalogueMetadata({power:'3',reaction:'Reazione 2'}),{power:3,reaction:'Reazione 2',properties:undefined});

assert.equal(battleConditionImmune({types:'Elettro'},'paralysis',null),true);
assert.equal(battleConditionImmune({abilities:['insomnia']},'sleep',null),true);
assert.equal(battleStatusDamageSuppressed({abilities:['magic-guard']},'burn'),true);

const sql=new DatabaseSync(':memory:');
migrate(sql);
const DB={
  prepare(text){
    const query=sql.prepare(text);
    let params=[];
    return {
      bind(...args){params=args;return this;},
      run(){const result=query.run(...params);return {...result,meta:{changes:result.changes}};},
      first(column){const row=query.get(...params);return (column?row?.[column]:row)??null;},
      all(){return {results:query.all(...params),meta:{changes:sql.prepare("SELECT changes() n").get().n}};}
    };
  },
  batch(items){
    sql.exec('SAVEPOINT d1_batch');
    try{const results=items.map(x=>x.all());sql.exec('RELEASE d1_batch');return results;}
    catch(e){sql.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');throw e;}
  }
};
{
  const {resolveBattleForm}=await import('./battle-form-catalog.ts');
  sql.exec(`SAVEPOINT forms;
    INSERT INTO species(id,dex) VALUES(1,'#718'),(2,'#718'),(3,'#999'),(4,'#718');
    INSERT INTO battle_form_keys VALUES(1,''),(2,'zygarde-100'),(3,'zygarde-100');
    INSERT INTO pokemon_templates VALUES(1,'{}'),(2,'{"hpBase":10}'),(3,'{}');`);
  assert.equal((await resolveBattleForm(DB,1,'zygarde-100')).template.hpBase,10);
  assert.equal((await resolveBattleForm(DB,2,'')).speciesId,1);
  assert.equal(await resolveBattleForm(DB,1,'zygarde-10'),null);
  sql.exec("INSERT INTO battle_form_keys VALUES(4,'zygarde-100')");
  assert.equal(await resolveBattleForm(DB,1,'zygarde-100'),null);
  sql.exec('ROLLBACK TO forms; RELEASE forms');
}
const events=[];
const env={DB,MEDIA:{get:key=>({body:key,size:key.length})},ROOMS:{idFromName:v=>v,get:id=>({fetch:async(url,init)=>events.push([id,JSON.parse(init.body)])})}};
sql.exec("INSERT INTO campaigns VALUES ('master','Demo','active','1')");
for(const id of ['1','2','3']){
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master',?,?,?,'1')").run(id,id==='1'?'master':'trainer',id==='1'?null:id);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
  if(id!=='1')sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(id,'PG'+id);
}
function call(id,path,method='GET',body,revision='1:1:1'){
  return worker.fetch(new Request('https://example.test/api/'+path,{method,headers:{
    Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':revision
  },body:JSON.stringify(body)}),env,{waitUntil(){}});
}
assert.equal((await call('4','auth/me')).status,401);
{
  sql.exec("SAVEPOINT platform_check");
    sql.exec(`INSERT INTO legacy_campaign_summary VALUES('master',1,'db_only',NULL);
      INSERT INTO legacy_operations VALUES('master',7,'1',NULL,'master','test','item','1',NULL,'2025-01-01');
      INSERT INTO legacy_distribution_sources VALUES('master','warehouse',3);
      INSERT INTO legacy_distribution_rows VALUES('master','warehouse',5,'{"legacy":{"id":5}}');`);
    for(const path of ['admin/dashboard','admin/logs'])assert.equal((await call('2',path)).status,403);
    const dashboard=await (await call('1','admin/dashboard')).json();
    assert.equal(dashboard.counts.trainersTotal,3);
    assert.equal(dashboard.counts.warehouseItems,1);
    assert.equal(dashboard.recentLogs[0].action,'test');
    const preflight=await (await call('1','admin/distribution','POST',{action:'preflight'})).json();
    assert.equal(preflight.sources.warehouse.historyCount,3);
    assert.equal(preflight.sources.warehouse.rows[0].legacy.id,5);
    sql.exec("DELETE FROM legacy_campaign_summary");
  try{
    assert.equal((await call('1','platform/users')).status,403);
    assert.equal((await call('2','platform/campaigns')).status,403);
    sql.exec("UPDATE accounts SET platform_role='admin' WHERE id='3'");
    const admin=(path,body)=>worker.fetch(new Request('https://example.test/api/platform/'+path,{
      headers:{Authorization:'Bearer '+'3'.repeat(64)},method:body?'PATCH':'GET',body:JSON.stringify(body)
    }),env,{waitUntil(){}});
    const result=await (await admin('users?q=2&after=0')).json();
    assert.deepEqual(result.users.map(u=>u.userId),['2']);
    assert.equal(result.users[0].verified,true);
    assert.equal((await (await admin('campaigns')).json()).campaigns[0].activeMasters,1);
    const members=(await (await admin('campaigns/master/masters')).json()).members;
    assert.equal(members.length,3);
    assert(!members.some(m=>'trainer' in m||'trainerId' in m));
    const change=(status,expectedLifecycleRevision)=>admin('campaigns/master/status',{status,expectedLifecycleRevision});
    sql.exec("INSERT INTO battle_encounters(campaign,name,status,state_json) VALUES('master','test','paused','{}')");
    assert.equal((await (await change('archived','1')).json()).code,'BATTLE_IN_PROGRESS');
    sql.exec("UPDATE battle_encounters SET status='ended'");
    assert.equal((await change('archived','1')).status,200);
    assert.equal((await change('archived','1')).status,409);
    assert.equal((await call('2','sync/ticket')).status,403);
    assert.equal((await change('active','2')).status,200);
    assert.equal((await call('2','sync/ticket')).status,409);
    assert.equal((await (await admin('status')).json()).audit.length,2);
    const write=(path,method,body)=>worker.fetch(new Request('https://example.test/api/platform/'+path,{
      headers:{Authorization:'Bearer '+'3'.repeat(64)},method,body:JSON.stringify(body)
    }),env,{waitUntil(){}});
    const master=(id,method,expectedMembershipRevision,options={})=>write('campaigns/master/masters/'+id,method,{expectedMembershipRevision,...options});
    assert.equal((await (await master('1','DELETE','1')).json()).code,'LAST_MASTER');
    assert.equal((await (await master('2','PUT','1')).json()).code,'ROLE_REPLACEMENT_REQUIRED');
    assert.equal((await master('2','PUT','1',{replaceTrainer:true})).status,200);
    assert.equal((await master('2','PUT','1',{replaceTrainer:true})).status,409);
    assert.equal((await call('2','admin/archive','GET',undefined,'1:2:3')).status,200);
    assert.equal((await master('2','DELETE','2')).status,200);
    assert.equal((await call('2','sync/ticket','GET',undefined,'1:3:3')).status,403);
    assert.equal((await master('2','PUT','3')).status,200);
    const disable={expectedAuthRevision:'1',platformRole:'standard',status:'revoked'};
    assert.equal((await (await admin('users/3',disable)).json()).code,'LAST_ADMIN');
    assert.equal((await admin('users/2',disable)).status,200);
    assert.equal((await admin('users/2',disable)).status,409);
    assert.equal((await call('2','auth/me')).status,401);
    assert.equal((await (await admin('users/2')).json()).user.status,'revoked');
    const email='invite@example.test';
    const creation={name:'Nuova',masterUserId:'1',requestKey:crypto.randomUUID()};
    const create=async body=>(await write('campaigns','POST',body)).json();
    const created=await create(creation);
    assert.equal(created.replayed,false);
    const impact=(await (await admin('campaigns/master/deletion-impact')).json());
    assert.equal(impact.counts.trainers,2);
    assert.equal(impact.deleteAllowed,false);
    assert.equal((await (await admin('campaigns/'+created.campaignId+'/deletion-impact')).json()).counts.trainers,0);
    assert.equal((await call('1','platform/campaigns/master/deletion-impact')).status,403);
    sql.exec(`INSERT INTO battle_move_catalog VALUES(7,'{"id":7,"name_it":"Demo","power":3,"short_description":"Prima"}');
      INSERT INTO catalog_metadata VALUES('natures',9,'{"name":"Test","temperament":null}');`);
    sql.exec(`INSERT INTO catalog_metadata VALUES('items',8,'{"dbId":8,"name":"Test","id":"test"}')`);
    assert.equal((await (await admin('catalog/items')).json()).items[0].dbId,8);
    const food={name:'Alola al Cocco',category:'Alimenti',effect:'Cocco',isCustom:false,isConsumable:true,isStackable:true,defaultMaxUses:'1'};
    const itemPath='catalog/items';
    assert.equal((await call('1','platform/'+itemPath,'POST',food)).status,403);
    const saved=await (await write(itemPath,'POST',food)).json();
    assert.equal(saved.dbId,9);
    assert.equal((await write(itemPath,'POST',food)).status,409);
    const itemUrl=itemPath+'/'+saved.dbId;
    const {item}=await (await admin(itemUrl)).json();
    assert.equal(item.id,'alola-al-cocco');
    const editFood={name:'Alola',expectedModelRevision:item.modelRevision};
    assert.equal((await admin(itemUrl,{...editFood,healingUnits:0})).status,422);
    assert.equal((await admin(itemUrl,{...editFood,isCustom:true})).status,403);
    assert.equal((await admin(itemUrl,editFood)).status,200);
    assert.equal((await admin(itemUrl,editFood)).status,409);
    const loot=sql.prepare('SELECT name,inventory FROM scene_loot_catalog WHERE item=?').get(saved.dbId);
    assert.equal(loot.name,'Alola');
    assert.equal(JSON.parse(loot.inventory).useAction,'Mangia');
    assert.equal((await (await admin(itemUrl)).json()).item.id,item.id);
    assert.equal(sql.prepare("SELECT count(*) n FROM platform_audit WHERE action='cam.catalog.save_item'").get().n,2);
    const path='catalog/moves/7';
    const entry=(await (await admin('catalog/moves')).json()).entries[0];
    assert.equal(entry.name,'Demo');
    const edit={expectedModelRevision:entry.modelRevision,fields:{short_description:'Dopo'}};
    assert.equal((await admin(path,{...edit,fields:{power:5}})).status,422);
    assert.equal((await admin(path,edit)).status,200);
    assert.equal((await admin(path,edit)).status,409);
    assert.equal((await (await admin(path)).json()).entry.fields.short_description,'Dopo');
    assert.equal(sql.prepare("SELECT record->>'$.power' value FROM battle_move_catalog WHERE id=7").get().value,3);
    assert.equal((await (await admin('catalog/natures/9')).json()).entry.name,'Test');
    assert.deepEqual(await create(creation),{...created,replayed:true});
    assert.equal((await create({...creation,name:'Altra'})).code,'CREATE_REQUEST_CONFLICT');
    assert.equal((await (await admin('campaigns/'+created.campaignId+'/masters')).json()).members.length,1);
    assert.equal(sql.prepare("SELECT data->>'$.mode' mode FROM scene_master_state WHERE campaign=?").get(created.campaignId).mode,'locked');
    assert.equal((await create({...creation,masterUserId:'2',requestKey:crypto.randomUUID()})).code,'ACCOUNT_NOT_VERIFIED');
    const {userId}=await (await write('users','POST',{email})).json();
    assert.ok(userId);
    assert.equal((await write('users','POST',{email})).status,409);
    assert.equal((await master(userId,'PUT',null)).status,422);
    const provider=mock.method(globalThis,'fetch',async url=>Response.json(String(url).includes('tokeninfo')
      ?{aud:'test',sub:'new-user',expires_in:100}:{sub:'new-user',email,email_verified:true}));
    try{
      const session=await (await worker.fetch(new Request('https://example.test/api/auth/google',{
        method:'POST',body:JSON.stringify({accessToken:'invite'})
      }),{...env,GOOGLE_CLIENT_ID:'test'},{waitUntil(){}})).json();
      assert.equal(session.account.id,userId);
      assert.equal(session.platformRole,'standard');
      assert.deepEqual(session.campaigns,[]);
      assert.equal((await master(userId,'PUT',null)).status,200);
      const local=(path,method='GET',body)=>worker.fetch(new Request('https://example.test/api/'+path,{
        method,headers:{Authorization:'Bearer '+'1'.repeat(64),'X-Pokelar-Campaign':created.campaignId,
        'X-Pokelar-Context-Revision':'1:1:0'},body:JSON.stringify(body)
      }),env,{waitUntil(){}});
      assert.equal((await call('2','admin/users')).status,401);
      assert.equal((await local('admin/users','POST',{email,status:'pending',trainerId:null,expectedMembershipRevision:null})).status,200);
      const pending=(await (await local('admin/users')).json()).users.find(u=>u.userId===userId);
      assert.equal(pending.status,'pending');
      assert.equal(pending.trainerId,null);
      const changeMember=(id,status,revision,trainerId=null)=>local('admin/users/'+id,'PATCH',{status,trainerId,expectedMembershipRevision:revision});
      assert.equal((await changeMember('1','revoked','1')).status,403);
      assert.equal((await changeMember(userId,'active','1','2')).status,422);
      sql.prepare("INSERT INTO trainers VALUES(?,22,'New','PG',NULL,NULL,1)").run(created.campaignId);
      sql.prepare("INSERT INTO trainer_sheets VALUES(?,22,?,?,NULL)")
        .run(created.campaignId,'{"id":22,"name":"New","is_archived":0}','{"trainerId":22}');
      assert.equal((await changeMember(userId,'active','1','22')).status,200);
      assert.equal((await changeMember(userId,'active','1','22')).status,409);
      assert.equal((await changeMember(userId,'revoked','2')).status,200);
      assert.equal(sql.prepare("SELECT count(*) n FROM active_members WHERE account=? AND campaign=?").get(userId,created.campaignId).n,0);
    }finally{provider.mock.restore();}
  }finally{sql.exec('ROLLBACK TO platform_check; RELEASE platform_check');}
}
assert.equal((await call('2','archive/notes','GET',undefined,'1:1:2')).status,409);
// Mounted Hono routers share the same session and campaign checks. A failed
// write must never fall back to a read-only resource or publish a change.
assert.equal((await call('1','admin/archive')).status,200);
assert.equal((await call('2','admin/archive')).status,403);
assert.equal((await call('2','admin/inventory/1/equip','POST',{})).status,403);
assert.equal((await call('2','admin/trainers/2')).status,403);
assert.equal((await call('2','trainers/me/inventory/adjust','POST',{})).status,403);
assert.equal((await call('2','trainers/me/pokemon/0/gift','POST',{})).status,501);
assert.equal((await call('2','trainers/me/inventory','GET',undefined,'1:1:0')).status,409);
assert.equal((await call('2','archive/notes','POST',{})).status,405);
assert.equal((await call('2','sync/ticket','POST',{})).status,501);
const note=await (await call('2','archive/notes')).json();
assert.equal((await call('1','archive/notes')).status,403);
assert.equal((await call('2','archive/notes','PUT',{version:note.version,text:'x',trainerId:'3'})).status,400);
assert.equal((await call('2','archive/notes','PUT',{version:note.version,text:'a'})).status,200);
assert.equal((await call('2','archive/notes','PUT',{version:note.version,text:'b'})).status,409);
assert.equal((await (await call('3','archive/notes')).json()).text,'');
assert.equal((await call('2','admin/com/messages')).status,403);
assert.equal((await call('1','admin/com/messages','POST',{message:'test',recipientTrainerIds:[2,99]})).status,404);
assert.equal(sql.prepare('SELECT count(*) n FROM messages').get().n,0);
assert.equal((await call('2','com/messages','POST',{message:'test',recipientTrainerId:3})).status,201);
assert.equal((await (await call('3','com/unread')).json()).direct,1);
assert.deepEqual(events,[['master',['master','2','3']]]);
assert.equal((await call('3','com/messages/read','POST',{messageIds:[1,2]})).status,404);
assert.equal((await call('3','com/messages/read','POST',{messageIds:[1]})).status,200);
assert.equal((await (await call('3','com/unread')).json()).direct,0);
assert.equal((await call('1','admin/com/messages/1','DELETE')).status,200);
assert.equal((await call('2','sync/ticket')).status,200);
sql.exec("INSERT INTO resources VALUES ('master','2','1:1:1','/media/asset/2','test','text/plain')");
assert.equal(await (await call('2','media/asset/2')).text(),'test');
assert.notEqual((await call('3','media/asset/2')).status,200);
{
  sql.exec('SAVEPOINT auth_check');
  // Simulate REAL bound to a TEXT revision on the original single-campaign import.
  sql.exec("UPDATE campaigns SET revision=1.0 WHERE id='master'");
  const fix=readMigration(new URL('./migrations/0084_campaign_revision.sql',import.meta.url),'utf8');
  assert.equal(sql.prepare(fix).run().changes,1);
  assert.equal(sql.prepare(fix).run().changes,0);
  let redirectProfile=true;
  const google=mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.redirect,'manual');
    if(String(url).includes('tokeninfo'))return Response.json({aud:'test',sub:'2',expires_in:100});
    if(redirectProfile)return Response.redirect('https://example.invalid/');
    return Response.json({sub:'2',email:'2',email_verified:true});
  });
  try {
    const api=(path,headers={},method='GET',aud='test')=>worker.fetch(new Request('https://example.test/api/'+path,{
      headers,method,body:path==='auth/google'?JSON.stringify({accessToken:'fixture'}):undefined
    }),{...env,GOOGLE_CLIENT_ID:aud,ROOMS:{idFromName:v=>v,get:id=>({fetch:async(url,init)=>{
      assert.equal(id,'master');assert.equal(init.headers.target,'2');return new Response(null,{status:204});
    }})}},{waitUntil(){}});
    assert.equal((await api('auth/google',{},'POST','other')).status,401);
    assert.equal((await api('auth/google',{},'POST')).status,401);
    redirectProfile=false;
    const origin='https://example.test';
    const signed=await api('auth/google',{origin},'POST');
    const {sessionToken,campaigns,tabId}=await signed.json();
    const cookie=signed.headers.get('set-cookie');
    for(const attr of ['HttpOnly','Secure','SameSite=Strict','Path=/api/auth/restore','Max-Age=3600'])assert.ok(cookie.includes('; '+attr),attr);
    const restore={origin,'X-Pokelar-Tab':tabId,Cookie:cookie.split(';')[0]};
    const resume=(extra={})=>api('auth/restore',{...restore,...extra},'POST');
    assert.equal((await api('auth/me',restore)).status,401);
    assert.equal((await resume({origin:'https://other.test'})).status,403);
    assert.equal((await resume({'X-Pokelar-Tab':'a'.repeat(32)})).status,401);
    assert.equal((await resume({Cookie:''})).status,401);
    const restored=await resume();
    assert.equal(restored.headers.get('set-cookie'),null);
    const fresh=await restored.json();
    assert.equal(fresh.sessionToken,sessionToken);
    assert.deepEqual(fresh.campaigns,campaigns);
    sql.exec("SAVEPOINT expired_tab; UPDATE sessions SET expires=0 WHERE account='2'");
    assert.equal((await resume()).status,401);
    sql.exec('ROLLBACK TO expired_tab; RELEASE expired_tab');
    assert.equal(campaigns.find(c=>c.campaignId==='master').revision,'1:1:1');
    const auth={Authorization:'Bearer '+sessionToken};
    const me=await (await api('auth/me',auth)).json();
    assert.deepEqual(me.campaigns,campaigns);
    assert.equal(me.account.id,'2');assert.equal(me.sessionToken,undefined);
    const context={...auth,'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':'1:1:1'};
    sql.exec("INSERT INTO campaigns VALUES ('other','Other','active','1'); INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('other','2','master',NULL,'1')");
    const other={...context,'X-Pokelar-Campaign':'other'};
    assert.equal((await api('auth/me',auth)).status,200);
    assert.notEqual((await api('media/asset/2',other)).status,200);
    sql.exec("UPDATE campaigns SET status='archived' WHERE id='other'");
    assert.equal((await api('archive/notes',other,'POST')).status,403);
    const mint=async()=> (await (await api('sync/ticket',context)).json()).ticket;
    const connect=t=>api('sync/connect',{Origin:'https://example.test',Upgrade:'websocket','Sec-WebSocket-Protocol':'pokelar, '+t});
    const first=await mint();
    assert.equal((await connect(first)).status,204);
    assert.equal((await connect(first)).status,403);
    const pending=await mint();
    assert.ok((await (await resume()).json()).campaigns.some(m=>m.campaignId==='other'&&m.status==='archived'));
    const signedOut=await api('auth/logout',auth,'POST');
    assert.equal(signedOut.status,200);
    assert.match(signedOut.headers.get('set-cookie'),/Max-Age=0/);
    assert.equal((await resume()).status,401);
    assert.equal((await connect(pending)).status,403);
    assert.equal((await api('auth/me',auth)).status,401);
    assert.equal((await call('2','auth/me')).status,200);
    sql.exec("UPDATE sessions SET expires=0 WHERE account='2'");
    assert.equal((await call('2','auth/me')).status,401);
  } finally {
    google.mock.restore();
    sql.exec('ROLLBACK TO auth_check; RELEASE auth_check');
  }
}
const state={trainer:{hpCurrent:3,hpMax:6,willCurrent:3,willMax:4},modules:[{id:8,moduleId:'ROCKET',name:'NERO',level:2,enabled:true,equippedSlot:null}],
  pokemon:[{mega:false,values:{dbId:7,hpCurrent:2,hpMax:4,willCurrent:1,willMax:2}}]};
sql.prepare("INSERT INTO roster VALUES ('master',2,0,?)").run(JSON.stringify(state));
sql.prepare("INSERT INTO campaign_clock VALUES ('master',8,0,11,?)").run(JSON.stringify([
  {id:1,state:'active',trainer_id:2,pokemon_id:7,expire_hour:40,effect_json:JSON.stringify({type:'healingBlock'})}
]));
assert.equal((await call('2','trainers/me/vitals','PATCH',{hpCurrent:20,hpMax:20})).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster").get().state).trainer.hpCurrent,6);
assert.equal((await call('2','trainers/me/pokemon/7/vitals','PATCH',{hpDelta:1})).status,409);
assert.equal((await call('2','trainers/me/pokemon/7/vitals','PATCH',{willDelta:1})).status,200);
assert.equal((await call('2','trainers/me/sync','POST',{installedSlots:['NERO','ROCKET','']})).status,409);
assert.equal((await call('2','trainers/me/sync','POST',{installedSlots:['NERO','','']})).status,200);
assert.equal((await (await call('2','trainers/me/modules')).json()).modules[0].equippedSlot,1);
assert.equal((await call('3','trainers/me/vitals','PATCH',{hpCurrent:2})).status,404);
const item={dbId:7,itemId:4,section:'TASCA',quantity:2,availableQuantity:1,equippedTo:[1],units:[],usedCount:0,slotIndex:1};
const seed=sql.prepare("INSERT INTO bags VALUES ('master',?,'v1',?)");
seed.run(2,JSON.stringify([item]));
seed.run(3,'[]');
const send=quantity=>call('2','trainers/me/inventory/7/transfer','POST',{quantity,targetTrainerId:3});
assert.equal((await send(1)).status,200);
assert.equal((await send(1)).status,409);
assert.equal((await (await call('3','trainers/me/inventory')).json()).items[0].quantity,1);
sql.prepare("INSERT INTO roster VALUES ('master',3,0,?)").run(JSON.stringify({...state,pokemon:[],modules:[]}));
sql.exec("INSERT INTO holders VALUES ('master',2,7,'Demo',NULL)");
sql.exec("INSERT INTO profiles VALUES ('master',7,1,0,'{}','private')");
const give=()=>call('2','trainers/me/pokemon/7/gift','POST',{targetTrainerId:3,slotNumber:2});
assert.equal((await give()).status,200);
assert.equal((await give()).status,404);
assert.equal(sql.prepare('SELECT trainer FROM holders WHERE pokemon=7').get().trainer,3);
assert.equal((await (await call('2','trainers/peers/3/slots')).json()).available.includes(2),false);
{
  sql.exec(`SAVEPOINT movepool;
    INSERT INTO species(id) VALUES(702),(703);
    INSERT INTO species_moves VALUES(702,'[[31,null],[12,3],[31,2],[31,4],[12,1]]'),(703,'[]');
    INSERT INTO battle_move_catalog VALUES(31,'{"id":31,"name_it":"Prima","mechanics_json":"private"}'),(12,'{"id":12,"name_it":"Seconda"}')`);
  const moves=(actor,id)=>call(actor,'admin/pokemon/movepool?speciesId='+id);
  assert.equal((await moves('2',702)).status,403);
  assert.equal((await moves('1',704)).status,404);
  assert.deepEqual((await (await moves('1',703)).json()).moves,[]);
  assert.deepEqual((await (await moves('1',702)).json()).moves,
    [{id:31,rank:2,name:'Prima'},{id:12,rank:1,name:'Seconda'}]);
  sql.exec(`INSERT INTO imports(name) VALUES ('pokemonCreation'),('adminPokemon'),('wildProfiles'),('trainingLocks');
    INSERT INTO pokemon_templates VALUES(702,'{"species":"Test","dexNumber":"#137","types":"Normale","hpBase":4,"stats":{"str":1,"dex":2,"vit":2,"spe":2,"ins":2},"attrLimits":{},"socialStats":[],"abilities":[]}');
    INSERT INTO pokemon_natures VALUES ('Calm');
    INSERT INTO pokeball_catalog VALUES (11,'Ball',NULL);
    INSERT INTO rules VALUES ('master','{"defenseMode":"separate","ranks":[{},{"name":"Rookie","attributes":2,"social":2,"skills":10,"skillCap":2}]}')`);
  const create=(actor,body,owner)=>call(actor,owner?'admin/trainers/'+owner+'/pokemon':'admin/pokemon','POST',
    {speciesId:702,rank:'Rookie',name:'Test',...body});
  assert.equal((await create('2',{})).status,403);
  assert.equal((await create('1',{moves:[{moveId:31}]})).status,400);
  assert.equal((await create('1',{pokeballItemId:333})).status,400);
  sql.exec(`INSERT INTO pokemon_templates VALUES(703,'{"species":"Other","dexNumber":"#007","types":"Acqua","hpBase":6,"weightKg":6.2}')`);
  const added=await create('1',{moves:[{moveId:12,name:'Falso'}],pokeballItemId:11,masterNotes:'privato'});
  assert.equal(added.status,201);
  const wild=(await added.json()).pokemon;
  assert.equal(wild.moves[0].name,'Seconda');
  assert.equal(wild.pokeballName,'Ball');
  assert.doesNotMatch(sql.prepare('SELECT profile FROM wild_profiles WHERE pokemon=?').get(wild.dbId).profile,/privato/);
  const generated=await create('1',{autoGenerate:true,stats:{str:100},moves:[{moveId:31}]},3);
  assert.equal(generated.status,201);
  const generatedCard=(await generated.json()).pokemon;
  assert.equal(generatedCard.trainerId,3);
  assert.equal(generatedCard.nature,'Calm');
  assert.equal(generatedCard.pendingProgression.attributes,2);
  assert.equal(generatedCard.moves.length,1);
  assert.equal(generatedCard.moves[0].moveId,12);
  assert.equal(generatedCard.stats.str,1);
  assert.equal(Object.values(generatedCard.skills).reduce((a,b)=>a+b),10);
  assert.equal(sql.prepare('SELECT porygon FROM profiles WHERE pokemon=?').get(generatedCard.dbId).porygon,1);
  const change=await call('1','admin/pokemon/'+generatedCard.dbId,'PUT',{
    progressionVersion:generatedCard.progressionVersion,speciesId:703,species:'Other',dexNumber:'#007',pokeballItemId:11});
  assert.equal(change.status,200);
  const changed=(await change.json()).pokemon;
  assert.equal(changed.speciesId,703);
  assert.equal(changed.hpMax,8);
  assert.equal(changed.pokeballItemId,11);
  assert.deepEqual(changed.skills,generatedCard.skills);
  assert.equal(sql.prepare('SELECT porygon FROM profiles WHERE pokemon=?').get(changed.dbId).porygon,0);
  sql.exec('ROLLBACK TO movepool; RELEASE movepool');
}
{
  sql.exec(`SAVEPOINT trainer_cards;
    INSERT INTO imports(name) VALUES ('trainerSheets');
    INSERT INTO trainer_sheets VALUES
      ('master',2,'{"id":2,"name":"PG2","is_archived":0}',
       '{"trainerId":2,"trainerStatus":{"masterNotes":"restricted"},"linkedUsers":[{"id":2}]}',
       '{"trainerId":2,"trainerStatus":{}}'),
      ('master',9,'{"id":9,"name":"Archivio","is_archived":1}',
       '{"trainerId":9,"trainerStatus":{"isArchived":true}}',NULL);
    INSERT INTO species(id,dex,name) VALUES(44,'#044','Sample'),(45,'#045','Demo');
    INSERT INTO pokedex VALUES ('master',2,45,1,1,'original');
    INSERT INTO team_settings VALUES ('master',2,1,NULL)`);
  assert.equal((await call('2','admin/trainers')).status,403);
  const own=(await (await call('2','trainers/me')).json()).trainer;
  assert.equal(own.trainerStatus.masterNotes,undefined);
  assert.equal(own.linkedUsers,undefined);
  assert.equal(own.trainerStatus.hpCurrent,6);
  assert.equal((await (await call('1','admin/trainers/2')).json()).trainer.trainerStatus.masterNotes,'restricted');
  assert.equal((await (await call('1','admin/trainers/9')).json()).trainer.trainerStatus.isArchived,true);
  const setDex=(actor,entries)=>call(actor,'admin/trainers/2/pokedex','PUT',{entries});
  const update={speciesId:44,seen:true,caught:true,notes:' Test '};
  assert.equal((await setDex('2',[update])).status,403);
  assert.equal((await setDex('1',[update,update])).status,400);
  assert.equal((await setDex('1',[update,{...update,speciesId:50}])).status,409);
  assert.equal(sql.prepare("SELECT count(*) n FROM pokedex").get().n,1);
  const result=(await (await setDex('1',[update])).json()).trainer;
  assert.deepEqual(result.pokedexUpdates.map(p=>p.notes),['Test','original']);
  assert.equal(result.teamVersion,own.teamVersion+1);
  const summary=(await (await call('1','admin/trainers')).json()).trainers;
  assert.equal(summary[0].dex_caught_count,2);
  assert.equal(summary[0].hp_current,6);
  assert.equal(summary[1].id,9);
  sql.exec(`INSERT INTO item_progression VALUES ('master','trainer',2,'{"rank":1,"attributes":{},"social":{},"limits":{"dex":5},"pending":{"skills":2},"allocated":{}}');
    INSERT INTO trainer_balances VALUES ('master',2,14);
    INSERT INTO scene_master_state VALUES ('master','{"revision":7,"trainers":[{"id":2,"name":"PG2","trainer_type":"PG"}]}')`);
  const edit={name:'Alfa',trnrCode:'test-2',rank:'Standard',stats:{dexterity:5,vitality:3,insight:2},
    socialStats:{cute:4},masterNotes:'privato',publicNotes:'pubblico',pokedollars:12,hpCurrent:8,hpMax:55};
  const save=(actor,data)=>call(actor,'admin/trainers/2','PUT',{trainerStatus:data});
  assert.equal((await save('2',edit)).status,403);
  assert.equal((await save('1',{...edit,trainerType:'PNG'})).status,409);
  assert.equal(sql.prepare("SELECT pokedollars FROM trainer_balances").get().pokedollars,14);
  const updated=await (await save('1',edit)).json();
  assert.equal(updated.trainer?.trainerStatus.hpMax,7,JSON.stringify(updated));
  assert.equal(updated.trainer.trainerStatus.hpCurrent,7);
  assert.equal(updated.trainer.trainerStatus.masterNotes,'privato');
  assert.equal(sql.prepare("SELECT data->>'$.trainers[0].name' n FROM scene_master_state").get().n,'Alfa');
  const list=[{key:'stealth',value:2},{key:'etiquette',value:3},{key:'alert',value:1}];
  const setSkills=(actor,skillList)=>call(actor,'admin/trainers/2/skills','PUT',{skillList,specializations:['A']});
  assert.equal((await setSkills('2',list)).status,403);
  assert.equal((await setSkills('1',[...list,list[0]])).status,400);
  assert.equal((await setSkills('1',list)).status,200);
  const after=(await (await call('2','trainers/me')).json()).trainer;
  assert.equal(after.trnrCode,'TEST-2');
  assert.equal(after.trainerStatus.masterNotes,undefined);
  assert.equal(after.trainerStatus.publicNotes,'pubblico');
  assert.equal(after.trainerStatus.pendingProgression.skills,2);
  assert.equal(after.trainerStatus.derived.initiative,6);
  assert.equal(after.trainerStatus.pokedollars,12);
  const {trainerTest}=await import('./entity-rolls.ts');
  const rolls=sql.prepare("SELECT profile,'Standard' rank FROM scene_trainer_roll_profiles WHERE trainer=2").get();
  assert.equal(trainerTest(rolls,'2','stealth').pool,7);
  assert.equal(trainerTest(rolls,'2','etiquette').pool,7);
  sql.exec(`INSERT INTO module_defs VALUES ('master','DEX','{"moduleId":"DEX","displayName":"DEX","isEnabled":true}')`);
  const newTrainer=(actor,body)=>call(actor,'admin/trainers','POST',body);
  const initial={...edit,trnrCode:'alpha',skillList:list};
  assert.equal((await newTrainer('2',initial)).status,403);
  const created=await newTrainer('1',initial);
  const first=await created.json();
  assert.equal(created.status,201,JSON.stringify(first));
  assert.equal(first.trainer.pokelarConfig.accessLevel,1);
  assert.deepEqual(first.trainer.pokelarConfig.installedSlots,['DEX','','']);
  assert.equal(first.trainer.trainerStatus.derived.initiative,6);
  assert.equal((await newTrainer('1',initial)).status,409);
  const npc=await (await newTrainer('1',{name:'Beta',trainerType:'PNG'})).json();
  assert.equal(npc.trainer.trainerType,'PNG');
  assert.equal(npc.trainer.pokelarConfig.accessLevel,undefined);
  assert.equal(sql.prepare("SELECT count(*) n FROM batteries").get().n,1);
  assert.equal(sql.prepare("SELECT json_array_length(data,'$.trainers') n FROM scene_master_state").get().n,3);
  assert.equal(sql.prepare("SELECT count(*) n FROM trainer_sheets").get().n,4);
  for(const trainerType of ['PG','PNG']){
    const response=await call('1','admin/trainers/'+npc.trainerId,'PUT',{trainerStatus:{...npc.trainer.trainerStatus,trainerType}});
    assert.equal(response.status,200);
    assert.equal((await response.json()).trainer.trainerStatus.batteryPercent,trainerType==='PG'?100:null);
  }
  const cloned=await (await call('1','admin/trainers/'+first.trainerId+'/duplicate','POST',{})).json();
  assert.equal(cloned.trainer.trainerStatus.skills.stealth,2);
  assert.notEqual(cloned.trainer.trnrCode,first.trainer.trnrCode);
  assert.equal(cloned.trainer.trainerStatus.hpCurrent,cloned.trainer.trainerStatus.hpMax);
  assert.deepEqual(cloned.trainer.members,[]);
  assert.deepEqual(cloned.trainer.linkedUsers,[]);
  sql.exec('ROLLBACK TO trainer_cards; RELEASE trainer_cards');
}
// The administrative view is independent of trainer snapshots and follows live gifts.
{
  assert.equal((await call('2','admin/pokemon')).status,403);
  assert.equal((await call('2','admin/pokemon/7')).status,403);
  assert.equal((await call('1','admin/pokemon')).status,503);
  sql.exec(`SAVEPOINT admin_roster; INSERT INTO imports(name) VALUES ('adminPokemon');
    INSERT INTO admin_pokemon VALUES ('master',7,'{"dbId":7,"trainerId":2,"trainerName":"PG2","masterNotes":"private","willCurrent":0}'),
      ('master',55,'{"dbId":55,"trainerId":null,"trainerName":null,"slotNumber":1,"isReserve":false}');
    INSERT INTO campaigns VALUES ('foreign','Altro','active','1');
    INSERT INTO admin_pokemon VALUES ('foreign',88,'{"dbId":88,"masterNotes":"hidden"}')`);
  assert.equal((await call('1','admin/pokemon/88')).status,404);
  const list=(await (await call('1','admin/pokemon')).json()).pokemon;
  assert.deepEqual(list.map(p=>p.dbId),[55,7]);
  const card=(await (await call('1','admin/pokemon/7')).json()).pokemon;
  assert.deepEqual(card,list[1]);
  assert.deepEqual([card.trainerId,card.trainerName,card.slotNumber,card.willCurrent,card.masterNotes],[3,'PG3',2,2,'private']);
  assert.equal(card.campaignEffects[0].effect.type,'healingBlock');
  const order=(actor,items)=>call(actor,'admin/trainers/3/pokemon/reorder','PATCH',{order:items});
  const first={id:7,slotNumber:1,isReserve:false};
  assert.equal((await order('2',[first])).status,403);
  assert.equal((await order('1',[first,first])).status,409);
  assert.equal((await order('1',[{...first,id:55}])).status,409);
  assert.equal((await order('1',[first])).status,200);
  assert.equal((await order('1',[first])).status,200);
  assert.equal(sql.prepare("SELECT count(*) n FROM audit WHERE action='/admin/trainers/3/pokemon/reorder'").get().n,1);
  assert.equal((await (await call('1','admin/pokemon/7')).json()).pokemon.slotNumber,1);
  assert.equal((await order('1',[{...first,slotNumber:2}])).status,200);
  // Master-only transfers, including initial assignment of a wild Pokémon.
  sql.exec(`SAVEPOINT master_transfer;
    INSERT INTO imports(name) VALUES ('wildProfiles');
    UPDATE admin_pokemon SET card=json_set(card,'$.masterNotes','only GM','$.battleProfile','hidden') WHERE pokemon=55;
    INSERT INTO team_settings VALUES ('master',2,1,NULL),('master',3,1,NULL);
    INSERT INTO wild_profiles VALUES ('master',55,1,1,'{"dbId":55,"name":"Porygon","hpMax":5,"hpCurrent":3,"willMax":2,"willCurrent":2}',NULL);
    INSERT INTO scene_master_state VALUES ('master','{"revision":7,"pokemon":[{"id":7,"trainer_id":3,"name":"Demo"},{"id":55,"trainer_id":null,"name":"Porygon"}],"positions":[{"pokemon_id":7,"pokemon_mode":"follow","revision":1}]}');
    INSERT INTO battle_encounters (campaign,name,status,state_json)
      VALUES ('master','Lock','draft','{"participants":{"trainer:2":{"kind":"trainer","sourceId":2}}}')`);
  const assign=(actor,pid,targetTrainerId,isReserve=false)=>call(actor,'admin/pokemon/'+pid+'/transfer','POST',{targetTrainerId,isReserve});
  assert.equal((await assign('2',55,2)).status,403);
  assert.equal((await assign('1',55,2)).status,409);
  assert.equal(sql.prepare("SELECT count(*) n FROM holders WHERE pokemon=55").get().n,0);
  assert.equal((await assign('1',7,2)).status,409);
  assert.equal(sql.prepare("SELECT trainer FROM holders WHERE pokemon=7").get().trainer,3);
  sql.exec("DELETE FROM battle_encounters WHERE name='Lock'");
  const assigned=await (await assign('1',55,2)).json();
  assert.equal(assigned.pokemon.trainerId,2);
  assert.equal(assigned.pokemon.hpCurrent,3);
  const owned=sql.prepare("SELECT profile,master_notes FROM profiles WHERE pokemon=55").get();
  assert.equal(owned.master_notes,'only GM');
  assert.doesNotMatch(owned.profile,/only GM|hidden/);
  const revision=()=>sql.prepare("SELECT revision FROM roster WHERE trainer=2").get().revision;
  const beforeRetry=revision();
  assert.equal((await assign('1',55,2)).status,200);
  assert.equal(revision(),beforeRetry);
  const moved=await (await assign('1',7,2)).json();
  assert.deepEqual([moved.pokemon.trainerId,moved.pokemon.slotNumber,moved.pokemon.heldItemId],[2,2,null]);
  const scene=()=>JSON.parse(sql.prepare("SELECT data FROM scene_master_state WHERE campaign='master'").get().data);
  assert.equal(scene().pokemon.find(p=>p.id===7).trainer_id,2);
  assert.equal(scene().positions[0].pokemon_mode,'stay');
  assert.equal((await assign('1',7,2,true)).status,200);
  assert.equal(scene().positions[0].pokemon_mode,'ball');
  assert.equal(scene().pokemon.some(p=>p.id===7),false);
  assert.equal((await assign('1',7,3)).status,200);
  assert.equal(scene().pokemon.find(p=>p.id===7).trainer_id,3);
  assert.equal((await order('1',[{...first,isReserve:true}])).status,200);
  assert.equal(scene().pokemon.some(p=>p.id===7),false);
  assert.equal((await order('1',[first])).status,200);
  assert.equal(scene().pokemon.find(p=>p.id===7).trainer_id,3);
  sql.exec(`INSERT INTO imports(name) VALUES ('trainingLocks');
    INSERT INTO pokemon_training_locks VALUES ('master',7);
    INSERT INTO dex_targets VALUES ('master','{"pokemonId":7}');
    INSERT INTO dex_members VALUES ('master',7,'{}');
    INSERT INTO locked_wounds VALUES ('master',1,7,1,100);
    UPDATE scene_master_state SET data=json_set(data,'$.positions[0].id',4,'$.visibility',json('[{"position_id":4},{"position_id":5}]'))`);
  const removeCard=(actor,pid)=>call(actor,'admin/pokemon/'+pid,'DELETE');
  sql.exec(`SAVEPOINT edit_pokemon;
    INSERT INTO item_progression VALUES ('master','pokemon',7,'{"rank":1,"attributes":{"str":1,"dex":2,"vit":2,"spe":1,"ins":2},"social":{},"limits":{},"vitals":{}}');
    UPDATE admin_pokemon SET card=json_patch(card,'{"progressionVersion":"v1","name":"Demo","types":"Acqua","rank":"Rookie","skills":{"allerta":1,"legacy":2},"hpBase":2,"attrLimits":{}}') WHERE pokemon=7;`);
  const edit=(actor,changes={})=>call(actor,'admin/pokemon/7','PUT',{dbId:7,progressionVersion:'v1',
    name:'Test',masterNotes:'hidden',expectedSkills:{legacy:2,allerta:1},skills:{alert:3},stats:{dex:4},
    abilities:[{name:'Manuale',isActive:true}],moves:[{name:'Prova',isPrepared:true}],...changes});
  assert.equal((await edit('2')).status,403);
  assert.equal((await edit('1')).status,409);
  assert.equal(scene().pokemon.find(p=>p.id===7).name,'Demo');
  sql.exec('DELETE FROM pokemon_training_locks');
  assert.equal((await edit('1',{expectedSkills:{}})).status,409);
  assert.equal((await edit('1',{abilities:[{id:88,name:'Foreign'}]})).status,409);
  const updated=await edit('1');
  assert.equal(updated.status,200);
  const edited=(await updated.json()).pokemon;
  assert.equal(edited.derived.initiative,7);
  assert.deepEqual(edited.skills,{legacy:2,alert:3});
  assert.ok(edited.moves[0].id>0&&edited.abilities[0].id>0);
  assert.equal(scene().pokemon.find(p=>p.id===7).name,'Test');
  for(const table of ['profiles','dex_members']){
    const profile=sql.prepare('SELECT profile FROM '+table+' WHERE pokemon=7').get().profile;
    assert.doesNotMatch(profile,/hidden|masterNotes|battleProfile/);
    assert.equal(JSON.parse(profile).moves[0].id,edited.moves[0].id);
  }
  assert.equal((await edit('1')).status,409);
  const duplicate=actor=>call(actor,'admin/pokemon/7/duplicate','POST',{});
  assert.equal((await duplicate('2')).status,403);
  const copy=await duplicate('1');
  assert.equal(copy.status,201);
  const clone=(await copy.json()).pokemon;
  assert.equal(clone.name,'Test (Copia)');
  assert.ok(clone.isReserve&&clone.trainerId===3&&clone.dbId!==7&&clone.heldItemId===null);
  assert.notEqual(clone.moves[0].id,edited.moves[0].id);
  assert.equal(clone.hpCurrent,clone.hpMax);
  sql.exec('ROLLBACK TO edit_pokemon; RELEASE edit_pokemon');
  // Master editor owner reassignment (wild <-> trainer, trainer <-> trainer, held unequip, guards).
  {
    sql.exec(`SAVEPOINT edit_owner;
      INSERT OR IGNORE INTO trainer_sheets VALUES
        ('master',2,'{"id":2,"name":"PG2","is_archived":0}','{}','{}'),
        ('master',3,'{"id":3,"name":"PG3","is_archived":0}','{}','{}');
      INSERT INTO trainers VALUES ('master',99,'Archiviato','PNG','TR-99','Starter',0);
      INSERT INTO roster VALUES ('master',99,1,'{"trainer":{"hpCurrent":4,"hpMax":4,"willCurrent":2,"willMax":2,"porygonInsideIds":[]},"pokemon":[]}');
      INSERT INTO trainer_sheets VALUES ('master',99,'{"id":99,"name":"Archiviato","is_archived":1}','{"trainerId":99,"trainerStatus":{"isArchived":true}}',NULL);
      INSERT OR IGNORE INTO imports(name) VALUES ('pokemonCreation');
      INSERT OR IGNORE INTO species(id,dex,name) VALUES (799,'#137','Porygon');
      INSERT OR IGNORE INTO species_moves VALUES (799,'[]');
      INSERT INTO pokemon_templates VALUES (799,'{"species":"Porygon","dexNumber":"#137","types":"Normale","hpBase":4,"stats":{"str":1,"dex":2,"vit":2,"spe":2,"ins":2},"attrLimits":{},"socialStats":[],"abilities":[]}');
      INSERT INTO pokeball_catalog VALUES (21,'Premier Ball','/sprites/premier.png');
      INSERT OR REPLACE INTO rules VALUES ('master','{"defenseMode":"tabletop","ranks":[{"name":"Starter","attributes":1,"social":1,"skills":5,"skillCap":2}]}');`);
    const createdWildRes=await call('1','admin/pokemon','POST',{
      speciesId:799,rank:'Starter',name:'WildPory',pokeballItemId:21,loyalty:4,masterNotes:'segreto'
    });
    const createdWild=await createdWildRes.json();
    assert.equal(createdWildRes.status,201,JSON.stringify(createdWild));

    const wId=createdWild.pokemon.dbId;
    assert.equal(createdWild.pokemon.trainerId,null);
    const putEdit=(actor,body)=>call(actor,'admin/pokemon/'+wId,'PUT',{dbId:wId,...body});
    assert.equal((await putEdit('2',{progressionVersion:createdWild.pokemon.progressionVersion,trainerId:2})).status,403);
    assert.equal((await putEdit('1',{progressionVersion:createdWild.pokemon.progressionVersion,trainerId:0})).status,400);
    assert.equal((await putEdit('1',{progressionVersion:createdWild.pokemon.progressionVersion,trainerId:99})).status,409);
    const toTrainer=await putEdit('1',{progressionVersion:createdWild.pokemon.progressionVersion,trainerId:2});
    assert.equal(toTrainer.status,200);
    const ownedCard=(await toTrainer.json()).pokemon;
    assert.equal(ownedCard.trainerId,2);
    assert.equal(ownedCard.trainerName,'PG2');
    assert.equal(ownedCard.pokeballItemId,21);
    assert.equal(ownedCard.loyalty,'4');
    assert.equal(sql.prepare('SELECT trainer FROM holders WHERE pokemon=?').get(wId).trainer,2);
    assert.equal(sql.prepare('SELECT count(*) n FROM wild_profiles WHERE pokemon=?').get(wId).n,0);
    const prof=sql.prepare('SELECT profile,master_notes FROM profiles WHERE pokemon=?').get(wId);
    assert.equal(prof.master_notes,'segreto');
    assert.doesNotMatch(prof.profile,/segreto|battleProfile/);
    // Transfer trainer 2 -> trainer 3 while equipped returns item to trainer 2's bag.
    sql.exec(`UPDATE bags SET items=json('[{"dbId":881,"id":"db-inv-881","itemId":901,"name":"Condividi Esp.","section":"BORSA","slotIndex":1,"cellLocation":"DB #1","quantity":1,"availableQuantity":0,"equippedTo":[{"pokemonId":${wId},"name":"WildPory"}],"isStackable":true,"units":[],"usedCount":0,"maxUses":null}]'),
      token='bag-t2-eq' WHERE campaign='master' AND trainer=2`);
    const r2=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
    const e2=r2.pokemon.find(p=>p.values.dbId===wId);
    Object.assign(e2.values,{heldInventoryId:881,heldItemId:901,heldItemName:'Condividi Esp.'});
    r2.trainer.porygonInsideIds=['db-pkmn-'+wId];
    sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(r2));
    // Closed scene with sceneEnded=false blocks reassignment.
    sql.exec(`INSERT INTO battle_encounters (campaign,name,status,state_json)
      VALUES ('master','Unclosed','ended','{"sceneEnded":false,"participants":{"p:${wId}":{"kind":"pokemon","pokemonId":${wId}}}}')`);
    assert.equal((await putEdit('1',{progressionVersion:ownedCard.progressionVersion,trainerId:3})).status,409);
    sql.exec("DELETE FROM battle_encounters WHERE name='Unclosed'");
    const transferRes=await putEdit('1',{progressionVersion:ownedCard.progressionVersion,trainerId:3});
    assert.equal(transferRes.status,200);
    const onThree=(await transferRes.json()).pokemon;
    assert.equal(onThree.trainerId,3);
    assert.equal(onThree.heldItemId,null);
    assert.equal(onThree.heldInventoryId,null);
    const bagAfter=JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items);
    assert.equal(bagAfter[0].availableQuantity,1);
    assert.deepEqual(bagAfter[0].equippedTo,[]);
    const r2After=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
    assert.equal(r2After.pokemon.some(p=>p.values.dbId===wId),false);
    assert.equal(r2After.trainer.porygonInsideIds.includes('db-pkmn-'+wId),false);
    // Release trainer 3 -> wild deletes profile/holder and restores wild_profiles cleanly.
    const toWild=await putEdit('1',{progressionVersion:onThree.progressionVersion,trainerId:null});
    assert.equal(toWild.status,200);
    const releasedCard=(await toWild.json()).pokemon;
    assert.equal(releasedCard.trainerId,null);
    assert.equal(sql.prepare('SELECT count(*) n FROM holders WHERE pokemon=?').get(wId).n,0);
    assert.equal(sql.prepare('SELECT count(*) n FROM profiles WHERE pokemon=?').get(wId).n,0);
    const wildRow=sql.prepare('SELECT profile FROM wild_profiles WHERE pokemon=?').get(wId);
    assert.equal(JSON.parse(wildRow.profile).dbId,wId);
    assert.doesNotMatch(wildRow.profile,/segreto|battleProfile/);
    // Team-full rejection when destination already has 6 active Pokémon.
    const fullRoster={trainer:{hpCurrent:4,hpMax:4,willCurrent:2,willMax:2,porygonInsideIds:[]},
      pokemon:[1,2,3,4,5,6].map(n=>({mega:false,values:{dbId:9900+n,slotNumber:n,isReserve:false,hpCurrent:5,hpMax:5,willCurrent:2,willMax:2}}))};
    sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(fullRoster));
    assert.equal((await putEdit('1',{progressionVersion:releasedCard.progressionVersion,trainerId:2,isReserve:false})).status,409);
    const reserveRes=await putEdit('1',{progressionVersion:releasedCard.progressionVersion,trainerId:2,isReserve:true});
    assert.equal(reserveRes.status,200);
    assert.equal((await reserveRes.json()).pokemon.isReserve,true);
    sql.exec('ROLLBACK TO edit_owner; RELEASE edit_owner');
  }
  assert.equal((await removeCard('2',7)).status,403);
  assert.equal((await removeCard('1',88)).status,404);
  assert.equal((await removeCard('1',7)).status,409);
  sql.exec(`DELETE FROM pokemon_training_locks;
    INSERT INTO battle_encounters (campaign,name,status,state_json)
      VALUES ('master','History','ended','{"participants":{"pokemon:7":{"kind":"pokemon","sourceId":7}}}');
    UPDATE bags SET items=json_set(items,'$[0].equippedTo',json('[{"pokemonId":7,"name":"Demo"}]'),'$[0].availableQuantity',0)
      WHERE campaign='master' AND trainer=3`);
  assert.equal((await removeCard('1',7)).status,200);
  assert.equal(sql.prepare("SELECT count(*) n FROM battle_encounters WHERE name='History'").get().n,1);
  const released=JSON.parse(sql.prepare("SELECT items FROM bags WHERE trainer=3").get().items)[0];
  assert.deepEqual([released.quantity,released.availableQuantity,released.equippedTo.length],[1,1,0]);
  assert.equal((await removeCard('1',7)).status,404);
  for(const table of ['dex_targets','dex_members','locked_wounds','holders','profiles']){
    assert.equal(sql.prepare('SELECT count(*) n FROM '+table+(table==='dex_targets'?'':' WHERE pokemon=7')).get().n,0);
  }
  assert.equal(sql.prepare("SELECT json_array_length(effects) n FROM campaign_clock").get().n,0);
  assert.equal(sql.prepare("SELECT json_array_length(state,'$.pokemon') n FROM roster WHERE trainer=3").get().n,0);
  assert.deepEqual(scene().visibility,[{position_id:5}]);
  assert.equal(scene().positions.length,0);
  assert.equal((await removeCard('1',55)).status,200);
  sql.exec('ROLLBACK TO master_transfer; RELEASE master_transfer');
  sql.exec("INSERT INTO imports(name) VALUES ('wildProfiles'),('trainingLocks')");
  assert.equal((await removeCard('1',55)).status,200);
  sql.exec('ROLLBACK TO admin_roster; RELEASE admin_roster');
}
sql.prepare("INSERT INTO module_defs VALUES ('master','ROCKET',?)").run(JSON.stringify({
  moduleId:'ROCKET',displayName:'NERO',isSecret:true,isEnabled:true,sortOrder:1,config:{}
}));
const response={moduleId:'ROCKET',successes:1,title:'Pubblica',notes:'private'};
assert.equal((await call('2','admin/responses','POST',response)).status,403);
assert.equal((await call('1','admin/responses','POST',response)).status,200);
assert.equal((await call('1','admin/responses','POST',{...response,trainerId:2,title:'Personale'})).status,200);
const tiers=async id=>(await (await call(id,'master/modules/ROCKET')).json()).tiers;
assert.equal((await tiers('2'))[1].title,'Personale');
assert.equal((await tiers('2'))[1].notes,null);
assert.equal((await tiers('3'))[1],undefined);
assert.equal((await call('2','trainers/me/modules/8/transfer','POST',{targetTrainerId:3})).status,200);
assert.equal((await tiers('2'))[1],undefined);
assert.equal((await tiers('3'))[1].title,'Pubblica');
const repel={...item,dbId:17,quantity:1,availableQuantity:1,equippedTo:[],name:'Repellente',
  consumable:true,useRevision:'repel-v1',useProfile:{target:'trainer',effects:[
    {type:'campaignFlag',flag:'repelWildPokemon',durationHours:8}
  ]}};
sql.prepare("UPDATE bags SET items=?,token='repel-v1' WHERE trainer=2").run(JSON.stringify([repel]));
const use={inventoryId:17,revision:'repel-v1',requestId:'00000000-0000-4000-8000-000000000001',pokemonId:null};
assert.equal((await call('2','items/use','POST',use)).status,200);
assert.equal((await call('2','items/use','POST',use)).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT effects FROM campaign_clock").get().effects).filter(
  row=>JSON.parse(row.effect_json).type==='campaignFlag').length,1);
assert.deepEqual(JSON.parse(sql.prepare("SELECT items FROM bags WHERE trainer=2").get().items),[]);
const food={...repel,dbId:18,useRevision:'food-v1',name:'Razione',useProfile:{target:'trainer',effects:[
  {type:'hunger',amount:20},{type:'satiety',durationHours:8,delayHours:2}
]}};
sql.exec("INSERT INTO trainer_hunger_baseline VALUES ('master',2,45)");
sql.prepare("UPDATE bags SET items=?,token='food-v1' WHERE trainer=2").run(JSON.stringify([food]));
assert.equal((await call('2','items/use','POST',{...use,inventoryId:18,revision:'food-v1',
  requestId:'00000000-0000-4000-8000-000000000002'})).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE trainer=2").get().state).trainer.hungerPercent,65);
const scheduled=JSON.parse(sql.prepare("SELECT effects FROM campaign_clock").get().effects).at(-1);
assert.deepEqual([scheduled.state,scheduled.activate_hour,scheduled.expire_hour],['pending',10,18]);
const restFood={...food,dbId:19,useRevision:'rest-v1',useProfile:{target:'trainer',effects:[
  {type:'healing',amount:2,requiresRest:true,delayHours:1,requireConscious:true,normalDamageOnly:true,outsideBattleOnly:true}
]}};
await call('2','trainers/me/vitals','PATCH',{hpCurrent:2});
sql.prepare("UPDATE bags SET items=?,token='rest-v1' WHERE trainer=2").run(JSON.stringify([restFood]));
assert.equal((await call('2','items/use','POST',{...use,inventoryId:19,revision:'rest-v1',
  requestId:'00000000-0000-4000-8000-000000000003'})).status,200);
const rest=JSON.parse(sql.prepare("SELECT effects FROM campaign_clock").get().effects).at(-1);
assert.equal(rest.state,'pending');
assert.equal((await call('2','admin/campaign/rest/'+rest.id,'PUT')).status,403);
assert.equal((await call('1','admin/campaign/rest/'+rest.id,'PUT')).status,200);
assert.equal((await call('1','admin/campaign/rest/'+rest.id,'PUT')).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE trainer=2").get().state).trainer.hpCurrent,4);
const potion={...food,dbId:20,useRevision:'potion-v1',medicine:{kind:'potion',target:'either',capacity:4}};
sql.prepare("UPDATE bags SET items=?,token='potion-v1' WHERE trainer=2").run(JSON.stringify([potion]));
const dose={...use,inventoryId:20,revision:'potion-v1',units:2,requestId:'00000000-0000-4000-8000-000000000004'};
assert.equal((await call('2','items/use','POST',dose)).status,200);
assert.equal((await call('2','items/use','POST',dose)).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT items FROM bags WHERE trainer=2").get().items)[0].usedCount,2);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE trainer=2").get().state).trainer.hpCurrent,6);
sql.exec(`UPDATE campaign_clock SET effects=json_remove(effects,'$[0]') WHERE campaign='master'`);
sql.exec(`UPDATE roster SET state=json_set(state,'$.pokemon[0].values.statusCondition','Avvelenata') WHERE trainer=3`);
const full={...food,dbId:21,useRevision:'full-v1',name:'Ricarica Totale',medicine:{kind:'full',target:'pokemon'}};
sql.prepare("UPDATE bags SET items=?,token='full-v1' WHERE trainer=3").run(JSON.stringify([full]));
assert.equal((await call('3','items/use','POST',{...use,inventoryId:21,revision:'full-v1',pokemonId:7,
  requestId:'00000000-0000-4000-8000-000000000005'})).status,200);
const cured=JSON.parse(sql.prepare("SELECT state FROM roster WHERE trainer=3").get().state).pokemon[0].values;
assert.equal(cured.hpCurrent,cured.hpMax);
assert.equal(cured.statusCondition,'Sano');
const healingBlock=JSON.parse(sql.prepare("SELECT effects FROM campaign_clock").get().effects).at(-1);
assert.deepEqual([healingBlock.pokemon_id,healingBlock.expire_hour],[7,24]);
{
  sql.exec('SAVEPOINT cancel_effects');
  const effects=[
    {id:101,state:'active',expire_hour:null,trainer_id:2,effect_json:JSON.stringify({type:'rareCandy',stat:'dex',amount:1})},
    {id:102,state:'active',expire_hour:null,trainer_id:2,effect_json:JSON.stringify({type:'restHealing'})},
    {id:103,state:'pending',expire_hour:20,trainer_id:2,effect_json:JSON.stringify({type:'satiety'})},
    {id:104,state:'active',expire_hour:24,trainer_id:2,effect_json:JSON.stringify({type:'campaignTrait',stat:'cute',amount:1})}
  ];
  sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(JSON.stringify(effects));
  const cancel=(actor,ids)=>call(actor,'admin/campaign/effects/cancel','PUT',{ids});
  const read=async()=> (await (await call('1','admin/campaign')).json()).effects;
  assert.equal((await cancel('2',[101])).status,403);
  assert.equal((await cancel('1',[101,102])).status,409);
  assert.equal((await cancel('1',[103])).status,409);
  assert.equal((await read()).length,4);
  assert.equal((await cancel('1',[101,104])).status,200);
  assert.deepEqual((await read()).map(x=>x.id),[102,103]);
  assert.equal((await cancel('1',[101])).status,409);
  sql.exec('ROLLBACK TO cancel_effects; RELEASE cancel_effects');
}
sql.prepare("INSERT INTO location_directory VALUES ('master',1,0,?,NULL)").run(JSON.stringify({
  name:'Sala',is_published:1,is_secret:0,discovery_blocked:0
}));
sql.exec("INSERT INTO scene_positions VALUES ('master',2,1,1,NULL)");
sql.prepare("INSERT INTO scene_maps VALUES ('master',1,1,10,?)").run(JSON.stringify({
  name:'Planimetria',width_px:8,height_px:8,initial_visibility:'full',default_visible:1
}));
sql.exec("INSERT INTO scene_player_maps VALUES ('master',1,'masked-test','image/png')");
const position={trainer_id:2,location_id:1,map_id:1,revision:1,x:0.5,y:0.5};
const sceneData=(areas=[])=>JSON.stringify({positions:[position],visibility:[],areas});
sql.prepare("INSERT INTO scene_master_state VALUES ('master',?)").run(sceneData());
const authorized=await (await call('2','locations/me')).json();
assert.equal(authorized.map.id,1);
const sceneImage=authorized.map.imageUrl.replace('/api/','');
assert.equal((await call('2',sceneImage)).status,200);
assert.equal((await call('3',sceneImage)).status,404);
const broadcast='admin/location-live/broadcast';
const live='locations/silph-live';
const sendBroadcast=body=>call('1',broadcast,'POST',body);
const publish={action:'share',expectedRevision:'0',locationId:1,mapId:1};
assert.equal((await (await call('2',live+'/status')).json()).active,false);
assert.equal((await call('2',broadcast,'POST',publish)).status,403);
assert.equal((await sendBroadcast({...publish,mapId:9999})).status,409);
assert.equal((await (await sendBroadcast(publish)).json()).active,true);
assert.equal((await sendBroadcast(publish)).status,409);
const observedToken=crypto.randomUUID();
sql.prepare("UPDATE scene_master_state SET data=json_set(data,'$.positions[0]',json(?),'$.trainers',json(?)) WHERE campaign='master'")
  .run(JSON.stringify({...position,id:200,public_key:observedToken,default_visibility:'unknown',anonymous_kind:'person'}),
    JSON.stringify([{id:2,name:'Nome riservato',trainer_type:'PG'}]));
sql.exec("INSERT INTO scene_portraits VALUES ('master',2,'portrait-fixture','image/png')");
const masterRoster=(await (await call('1','admin/location-live')).json()).trainers;
assert.equal(masterRoster.find(t=>t.id===2).avatarUrl,'/api/media/admin/portrait/2');
assert.equal((await call('1','media/admin/portrait/2')).status,200);
assert.equal((await call('3','media/admin/portrait/2')).status,404);
assert.equal((await (await call('2','locations/me')).json()).selfAvatarUrl,'/api/locations/me/avatar/self');
assert.equal((await call('2','locations/me/avatar/self')).status,200);
assert.equal((await call('3','locations/me/avatar/self')).status,404);
const livePortrait=live+'/avatar/'+observedToken;
assert.equal((await call('3',livePortrait)).status,404);
const observed=(await (await call('3',live)).json()).scene;
assert.equal(observed.map.id,1);
assert.equal(observed.current,null);
assert.deepEqual(observed.presences.map(p=>[p.publicKey,p.label]),[[observedToken,'Persona sconosciuta']]);
assert.deepEqual(observed.loot,[]);
{
  sql.exec('SAVEPOINT live_pois');
  const poi={location_id:1,map_id:1,x:0.5,y:0.5,default_visible:1};
  sql.prepare(`UPDATE scene_master_state SET data=json_set(data,'$.pois',json(?),'$.entities',json(?),
    '$.visibility',json(?)) WHERE campaign='master'`).run(
    JSON.stringify([{...poi,id:1,name:'Cassa'},{...poi,id:2,name:'Privato'},{...poi,id:3,name:'Altrove',map_id:2}]),
    JSON.stringify([{id:4,poi_id:1,category:'container',state:{access:'free'},config:{secret:'Riservato'}}]),
    JSON.stringify([{viewer_trainer_id:3,poi_id:2,visibility:'hidden'}]));
  const remote=(await (await call('3',live)).json()).scene;
  assert.deepEqual(remote.pois.map(p=>p.name),['Cassa']);
  assert.deepEqual(remote.pois[0].actions,[]);
  assert.deepEqual(Object.keys(remote.pois[0].entity).sort(),['category','id','stateLabel']);
  assert.deepEqual((await (await call('2',live)).json()).scene.pois.map(p=>p.name),['Cassa','Privato']);
  sql.exec('ROLLBACK TO live_pois; RELEASE live_pois');
}
assert.equal((await call('3',observed.map.imageUrl.replace('/api/',''))).status,200);
assert.equal((await call('2',observed.map.imageUrl.replace('/api/',''))).status,404);
sql.prepare("UPDATE scene_master_state SET data=json_set(data,'$.positions[0].default_visibility','identified') WHERE campaign='master'").run();
const identified=(await (await call('3',live)).json()).scene.presences[0];
assert.equal(identified.avatarUrl,'/api/'+livePortrait);
const avatarResponse=await call('3',livePortrait);
assert.equal(avatarResponse.status,200);
assert.equal(avatarResponse.headers.get('cache-control'),'private, no-store');
assert.equal(await avatarResponse.text(),'portrait-fixture');
assert.equal((await call('3','locations/me/avatar/'+observedToken)).status,404);
const profileForm=new FormData();
const profilePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
profileForm.append('file',new File([profilePng],'ritratto.png',{type:'image/png'}));
profileForm.append('assetType','trainer_avatar');
const profileObjects=new Map(),oldGet=env.MEDIA.get;
env.MEDIA.put=async(key,stream)=>profileObjects.set(key,await new Response(stream).arrayBuffer());
env.MEDIA.get=key=>profileObjects.has(key)?{body:profileObjects.get(key)}:oldGet(key);
env.MEDIA.delete=async key=>profileObjects.delete(key);
const uploadPortrait=account=>worker.fetch(new Request('https://example.test/api/player/avatar-upload',{method:'POST',
  headers:{Authorization:'Bearer '+account.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':'1:1:1'},
  body:profileForm}),env,{waitUntil(){}});
assert.equal((await uploadPortrait('1')).status,403);
const uploadedPortrait=(await (await uploadPortrait('2')).json()).asset;
assert.ok(uploadedPortrait.id>0);
assert.equal((await call('3',uploadedPortrait.url.slice(5))).status,404);
assert.deepEqual(Buffer.from(await (await call('2',uploadedPortrait.url.slice(5))).arrayBuffer()),profilePng);
const refreshedAvatar=(await (await call('3',live)).json()).scene.presences[0].avatarUrl;
assert.equal(refreshedAvatar,'/api/'+livePortrait+'/'+uploadedPortrait.id);
assert.deepEqual(Buffer.from(await (await call('3',refreshedAvatar.slice(5))).arrayBuffer()),profilePng);
assert.equal((await call('2','player/avatar','DELETE')).status,200);
assert.equal((await call('2',uploadedPortrait.url.slice(5))).status,404);
assert.equal((await call('3',refreshedAvatar.slice(5))).status,404);
assert.equal((await (await call('2','locations/me')).json()).selfAvatarUrl,undefined);
sql.prepare("UPDATE scene_master_state SET data=json_set(data,'$.visibility',json(?)) WHERE campaign='master'")
  .run(JSON.stringify([{viewer_trainer_id:3,map_id:1,visibility:'hidden'}]));
assert.equal((await (await call('3',live)).json()).scene.map,null);
assert.equal((await call('3',livePortrait)).status,404);
assert.equal((await call('3',observed.map.imageUrl.replace('/api/',''))).status,404);
sql.prepare("UPDATE scene_master_state SET data=json_set(data,'$.revision',1) WHERE campaign='master'").run();
const visibilityChange=(revision,fields)=>call('1','admin/location-live','POST',{expectedRevision:revision,...fields});
const revealMap={type:'visibility',kind:'map',id:1,viewerId:3,visibility:'identified'};
assert.equal((await call('3','admin/location-live','POST',{...revealMap,expectedRevision:1})).status,403);
assert.equal((await visibilityChange(1,revealMap)).status,200);
assert.equal((await visibilityChange(1,revealMap)).status,409);
assert.equal((await (await call('3',live)).json()).scene.map.id,1);
assert.equal((await visibilityChange(2,{type:'mask',id:200,viewerId:3,masked:true})).status,200);
assert.equal((await (await call('3',live)).json()).scene.presences[0].visibility,'unknown');
assert.equal((await visibilityChange(3,{...revealMap,viewerId:null,visibility:'hidden'})).status,200);
assert.equal((await (await call('3',live)).json()).scene.map,null);
assert.equal((await visibilityChange(4,{...revealMap,viewerId:null})).status,200);
assert.equal((await (await call('3',live)).json()).scene.map.id,1);
assert.equal((await visibilityChange(5,{type:'visibility',kind:'location',id:1,viewerId:2,visibility:'hidden'})).status,200);
assert.equal((await (await call('2','locations/me')).json()).current,null);
assert.equal((await visibilityChange(6,{type:'visibility',kind:'location',id:1,viewerId:null,visibility:'identified'})).status,200);
assert.equal((await (await call('2','locations/me')).json()).current.locationId,1);
assert.equal((await (await sendBroadcast({action:'present',expectedRevision:'1'})).json()).presentation,'2');
assert.equal((await (await sendBroadcast({action:'stop',expectedRevision:'2'})).json()).active,false);
assert.equal((await (await call('3',live)).json()).scene,null);
assert.equal((await call('3',livePortrait)).status,404);
assert.equal(sql.prepare("SELECT count(*) n FROM scene_positions").get().n,1);
sql.prepare("UPDATE scene_master_state SET data=? WHERE campaign='master'").run(sceneData([
  {id:1,map_id:1,location_id:1,discovery_blocked:0,default_visible:0}
]));
assert.equal((await call('2',sceneImage)).status,404);
assert.deepEqual((await (await call('2','locations/map-history')).json()).maps,[]);
sql.exec(`UPDATE roster SET state=json_insert(state,'$.modules[#]',json('{"moduleId":"MAP","enabled":true,"level":1,"equippedSlot":1}'))
  WHERE trainer=2`);
assert.equal((await (await call('2','locations/map-history')).json()).maps[0].id,1);
sql.prepare("INSERT INTO scene_maps VALUES ('master',2,1,11,?)").run(JSON.stringify({
  name:'Mappa visitata',width_px:8,height_px:8,initial_visibility:'full',default_visible:1
}));
sql.exec("INSERT INTO scene_player_maps VALUES ('master',2,'visited-test','image/png')");
const visit={viewer_trainer_id:2,map_id:2,map_visited:1,visibility:'identified'};
const setVisit=visibility=>sql.prepare("UPDATE scene_master_state SET data=? WHERE campaign='master'")
  .run(JSON.stringify({positions:[position],visibility:[{...visit,visibility}],areas:[]}));
setVisit('identified');
const history=(await (await call('2','locations/map-history')).json()).maps;
assert.deepEqual(history.map(map=>[map.id,map.current]),[[1,true],[2,false]]);
const past=await (await call('2','locations/map-history/2')).json();
const pastImage=past.map.imageUrl.replace('/api/','');
assert.equal((await call('2',pastImage)).status,200);
setVisit('hidden');
assert.equal((await call('2',pastImage)).status,404);
sql.exec(`INSERT INTO holders VALUES ('master',2,8,'Compagno',NULL);
  UPDATE roster SET state=json_insert(state,'$.pokemon[#]',json('{"values":{"dbId":8,"isReserve":false}}'))
  WHERE campaign='master' AND trainer=2`);
const follower={id:2,pokemon_id:8,pokemon_mode:'follow',location_id:1,map_id:1,revision:1,x:0.5,y:0.5,
  public_key:crypto.randomUUID(),default_visibility:'identified',anonymous_kind:'pokemon'};
const stationary={...follower,id:3,pokemon_id:9,pokemon_mode:'stay',public_key:crypto.randomUUID(),default_visibility:'hidden'};
sql.prepare("UPDATE scene_master_state SET data=? WHERE campaign='master'")
  .run(JSON.stringify({revision:1,mode:'free',positions:[position,follower,stationary],areas:[],
    pokemon:[{id:8,name:'Compagno'},{id:9,name:'Nascosto'}],
    visibility:[{position_id:2,viewer_trainer_id:2,identity_masked:1}]}));
assert.equal((await (await call('2','locations/me')).json()).movementMode,'free');
const move={type:'move',requestKey:crypto.randomUUID(),expectedPositionRevision:1,target:{mapId:1,x:0.25,y:0.75}};
const sceneSignals=()=>events.filter(([id,targets])=>id==='master'&&targets.length===0).length;
const beforeMove=sceneSignals();
const result=await (await call('2','locations/actions','POST',move)).json();
assert.equal(result.status,'applied');
assert.equal((await (await call('2','locations/actions','POST',move)).json()).requestId,result.requestId);
assert.equal(sceneSignals(),beforeMove+1);
const moved=await (await call('2','locations/me')).json();
assert.deepEqual(moved.presences,[{publicKey:follower.public_key,x:0.25,y:0.75,visibility:'unknown',
  anonymousKind:'pokemon',label:'Pokémon sconosciuto'}]);
assert.deepEqual(moved.current,{locationId:1,mapId:1,x:0.25,y:0.75,positionRevision:2});
assert.equal((await call('2','locations/actions','POST',{...move,requestKey:crypto.randomUUID()})).status,409);
const modeChange=await call('1','admin/location-live','POST',{type:'movement',viewerId:null,mode:'request',expectedRevision:2});
assert.equal(modeChange.status,200);
assert.equal((await (await call('2','locations/me')).json()).movementMode,'request');
const requestMove={...move,requestKey:crypto.randomUUID(),expectedPositionRevision:2,target:{mapId:1,x:0.5,y:0.5}};
const pending=await (await call('2','locations/actions','POST',requestMove)).json();
assert.equal(pending.status,'pending');
assert.deepEqual((await (await call('2','locations/me')).json()).current,moved.current);
const regia=await (await call('1','admin/location-live')).json();
assert.equal(regia.requests[0].id,pending.requestId);
const approvalPath='admin/location-live/requests/'+pending.requestId;
assert.equal((await call('2',approvalPath,'PATCH',{decision:'approve'})).status,403);
const beforeApproval=sceneSignals();
assert.equal((await (await call('1',approvalPath,'PATCH',{decision:'approve'})).json()).status,'applied');
assert.equal(sceneSignals(),beforeApproval+1);
const approved=await (await call('2','locations/me')).json();
assert.equal(approved.current.positionRevision,3);
assert.equal(approved.requests[0].status,'applied');
sql.prepare("INSERT INTO location_directory VALUES ('master',2,1,?,NULL)").run(JSON.stringify({
  name:'Laboratorio',is_published:1,is_secret:1,discovery_blocked:0
}));
const link={id:1,name:'Corridoio',from_location_id:1,from_map_id:1,to_location_id:2,is_bidirectional:1,
  default_visible:1,access_state:'available',requires_master_approval:0,min_access_level:0};
sql.prepare("UPDATE scene_master_state SET data=json_set(data,'$.links',json(?)) WHERE campaign='master'")
  .run(JSON.stringify([link,{...link,id:2,controller_poi_id:7,requires_master_approval:1}]));
const accessScene=await (await call('2','locations/me')).json();
assert.deepEqual(accessScene.links.map(l=>l.accessState),['available','blocked']);
const transfer={type:'transfer',linkId:1,requestKey:crypto.randomUUID(),expectedPositionRevision:3};
const passage=await (await call('2','locations/actions','POST',transfer)).json();
assert.equal(passage.status,'pending');
assert.equal(sql.prepare("SELECT allowed FROM scene_location_acl WHERE trainer=2 AND location=2").get(),undefined);
assert.equal((await (await call('1','admin/location-live/requests/'+passage.requestId,'PATCH',{decision:'approve'})).json()).status,'applied');
const arrived=await (await call('2','locations/me')).json();
assert.deepEqual([arrived.current.locationId,arrived.current.mapId,arrived.links[0].id],[2,null,1]);
assert.equal(sql.prepare("SELECT allowed FROM scene_location_acl WHERE trainer=2 AND location=2").get().allowed,1);
assert.ok((await (await call('2','locations/map-history')).json()).maps.some(map=>map.id===1&&!map.current));
const finalPositions=(await (await call('1','admin/location-live')).json()).positions;
assert.deepEqual(finalPositions.slice(1).map(p=>[p.location_id,p.map_id,p.x,p.y,p.revision]),[
  [2,null,null,null,4],[1,1,0.5,0.5,1]
]);
const pokemonOrder=(id,command,revision)=>call('2','locations/actions','POST',
  {type:'pokemon_command',requestKey:crypto.randomUUID(),pokemonId:id,command,expectedPositionRevision:revision});
assert.equal((await pokemonOrder(7,'recall',4)).status,403);
const recall=await (await pokemonOrder(8,'recall',4)).json();
assert.equal(recall.status,'pending');
assert.equal((await (await call('1','admin/location-live/requests/'+recall.requestId,'PATCH',{decision:'approve'})).json()).status,'applied');
const recalled=await (await call('2','locations/me')).json();
assert.equal(recalled.current.positionRevision,4);
assert.deepEqual(recalled.squad.map(p=>[p.pokemonId,p.mode,p.positionRevision]),[[8,'ball',5]]);
assert.equal((await pokemonOrder(8,'release',4)).status,409);
const release=await (await pokemonOrder(8,'release',5)).json();
assert.equal(release.status,'pending');
assert.equal((await (await call('1','admin/location-live/requests/'+release.requestId,'PATCH',{decision:'approve'})).json()).status,'applied');
assert.equal((await (await call('2','locations/me')).json()).squad[0].mode,'follow');
const poi={id:7,location_id:2,map_id:null,x:null,y:null,name:'Porta',description:null,default_visible:1,master_notes:'privato'};
const initialState={integrity:'intact',access:'free',opening:'open',alarm:'off'};
const door={id:20,model_id:4,poi_id:7,category:'door',revision:0,initialState,state:initialState,
  config:{name:'Porta',description:'',masterNotes:'privato'}};
sql.prepare("UPDATE scene_master_state SET data=json_set(data,'$.pois',json(?)) WHERE campaign='master'")
  .run(JSON.stringify([poi]));
sql.prepare("INSERT INTO scene_entity_instances VALUES ('master',20,?)").run(JSON.stringify(door));
assert.equal((await call('2','admin/entities')).status,403);
assert.equal((await (await call('1','admin/entities')).json()).instances[0].config.masterNotes,'privato');
const doorScene=await (await call('2','locations/me')).json();
assert.equal(doorScene.links.find(l=>l.id===2).accessState,'available');
assert.equal(doorScene.pois[0].entity.stateLabel,'Integra · Libera · Aperta · Allarme disattivato');
assert.equal(JSON.stringify(doorScene).includes('privato'),false);
const doorRequest=await (await call('2','locations/actions','POST',
  {type:'transfer',linkId:2,requestKey:crypto.randomUUID(),expectedPositionRevision:4})).json();
assert.equal(doorRequest.status,'pending');
const closeDoor={action:'instance_update',id:20,expectedRevision:0,state:{opening:'closed'}};
const beforeDoor=sceneSignals();
assert.equal((await call('1','admin/entities','POST',closeDoor)).status,200);
assert.equal((await call('1','admin/entities','POST',closeDoor)).status,409);
assert.equal(sceneSignals(),beforeDoor+1);
assert.equal((await (await call('1','admin/location-live/requests/'+doorRequest.requestId,'PATCH',{decision:'approve'})).json()).status,'cancelled');
const detach={action:'door_link',id:20,expectedRevision:1,linkId:2,attach:false};
assert.equal((await call('1','admin/entities','POST',detach)).status,200);
const detached=(await (await call('1','admin/entities')).json()).links.find(link=>link.id===2);
assert.deepEqual([detached.controller_poi_id,detached.access_state],[null,'blocked']);
const newEntity=command=>call('1','admin/entities','POST',command);
const createModel={action:'model_create',category:'other',config:{name:'Modello prova'}};
const model=(await (await newEntity(createModel)).json()).id;
assert.ok(model>0);
assert.equal((await newEntity({action:'model_update',id:model,expectedRevision:0,config:{name:'Modello aggiornato'}})).status,200);
assert.equal((await newEntity({action:'model_update',id:model,expectedRevision:0,config:{name:'Modello obsoleto'}})).status,409);
const newInstance={action:'instance_create',modelId:model};
const instance=(await (await newEntity(newInstance)).json()).id;
assert.ok(instance>0);
const editInstance={action:'instance_update',id:instance,expectedRevision:0,config:{name:'Istanza aggiornata'}};
assert.equal((await newEntity(editInstance)).status,200);
assert.equal((await newEntity({...editInstance,expectedRevision:1,poiId:99999})).status,409);
const embeddedModel={category:'other',config:{name:'Modello incorporato'}};
assert.equal((await newEntity({action:'instance_create',newModel:embeddedModel,poiId:99999})).status,409);
assert.equal(sql.prepare("SELECT count(*) n FROM scene_entity_models WHERE record->>'$.config.name'='Modello incorporato'").get().n,0);
assert.equal((await newEntity({action:'instance_create',newModel:embeddedModel})).status,200);

const copy=(await (await newEntity({action:'instance_duplicate',id:instance,expectedRevision:1,name:'Copia'})).json()).id;
assert.ok(copy>0);
const removeModel={action:'model_delete',id:model,expectedRevision:1};
assert.equal((await newEntity(removeModel)).status,409);
const replacement=(await (await newEntity(createModel)).json()).id;
assert.equal((await newEntity({...removeModel,replacementModelId:replacement})).status,200);
assert.equal(sql.prepare("SELECT record->>'$.model_id' model FROM scene_entity_instances WHERE entity=?").get(copy).model,replacement);
assert.equal((await newEntity({action:'instance_delete',id:copy,expectedRevision:1})).status,200);

const basic={type:'ACCESS',label:'Sblocca porta',mode:'simple',subject:'trainer',quantity:0,itemId:null,limit:1,level:1};
sql.prepare("UPDATE scene_entity_instances SET record=json_set(record,'$.config.interactions',json(?)) WHERE entity=20")
  .run(JSON.stringify([basic]));
sql.prepare("UPDATE roster SET state=json_insert(state,'$.modules[#]',json(?)) WHERE trainer=2")
  .run(JSON.stringify({moduleId:'ACCESS',enabled:true,level:1,equippedSlot:null}));
const accessible=(await (await call('2','locations/me')).json()).pois[0].entity.interactions[0];
assert.deepEqual(accessible,{type:'ACCESS',label:'Sblocca porta',mode:'simple',subject:'trainer',quantity:0});
const touch={action:'start',entityId:20,type:'ACCESS',requestKey:crypto.randomUUID()};
const startEntity=body=>call('2','entities/operations','POST',body);
const task=(await (await startEntity(touch)).json()).operation;
assert.equal(task.status,'pending');
assert.equal((await (await startEntity(touch)).json()).operation.id,task.id);
const effect={entityId:20,expectedRevision:2,state:{opening:'open'}};
const applyEntity={action:'resolve',decision:'approve',id:task.id,effects:[effect]};
assert.equal((await call('2','admin/entities/operations','POST',applyEntity)).status,403);
assert.equal((await (await call('1','admin/entities/operations','POST',applyEntity)).json()).operation.status,'applied');
assert.equal((await startEntity({...touch,requestKey:crypto.randomUUID()})).status,409);
assert.equal((await (await call('2','locations/me')).json()).pois[0].entity.stateLabel.includes('Aperta'),true);
const testAction={...basic,type:'TRACE',label:'Traccia',mode:'test',difficulty:2,pool:2,limit:null,skill:'stealth'};
sql.prepare("UPDATE scene_entity_instances SET record=json_set(record,'$.config.interactions',json(?)) WHERE entity=20")
  .run(JSON.stringify([basic,testAction]));
sql.prepare("INSERT INTO scene_trainer_roll_profiles VALUES ('master',2,?)").run(JSON.stringify({
  stats:{dexterity:5,insight:6},socialStats:{cute:1},skills:{stealth:2},skillList:[{key:'stealth',name:'Furtività',baseAttrName:'Destrezza',value:2}]
}));
sql.prepare("UPDATE roster SET state=json_insert(state,'$.modules[#]',json(?)) WHERE trainer=2")
  .run(JSON.stringify({moduleId:'TRACE',enabled:true,level:1,equippedSlot:1}));
sql.prepare("INSERT INTO module_defs VALUES ('master','TRACE',?)").run(JSON.stringify({moduleId:'TRACE',isEnabled:true}));
sql.exec(`INSERT INTO responses(campaign,module_id,trainer_scope_id,successes,success_label,title,is_secret,is_active) VALUES
  ('master','TRACE',0,2,'2','Indizio pubblico',0,1),('master','TRACE',2,2,'2','Indizio personale',0,1),
  ('master','TRACE',2,3,'3','Indizio riservato',1,1)`);
const preview=(await (await call('2','locations/me')).json()).pois[0].entity.interactions.find(a=>a.type==='TRACE');
assert.deepEqual([preview.pool,preview.formula],[7,'Destrezza 5 + Furtività 2 = 7d6']);
const beforeWill=sql.prepare("SELECT state->>'$.trainer.willCurrent' will FROM roster WHERE trainer=2").get().will;
const attempt={...touch,type:'TRACE',requestKey:crypto.randomUUID(),roll:{mode:'physical',dice:[4,1,1,1,1,1,1],pushFate:true}};
const tested=(await (await startEntity(attempt)).json()).operation;
assert.equal(tested.result.successes,2);
assert.equal((await (await startEntity(attempt)).json()).operation.id,tested.id);
assert.equal(sql.prepare("SELECT state->>'$.trainer.willCurrent' will FROM roster WHERE trainer=2").get().will,beforeWill-1);
const resultWithClue=(await (await call('1','admin/entities/operations','POST',
  {action:'resolve',decision:'approve',id:tested.id})).json()).operation.result;
assert.equal(resultWithClue.response.title,'Indizio personale');
const porygonProbe={...testAction,type:'PORYGON',label:'Analisi',attribute:'ins',skill:'alert'};
sql.prepare("UPDATE scene_entity_instances SET record=json_set(record,'$.config.interactions',json(?)) WHERE entity=20")
  .run(JSON.stringify([basic,testAction,porygonProbe]));
sql.prepare("INSERT INTO profiles VALUES ('master',8,6,1,?,NULL)").run(JSON.stringify({name:'Porygon',stats:{ins:4},skills:{alert:1}}));
sql.exec(`UPDATE roster SET state=json_set(state,'$.trainer.porygonInsideIds',json('["db-pkmn-8"]'),
  '$.pokemon[0].porygon',json('true'),'$.pokemon[0].values.hpCurrent',3,'$.pokemon[0].values.willCurrent',2)
  WHERE trainer=2`);
const porygonOption=(await (await call('2','locations/me')).json()).pois[0].entity.interactions.find(a=>a.type==='PORYGON').pokemonOptions[0];
assert.deepEqual([porygonOption.pokemonId,porygonOption.pool],[8,7]);
const porygonStart={...touch,type:'PORYGON',requestKey:crypto.randomUUID(),roll:{mode:'successes',successes:1,pokemonId:8,pushFate:true}};
assert.equal((await startEntity({...porygonStart,roll:{...porygonStart.roll,pokemonId:7}})).status,403);
const porygonTask=(await (await startEntity(porygonStart)).json()).operation;
assert.equal(porygonTask.result.will.pokemonId,8);
assert.equal((await (await startEntity(porygonStart)).json()).operation.id,porygonTask.id);
assert.deepEqual(sql.prepare(`SELECT state->>'$.pokemon[0].values.willCurrent' pokemon,state->>'$.trainer.willCurrent' trainer
  FROM roster WHERE trainer=2`).get(),Object.assign(Object.create(null),{pokemon:1,trainer:beforeWill-1}));
assert.equal((await (await call('1','admin/entities/operations','POST',
  {action:'resolve',decision:'approve',id:porygonTask.id})).json()).operation.status,'applied');
const scan=()=>call('2','dex/scan','POST',{presenceKey:follower.public_key});
assert.equal((await scan()).status,403);
const scanners=[{moduleId:'DEX',level:1,enabled:true,equippedSlot:2},{moduleId:'MED',level:1,enabled:true,equippedSlot:3}];
for(const scanner of scanners)sql.prepare("UPDATE roster SET state=json_insert(state,'$.modules[#]',json(?)) WHERE trainer=2")
  .run(JSON.stringify(scanner));
assert.equal((await scan()).status,404);
sql.exec("UPDATE scene_master_state SET data=json_set(data,'$.visibility[0].identity_masked',0) WHERE campaign='master'");
sql.prepare("INSERT INTO dex_members VALUES ('master',8,?)").run(JSON.stringify({
  name:'Compagno',species:'Demo',hpCurrent:3,hpMax:5,notes:'riservato',stats:{strength:4}
}));
const dexScene=await (await call('2','locations/me')).json();
assert.deepEqual([dexScene.dexLevel,dexScene.dexMed],[1,true]);
const scanResult=await (await scan()).json();
assert.equal(scanResult.dexTarget.currentHp,3);
assert.deepEqual(scanResult.dexTarget.pokemon,{name:'Compagno',species:'Demo'});
assert.equal(sql.prepare("SELECT count(*) n FROM dex_scans WHERE trainer=2").get().n,1);
const terminalPath='admin/entities/21/terminal';
sql.prepare("INSERT INTO scene_entity_instances VALUES ('master',21,?)").run(JSON.stringify({
  id:21,category:'terminal',poi_id:null,revision:0,config:{name:'Terminale'},state:{power:'on'}
}));
const docId=Number(sql.prepare("INSERT INTO documents(campaign,metadata,permissions) VALUES ('master',?,'{}')").run(JSON.stringify({
  title:'Nota di scena',ownerTrainerId:null
})).lastInsertRowid);
const terminalConfig={theme:'scientific',mode:'pin',prompt:'Codice del turno',itemId:null,palette:[],
  documents:[{id:docId,titleVisible:true,readable:true,acquirable:true,reveal:'permanent',seconds:0,replay:false}]};
assert.equal((await call('2',terminalPath)).status,403);
for(const type of ['energy_stabilization','timing_precision','system_repair','data_reconstruction']){
  const puzzle={type,difficulty:'normale',...(type==='data_reconstruction'?{fragments:['a','b','x'.repeat(201)]}:{})};
  const config={...terminalConfig,documents:[{...terminalConfig.documents[0],puzzles:[puzzle]}]};
  assert.equal((await call('1',terminalPath,'POST',{expectedRevision:null,config,answer:'8275'})).status,400);
}
assert.equal((await call('1',terminalPath,'POST',{expectedRevision:null,config:terminalConfig,answer:'8275'})).status,200);
const terminalProfile=await (await call('1',terminalPath)).json();
assert.equal(terminalProfile.hasSecret,true);
assert.equal(terminalProfile.secret_verifier,undefined);
assert.equal(terminalProfile.config.documents[0].id,docId);
const verifier=sql.prepare('SELECT secret_verifier FROM scene_terminal_profiles').get().secret_verifier;
assert.match(verifier,/^pbkdf2-sha256\$/);
assert.equal((await call('1',terminalPath,'POST',{expectedRevision:0,config:terminalConfig,answer:''})).status,200);
assert.equal((await call('1',terminalPath,'POST',{expectedRevision:0,config:terminalConfig,answer:''})).status,409);
assert.equal(sql.prepare('SELECT secret_verifier FROM scene_terminal_profiles').get().secret_verifier,verifier);
const terminalPoi={id:17,location_id:2,map_id:null,x:null,y:null,name:'Terminale',description:null,default_visible:1};
sql.prepare("UPDATE scene_master_state SET data=json_insert(data,'$.pois[#]',json(?)) WHERE campaign='master'")
  .run(JSON.stringify(terminalPoi));
sql.prepare(`UPDATE scene_entity_instances SET record=json_set(record,'$.poi_id',17,'$.config.interactions',json(?))
  WHERE campaign='master' AND entity=21`).run(JSON.stringify([{...basic,limit:null,itemId:99,quantity:1}]));
sql.prepare("INSERT INTO archive_files VALUES ('master','terminal-test','test','text/plain')").run();
sql.prepare("UPDATE documents SET metadata=json_set(metadata,'$.contentText','Nota di test'),file_ref='terminal-test',permissions='[]' WHERE id=?")
  .run(docId);
const terminalPlayer='entities/21/terminal';
const mediaPlayer='media/terminal/21/'+docId;
const lockedTerminal=await (await call('2',terminalPlayer)).json();
assert.equal(lockedTerminal.granted,false);
assert.deepEqual(lockedTerminal.documents,[]);
assert.equal((await call('2',mediaPlayer)).status,403);
const unlockRequest={action:'start',entityId:21,type:'ACCESS',terminalPurpose:'unlock',answer:'8275',requestKey:crypto.randomUUID()};
// The profile, not the generic interaction, determines the required component.
sql.exec("SAVEPOINT virtual_terminal");
sql.exec(`UPDATE scene_terminal_profiles SET config=json_set(config,'$.mode','virtual_item','$.itemId',99)
  WHERE campaign='master' AND entity=21`);
assert.equal((await call('2','entities/operations','POST',{...unlockRequest,answer:null})).status,400);
sql.exec("ROLLBACK TO virtual_terminal; RELEASE virtual_terminal");
const unlock=(await (await call('2','entities/operations','POST',unlockRequest)).json()).operation;
assert.equal(unlock.result.credentialAccepted,true);
assert.equal((await (await call('1','admin/entities/operations','POST',{action:'resolve',decision:'approve',id:unlock.id})).json()).operation.status,'applied');
const openTerminal=await (await call('2',terminalPlayer)).json();
assert.equal(openTerminal.granted,true);
assert.equal(openTerminal.documents[0].title,'Nota di scena');
assert.equal((await call('2',mediaPlayer)).status,409);
const opened=await (await call('2',terminalPlayer,'POST',{documentId:docId})).json();
assert.equal(opened.text,'Nota di test');
assert.equal(await (await call('2',mediaPlayer)).text(),'test');
assert.equal((await call('2',terminalPlayer,'POST',{action:'copy',documentId:docId})).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT permissions FROM documents WHERE id=?").get(docId).permissions)["2"],false);
assert.equal((await call('3',mediaPlayer)).status,403);
assert.equal((await call('1',terminalPath,'POST',{expectedRevision:1,config:terminalConfig,answer:''})).status,200);
assert.equal((await (await call('2',terminalPlayer)).json()).granted,false);
const neroProtocol={...testAction,type:'NERO',label:'Modulo NERO',limit:null};
const porygonProtocol={...porygonProbe,limit:null};
sql.prepare("UPDATE scene_entity_instances SET record=json_set(record,'$.config.interactions',json(?)) WHERE entity=21")
  .run(JSON.stringify([{...basic,limit:null},neroProtocol,porygonProtocol]));
const terminalProtocols=async()=>(await (await call('2',terminalPlayer)).json()).actions.map(action=>action.type);
assert.deepEqual(await terminalProtocols(),['ACCESS','PORYGON']);
const retro=JSON.parse(sql.prepare("SELECT state->'$.modules' modules FROM roster WHERE trainer=2").get().modules);
retro.find(module=>module.moduleId==='TRACE').equippedSlot=null;
retro.push({moduleId:'ROCKET',level:2,enabled:true,equippedSlot:1});
sql.prepare("UPDATE roster SET revision=revision+1,state=json_set(state,'$.modules',json(?)) WHERE trainer=2")
  .run(JSON.stringify(retro));
assert.deepEqual(await terminalProtocols(),['ACCESS','NERO','PORYGON']);
const alternative=async(type,roll)=>(await (await call('2','entities/operations','POST',{
  ...unlockRequest,type,answer:undefined,requestKey:crypto.randomUUID(),roll
})).json()).operation;
const approveTerminal=id=>call('1','admin/entities/operations','POST',{action:'resolve',decision:'approve',id});
const neroUnlock=await alternative('NERO',{mode:'successes',successes:2});
assert.equal(neroUnlock.result.pool,7);
assert.equal((await approveTerminal(neroUnlock.id)).status,200);
assert.equal((await (await call('2',terminalPlayer)).json()).granted,true);
sql.exec("UPDATE module_defs SET definition=json_set(definition,'$.isEnabled',json('false')) WHERE code='ROCKET'");
assert.equal((await (await call('2',terminalPlayer)).json()).granted,false);
const porygonUnlock=await alternative('PORYGON',{mode:'successes',successes:2,pokemonId:8});
assert.equal(porygonUnlock.result.pokemonId,8);
assert.equal((await approveTerminal(porygonUnlock.id)).status,200);
assert.equal((await (await call('2',terminalPlayer)).json()).granted,true);
sql.exec("UPDATE roster SET revision=revision+1,state=json_set(state,'$.trainer.porygonInsideIds',json('[]')) WHERE trainer=2");
assert.equal((await (await call('2',terminalPlayer)).json()).granted,false);
const keyItem={...item,dbId:71,itemId:91,name:'Tessera laboratorio',quantity:1,availableQuantity:1,
  maxUses:null,usedCount:0,units:[],equippedTo:[],consumable:true};
sql.exec("INSERT INTO teaching_items VALUES (91,NULL)");
sql.prepare("UPDATE bags SET items=json_insert(items,'$[#]',json(?)) WHERE campaign='master' AND trainer=2").run(JSON.stringify(keyItem));
const terminalRevision=(await (await call('1',terminalPath)).json()).revision;
assert.equal((await call('1',terminalPath,'POST',{expectedRevision:terminalRevision,
  config:{...terminalConfig,mode:'virtual_item',itemId:91},answer:''})).status,200);
assert.deepEqual((await (await call('2',terminalPlayer)).json()).items,[{id:71,name:'Tessera laboratorio'}]);
const itemUnlock=async()=>await (await call('2','entities/operations','POST',{
  ...unlockRequest,answer:undefined,inventoryId:71,requestKey:crypto.randomUUID()
})).json();
const keyAvailable=async()=>(await (await call('2','trainers/me/inventory')).json()).items.find(i=>i.dbId===71)?.availableQuantity;
const reservedKey=await itemUnlock();
assert.equal(reservedKey.operation?.status,'pending',JSON.stringify(reservedKey));
assert.equal(await keyAvailable(),0);
assert.equal((await call('1','admin/entities/operations','POST',{action:'resolve',decision:'reject',id:reservedKey.operation.id})).status,200);
assert.equal(await keyAvailable(),1);
const consumeKey=await itemUnlock();
const consumeDecision={action:'resolve',decision:'approve',id:consumeKey.operation.id,consume:true};
assert.equal((await call('1','admin/entities/operations','POST',consumeDecision)).status,200);
assert.equal((await call('1','admin/entities/operations','POST',consumeDecision)).status,200);
assert.equal(await keyAvailable(),undefined);
assert.equal((await (await call('2',terminalPlayer)).json()).granted,true);
const scenePuzzles=[{type:'cipher_decode',difficulty:'normale',phrase:'ALFA',timeLimitSeconds:60},
  {type:'memory_sequence',difficulty:'facile',maxErrors:3}];
sql.prepare("UPDATE scene_entity_instances SET record=json_set(record,'$.config.interactions',json(?)) WHERE entity=20")
  .run(JSON.stringify([{...basic,mode:'minigame',limit:null,puzzles:scenePuzzles}]));
const beginPuzzle=async()=>(await (await startEntity({...touch,requestKey:crypto.randomUUID()})).json()).challenge;
const cipher=await beginPuzzle();
assert.equal(Object.hasOwn(cipher.puzzle.params,'phrase'),false);
const puzzleOp=(owner,body)=>call(owner,'entities/operations','POST',{id:cipher.operationId,...body});
assert.equal((await puzzleOp('3',{action:'puzzle_poll'})).status,404);
const answer={action:'puzzle_submit',version:cipher.version,requestKey:crypto.randomUUID(),submission:{decodedText:'ALFA'}};
const memory=(await (await puzzleOp('2',answer)).json()).challenge;
assert.equal(memory.puzzle.type,'memory_sequence');
assert.equal((await (await puzzleOp('2',answer)).json()).challenge.version,memory.version);
const sequence=(await (await puzzleOp('2',{action:'puzzle_memory'})).json()).sequence;
const memoryResult=(await (await puzzleOp('2',{action:'puzzle_submit',version:memory.version,requestKey:crypto.randomUUID(),
  submission:{sequence}})).json());
assert.equal(memoryResult.evaluation.solved,true);
assert.equal((await call('1','admin/entities/operations','POST',{action:'resolve',decision:'cancel',id:cipher.operationId})).status,200);
const nextCipher=await beginPuzzle();
assert.notEqual(nextCipher.puzzle.params.cipherEncryptedText,cipher.puzzle.params.cipherEncryptedText);
const classified=Number(sql.prepare("INSERT INTO documents(campaign,metadata,permissions,file_ref) VALUES ('master',?,'{}','terminal-test')")
  .run(JSON.stringify({title:'Registro cifrato',ownerTrainerId:null,contentText:'Registro decifrato.'})).lastInsertRowid);
const currentTerminal=(await (await call('1',terminalPath)).json()).revision;
assert.equal((await call('1',terminalPath,'POST',{expectedRevision:currentTerminal,answer:'',config:{
  ...terminalConfig,mode:'free',documents:[{...terminalConfig.documents[0],id:classified,puzzles:[scenePuzzles[0]]}]
}})).status,200);
const grantForPuzzle=await (await call('2','entities/operations','POST',{
  ...unlockRequest,requestKey:crypto.randomUUID(),answer:undefined
})).json();
assert.equal((await approveTerminal(grantForPuzzle.operation.id)).status,200);
const beforeDecrypt=await (await call('2',terminalPlayer)).json();
assert.equal(beforeDecrypt.documents[0].encrypted,true);
assert.equal((await call('2',terminalPlayer,'POST',{documentId:classified})).status,403);
assert.equal((await call('2',terminalPlayer,'POST',{action:'copy',documentId:classified})).status,403);
const decrypt=()=>call('2',terminalPlayer,'POST',{action:'decrypt',documentId:classified});
const decryptRun=(await (await decrypt()).json()).challenge;
assert.equal((await (await decrypt()).json()).challenge.operationId,decryptRun.operationId);
assert.equal((await approveTerminal(decryptRun.operationId)).status,404);
const solvedDocument=(await (await call('2','entities/operations','POST',{action:'puzzle_submit',id:decryptRun.operationId,
  version:decryptRun.version,requestKey:crypto.randomUUID(),submission:{decodedText:'ALFA'}})).json());
assert.equal(solvedDocument.evaluation?.solved,true,JSON.stringify(solvedDocument));
assert.equal((await (await call('2',terminalPlayer)).json()).documents[0].encrypted,false);
assert.equal((await (await call('2',terminalPlayer,'POST',{documentId:classified})).json()).text,'Registro decifrato.');
assert.equal((await call('2',terminalPlayer,'POST',{action:'copy',documentId:classified})).status,200);
const newPuzzle=(type,extra={})=>createPuzzle(puzzleSequence([{type,difficulty:'normale',...extra}]));
const mastermind=newPuzzle('mastermind');
mastermind.steps[0].sequence=['A','A','B','B'];
const partial=checkPuzzle(mastermind,{guess:['A','B','A','A']},puzzleNow());
assert.deepEqual(partial.evaluation.feedback,{exact:1,partial:2,guess:['A','B','A','A']});
assert.equal(checkPuzzle(mastermind,{guess:['A','A','B','B']},puzzleNow()).result.outcome,'success');
const reconstruction=newPuzzle('data_reconstruction',{fragments:['Primo','Secondo','Terzo']});
assert.equal(puzzleChallenge(1,'Ricostruzione',reconstruction).puzzle.params.reconstructionFragments.length,3);
assert.equal(checkPuzzle(reconstruction,{order:reconstruction.steps[0].order},puzzleNow()).result.outcome,'success');
const tuning=newPuzzle('frequency_sync');
assert.equal(puzzleChallenge(1,'Frequenza',tuning).puzzle.params.targetWavePoints.length,64);
assert.equal(checkPuzzle(tuning,tuning.steps[0].sliders,puzzleNow()).result.outcome,'success');
const genetic=newPuzzle('genetic_recomposition');
assert.equal(checkPuzzle(genetic,{sequence:genetic.steps[0].sequence},puzzleNow()).result.outcome,'success');
const flow=newPuzzle('flow_balancing');
assert.equal(checkPuzzle(flow,{allocations:{c1:55,c2:40,c3:45}},puzzleNow()).evaluation.solved,false);
assert.equal(checkPuzzle(flow,{allocations:{c1:45,c2:30,c3:40}},puzzleNow()).result.outcome,'success');
const grid={rows:1,cols:3,cells:[
  {row:0,col:0,type:'source',rotation:0,energyType:'elettro',locked:true},
  {row:0,col:1,type:'conductor',shape:'straight',rotation:0},
  {row:0,col:2,type:'destination',rotation:0,requiredType:'elettro',requiredAmount:80,locked:true}
]};
const circuit=newPuzzle('rotating_circuits',{circuitGrid:grid});
assert.throws(()=>checkPuzzle(circuit,{overrides:{'0,0':{rotation:90}}},puzzleNow()),error=>error.status===400);
assert.equal(checkPuzzle(circuit,{overrides:{'0,1':{rotation:90}}},puzzleNow()).result.outcome,'success');
const timing=newPuzzle('timing_precision');
const rhythm=checkPuzzle(timing,{hits:timing.steps[0].params.timingRequiredHits},puzzleNow());
assert.deepEqual([rhythm.result.outcome,rhythm.result.requiresMasterReview],['review',true]);
const stabilization=newPuzzle('energy_stabilization');
const evidence=checkPuzzle(stabilization,{values:{temp:50,press:50,stab:70},heldSeconds:8},puzzleNow());
assert.equal(evidence.result.outcome,'review');
assert.equal(puzzleSequence([{type:'timing_precision',difficulty:'normale'}],true),null);
const hardware={...keyItem,dbId:72,name:'Fusibile',quantity:3,availableQuantity:3};
sql.prepare("UPDATE bags SET items=json_insert(items,'$[#]',json(?)) WHERE trainer=2").run(JSON.stringify(hardware));
sql.prepare("UPDATE scene_master_state SET data=json_insert(data,'$.pois[#]',json(?)) WHERE campaign='master'")
  .run(JSON.stringify({...terminalPoi,id:40,name:'Macchinario'}));
const control=(id,type,extra={})=>({id,type,label:id,displayText:'',linkedKnobId:null,requiresElementIds:[],
  requiredForStart:false,itemId:null,...extra});
const machineFile=new FormData();
const machinePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
machineFile.append('file',new File([machinePng],'sfondo.png',{type:'image/png'}));
machineFile.append('assetType','machinery_image');
const machineUpload=account=>worker.fetch(new Request('https://example.test/api/admin/upload',{method:'POST',
  headers:{Authorization:'Bearer '+account.repeat(64),'X-Pokelar-Campaign':'master',
    'X-Pokelar-Context-Revision':'1:1:1','Content-Length':'1024'},body:machineFile}),env,{waitUntil(){}});
const mediaGet=env.MEDIA.get;
const machineObjects=new Map();
env.MEDIA.put=async(key,stream)=>machineObjects.set(key,await new Response(stream).arrayBuffer());
env.MEDIA.get=key=>machineObjects.has(key)?{body:machineObjects.get(key)}:mediaGet(key);
env.MEDIA.delete=async key=>machineObjects.delete(key);
assert.equal((await machineUpload('2')).status,403);
const machineAsset=(await (await machineUpload('1')).json()).asset;
assert.ok(machineAsset?.id>0);
const machineImagePath='media/asset/'+machineAsset.id;
const masterImage=await call('1',machineImagePath);
assert.equal(masterImage.status,200);
assert.equal(masterImage.headers.get('cache-control'),'private, no-store');
assert.deepEqual(Buffer.from(await masterImage.arrayBuffer()),machinePng);
assert.equal((await call('2',machineImagePath)).status,404);
const machinery={elements:[
  control('dial','knob'),control('slot-a','item_slot',{itemId:91}),control('slot-b','item_slot',{itemId:91}),
  control('run','button',{requiresElementIds:['dial','slot-a','slot-b']})
],requiredStabilityMin:40,requiredStabilityMax:60,circuitGrid:null,startupSequenceText:'',completionMessage:'',backgroundImageUrl:machineAsset.url};
sql.prepare("INSERT INTO scene_entity_instances VALUES ('master',40,?)").run(JSON.stringify({
  id:40,category:'machine',poi_id:40,revision:0,config:{name:'Macchinario',interactions:[{...basic,limit:null}],machinery},
  state:{integrity:'intact',power:'on',alarm:'off'},installed:{}
}));
const machineAction=(await (await call('2','locations/me')).json()).pois.find(p=>p.id===40).entity.interactions[0];
assert.equal((await newEntity({action:'model_create',category:'machine',config:{name:'Modello con sfondo',machinery}})).status,200);
assert.equal((await newEntity({action:'model_create',category:'machine',
  config:{name:'Sfondo sconosciuto',machinery:{...machinery,backgroundImageUrl:'/api/media/asset/99999'}}})).status,400);
assert.equal((await call('2',machineImagePath)).status,200);
assert.equal((await call('3',machineImagePath)).status,404);
assert.equal(machineAction.quantity,2);
assert.deepEqual(machineAction.components,[{id:72,name:'Fusibile',free:3}]);
const machineOrder={...touch,entityId:40,requestKey:crypto.randomUUID(),inventoryId:72,
  machineValues:{dial:50,'slot-a':true,'slot-b':true,run:true},circuitOverrides:{}};
const machineResult=await (await startEntity(machineOrder)).json();
assert.equal(machineResult.operation?.result.outcome,'success',JSON.stringify(machineResult));
const stockCount=async()=>(await (await call('2','trainers/me/inventory')).json()).items.find(i=>i.dbId===72);
assert.equal((await stockCount()).availableQuantity,1);
const consumeParts={action:'resolve',decision:'approve',id:machineResult.operation.id,consume:true};
assert.equal((await call('1','admin/entities/operations','POST',consumeParts)).status,200);
assert.deepEqual([(await stockCount()).quantity,(await stockCount()).availableQuantity],[1,1]);
sql.prepare("UPDATE bags SET items=json_insert(items,'$[#]',json(?)) WHERE trainer=2")
  .run(JSON.stringify({...hardware,dbId:74,quantity:2,availableQuantity:2}));
const installOrder=await (await startEntity({...machineOrder,inventoryId:74,requestKey:crypto.randomUUID()})).json();
const installParts={action:'resolve',decision:'approve',id:installOrder.operation.id,install:true};
assert.equal((await call('1','admin/entities/operations','POST',installParts)).status,200);
assert.equal((await call('1','admin/entities/operations','POST',installParts)).status,200);
const installed=JSON.parse(sql.prepare("SELECT record FROM scene_entity_instances WHERE entity=40").get().record);
assert.deepEqual(installed.installed,{'slot-a':91,'slot-b':91});
assert.equal(installed.installedComponents['slot-a'].itemId,91);
assert.ok(!(await (await call('2','trainers/me/inventory')).json()).items.some(item=>item.dbId===74));

const removePart={action:'remove_component',id:40,expectedRevision:installed.revision,slotId:'slot-a',recipientTrainerId:2};
assert.equal((await call('2','admin/entities','POST',removePart)).status,403);
assert.equal((await call('1','admin/entities','POST',removePart)).status,200);
assert.equal((await call('1','admin/entities','POST',removePart)).status,409);
const restored=(await (await call('2','trainers/me/inventory')).json()).items.filter(i=>i.name==='Fusibile'&&i.dbId!==72);
assert.deepEqual(restored.map(i=>[i.itemId,i.quantity,i.availableQuantity]),[[91,1,1]]);
const repair={...basic,type:'REPAIR',mode:'minigame',limit:null,itemId:91,quantity:2,
  puzzles:[{type:'system_repair',difficulty:'normale'}]};
sql.prepare("UPDATE scene_entity_instances SET record=json_insert(record,'$.config.interactions[#]',json(?)) WHERE entity=40")
  .run(JSON.stringify(repair));
const repairModules=JSON.parse(sql.prepare("SELECT state->'$.modules' modules FROM roster WHERE trainer=2").get().modules);
repairModules.find(m=>m.moduleId==='ROCKET').equippedSlot=null;
repairModules.push({moduleId:'REPAIR',level:1,enabled:true,equippedSlot:1});
sql.prepare("UPDATE roster SET revision=revision+1,state=json_set(state,'$.modules',json(?)) WHERE trainer=2")
  .run(JSON.stringify(repairModules));
sql.prepare("UPDATE bags SET items=json_insert(items,'$[#]',json(?)) WHERE trainer=2")
  .run(JSON.stringify({...hardware,dbId:73,quantity:2,availableQuantity:2}));
const diagnosis=(await (await startEntity({...touch,entityId:40,type:'REPAIR',inventoryId:73,requestKey:crypto.randomUUID()})).json()).challenge;
assert.deepEqual(diagnosis.items.map(i=>[i.id,i.quantity]),[['73',2]]);
const repairs=await (await call('2','entities/operations','POST',{action:'puzzle_submit',id:diagnosis.operationId,
  version:diagnosis.version,requestKey:crypto.randomUUID(),submission:{installed:{'slot-fusibile':'73','slot-scheda':'73'}}})).json();
assert.equal(repairs.evaluation?.solved,true,JSON.stringify(repairs));
assert.equal((await call('1','admin/entities/operations','POST',{action:'resolve',decision:'approve',id:diagnosis.operationId})).status,200);
assert.equal((await (await call('2','trainers/me/inventory')).json()).items.find(i=>i.dbId===73).availableQuantity,2);
const pendingRepair=(await (await startEntity({...touch,entityId:40,type:'REPAIR',inventoryId:73,requestKey:crypto.randomUUID()})).json()).challenge;
assert.ok(pendingRepair?.operationId);
const machineRevision=sql.prepare("SELECT record->>'$.revision' AS revision FROM scene_entity_instances WHERE entity=40").get().revision;
assert.equal((await newEntity({action:'instance_delete',id:40,expectedRevision:machineRevision,recipientTrainerId:2})).status,200);
assert.equal(sql.prepare("SELECT count(*) AS n FROM scene_entity_instances WHERE entity=40").get().n,0);
assert.equal((await call('2',machineImagePath)).status,404);
const returnedParts=(await (await call('2','trainers/me/inventory')).json()).items.filter(i=>i.name==='Fusibile'&&i.dbId!==72&&i.dbId!==73);
assert.equal(returnedParts.length,2);

assert.equal(sql.prepare("SELECT status FROM scene_entity_operations WHERE id=?").get(pendingRepair.operationId).status,'cancelled');
assert.equal((await (await call('2','trainers/me/inventory')).json()).items.find(i=>i.dbId===73).availableQuantity,2);
const lootEditorPath='admin/location-editor';
sql.prepare("INSERT INTO scene_loot_catalog(item,name,category) VALUES (91,'Fusibile','Componenti')").run();
const container=(await (await newEntity({action:'instance_create',poiId:40,newModel:{
  category:'container',config:{name:'Cassa'}
}})).json()).id;
const lootRevision=(await (await call('1',lootEditorPath)).json()).revision;
const createLoot={kind:'loot',id:null,operation:'create',expectedRevision:lootRevision,
  fields:{containerEntityId:container,locationId:2,poiId:40,itemId:91,name:'Ricambio',quantity:2}};
assert.equal((await call('2',lootEditorPath,'POST',createLoot)).status,403);
const lootRow=(await (await call('1',lootEditorPath,'POST',createLoot)).json());
assert.ok(lootRow.id>0,JSON.stringify(lootRow));
assert.equal((await call('1',lootEditorPath,'POST',createLoot)).status,409);
assert.equal((await newEntity({action:'instance_update',id:container,expectedRevision:0,poiId:null})).status,409);
const lockedLootScene=await (await call('2','locations/me')).json();
assert.ok(!lockedLootScene.loot.some(item=>item.id===lootRow.id));
assert.equal((await call('2','locations/actions','POST',{type:'collect_loot',lootId:lootRow.id,
  requestKey:crypto.randomUUID(),expectedPositionRevision:lockedLootScene.current.positionRevision})).status,403);
assert.equal((await newEntity({action:'instance_delete',id:container,expectedRevision:0})).status,200);
assert.equal((await (await call('1','admin/location-live')).json()).loot.find(row=>row.id===lootRow.id).quantity,2);

const lootScene=await (await call('2','locations/me')).json();
assert.ok(lootScene.loot.some(item=>item.id===lootRow.id));
const collect={type:'collect_loot',lootId:lootRow.id,requestKey:crypto.randomUUID(),
  expectedPositionRevision:lootScene.current.positionRevision};
const lootRequest=await (await call('2','locations/actions','POST',collect)).json();
assert.equal(lootRequest.status,'pending',JSON.stringify(lootRequest));
assert.deepEqual(await (await call('2','locations/actions','POST',collect)).json(),lootRequest);
const resolveLoot='admin/location-live/requests/'+lootRequest.requestId;
assert.equal((await (await call('1',resolveLoot,'PATCH',{decision:'approve'})).json()).status,'applied');
assert.equal((await (await call('1',resolveLoot,'PATCH',{decision:'approve'})).json()).status,'applied');
assert.ok(!(await (await call('2','locations/me')).json()).loot.some(item=>item.id===lootRow.id));
assert.deepEqual((await (await call('2','trainers/me/inventory')).json()).items.filter(item=>item.section==='BORSA'&&item.itemId===91)
  .map(item=>item.quantity),[2]);

const station=(await (await newEntity({action:'instance_create',poiId:40,newModel:{
  category:'distribution',config:{name:'Distribuzione'}
}})).json()).id;
const distribution=body=>call('1','admin/distribution','POST',{stationId:station,...body});
assert.equal((await call('2','admin/distribution','POST',{action:'inspect',stationId:station})).status,403);
const policy={action:'policy',expectedRevision:null,operations:{withdraw:'request',deposit:'disabled',purchase:'free',sell:'disabled'},acceptUnlisted:false};
assert.equal((await distribution(policy)).status,200);
assert.equal((await distribution(policy)).status,409);
assert.equal((await distribution({action:'add_row',itemId:91,stock:2,buyPrice:5,sellPrice:null,delivery:'bag'})).status,200);
const stockRow=(await (await distribution({action:'inspect'})).json()).rows[0];
assert.equal(stockRow.stock_qty,2);
const refill={action:'restock',rowId:stockRow.id,stock:7,expectedRevision:0,requestKey:crypto.randomUUID()};
assert.equal((await distribution(refill)).status,200);
assert.equal((await (await distribution(refill)).json()).duplicate,true);
assert.equal((await distribution({...refill,stock:8})).status,409);
assert.equal((await distribution({action:'edit_row',rowId:stockRow.id,expectedRevision:1,available:false,buyPrice:6,sellPrice:null,delivery:'bag'})).status,200);
assert.equal((await distribution({action:'remove_row',rowId:stockRow.id,expectedRevision:2})).status,200);
const distributionHistory=(await (await distribution({action:'inspect'})).json());
assert.equal(distributionHistory.rows.length,0);
assert.deepEqual(distributionHistory.history.map(row=>row.action),['distribution.remove_row','distribution.restock']);

const livePolicy={...policy,expectedRevision:0,operations:{...policy.operations,deposit:'free'}};
assert.equal((await distribution(livePolicy)).status,200);
assert.equal((await newEntity({action:'instance_update',id:station,expectedRevision:0,state:{power:'on',access:'free'}})).status,200);
assert.equal((await distribution({action:'add_row',itemId:91,stock:4,buyPrice:null,sellPrice:null,delivery:'bag'})).status,200);
const playerStation=body=>call('2','distribution','POST',{stationId:station,...body});
const catalog=(await (await playerStation({action:'catalog'})).json());
assert.equal(catalog.items[0].stock,4);
const withdraw={action:'submit',operation:'withdraw',rowId:catalog.items[0].id,delivery:'bag',quantity:1,expectedUnitPrice:0,requestKey:crypto.randomUUID()};
const withdrawal=(await (await playerStation(withdraw)).json());
assert.equal(withdrawal.status,'pending',JSON.stringify(withdrawal));
assert.equal((await (await playerStation(withdraw)).json()).id,withdrawal.id);
assert.equal((await distribution({action:'remove_row',rowId:catalog.items[0].id,expectedRevision:0})).status,409);
const decision={action:'resolve',decision:'approve',id:withdrawal.id};
assert.equal((await (await call('1','admin/entities/operations','POST',decision)).json()).status,'applied');
assert.equal((await (await call('1','admin/entities/operations','POST',decision)).json()).status,'applied');
const owned=(await (await playerStation({action:'owned'})).json()).owned.find(row=>row.itemId===91&&row.transferableQty===1);
const deposit={action:'submit',operation:'deposit',inventoryId:owned.inventoryId,quantity:1,expectedUnitPrice:0,requestKey:crypto.randomUUID()};
assert.equal((await (await playerStation(deposit)).json()).status,'applied');
assert.equal((await (await playerStation({action:'catalog'})).json()).items[0].stock,4);
assert.equal((await call('3','distribution','POST',{stationId:station,action:'catalog'})).status,409);

const cash=()=>sql.prepare("SELECT pokedollars FROM trainer_balances WHERE campaign='master' AND trainer=2").get().pokedollars;
sql.prepare("INSERT INTO trainer_balances VALUES ('master',2,10)").run();
assert.equal((await distribution({...livePolicy,expectedRevision:1,operations:{...livePolicy.operations,sell:'request'}})).status,200);
const tradeRow=(await (await distribution({action:'inspect'})).json()).rows[0];
assert.equal((await distribution({action:'edit_row',rowId:tradeRow.id,expectedRevision:tradeRow.revision,
  available:true,buyPrice:6,sellPrice:3,delivery:'bag'})).status,200);
const purchase={...withdraw,operation:'purchase',expectedUnitPrice:6,requestKey:crypto.randomUUID()};
assert.equal((await playerStation({...purchase,quantity:2})).status,409);
assert.equal(cash(),10);
assert.equal((await (await playerStation({...purchase,expectedUnitPrice:5})).json()).code,'DISTRIBUTION_PRICE_CHANGED');
assert.equal((await (await playerStation(purchase)).json()).status,'applied');
assert.equal((await (await playerStation(purchase)).json()).status,'applied');
assert.equal(cash(),4);
const purchased=(await (await playerStation({action:'owned'})).json()).owned.find(row=>row.itemId===91&&row.transferableQty===1);
const sale={...deposit,operation:'sell',expectedUnitPrice:3,inventoryId:purchased.inventoryId,requestKey:crypto.randomUUID()};
const saleReceipt=(await (await playerStation(sale)).json());
assert.equal(saleReceipt.status,'pending');
assert.equal(cash(),4);
const approveSale={...decision,id:saleReceipt.id};
assert.equal((await (await call('1','admin/entities/operations','POST',approveSale)).json()).status,'applied');
assert.equal((await (await call('1','admin/entities/operations','POST',approveSale)).json()).status,'applied');
assert.equal(cash(),7);
const trades=(await (await distribution({action:'inspect'})).json()).history.slice(0,2);
assert.deepEqual(trades.map(row=>row.event.moneyDelta),[3,-6]);

const newPending=(await (await playerStation({...withdraw,requestKey:crypto.randomUUID()})).json());
assert.equal(newPending.status,'pending');
sql.prepare("INSERT INTO scene_loot_catalog (item,name,category) VALUES (92,'Ricambio alternativo','Componenti')").run();
assert.equal((await distribution({action:'add_row',itemId:92,stock:null,buyPrice:1,sellPrice:null,delivery:'bag'})).status,200);
const beforeCopy=await (await distribution({action:'inspect'})).json();
const clone=(await (await newEntity({action:'instance_duplicate',id:station,expectedRevision:1,name:'Copia emporio'})).json()).id;
assert.ok(clone>0);
const copied=await (await call('1','admin/distribution','POST',{action:'inspect',stationId:clone})).json();
const stockValues=rows=>rows.map(row=>[row.item_id,row.stock_qty,row.available,row.buy_price,row.sell_price,row.delivery]);
assert.deepEqual(stockValues(copied.rows),stockValues(beforeCopy.rows));
assert.ok(copied.rows.every(row=>!beforeCopy.rows.some(old=>old.id===row.id)&&row.revision===0));
assert.equal(copied.station.operations_json,beforeCopy.station.operations_json);
assert.equal(copied.history.length,0);
assert.equal(sql.prepare("SELECT count(*) n FROM scene_entity_operations WHERE entity_id=?").get(clone).n,0);
assert.equal(sql.prepare("SELECT record->>'$.poi_id' poi FROM scene_entity_instances WHERE entity=?").get(clone).poi,null);

sql.prepare("UPDATE scene_distribution_stations SET legacy_source='mensa' WHERE entity_id=?").run(clone);
assert.equal((await newEntity({action:'instance_duplicate',id:clone,expectedRevision:0})).status,409);
assert.equal((await newEntity({action:'instance_delete',id:clone,expectedRevision:0})).status,409);
assert.equal((await newEntity({action:'instance_delete',id:station,expectedRevision:1})).status,200);
assert.equal(sql.prepare("SELECT count(*) n FROM scene_distribution_stock WHERE entity_id=?").get(station).n,0);
assert.equal(sql.prepare("SELECT count(*) n FROM scene_distribution_stations WHERE entity_id=?").get(station).n,0);
assert.equal(sql.prepare("SELECT count(*) n FROM scene_distribution_history WHERE entity_id=?").get(station).n,beforeCopy.history.length);
assert.equal((await (await playerStation({action:'receipt',requestKey:newPending.requestKey})).json()).status,'cancelled');

// Legacy name-based distribution routes are retired: they must answer with the
// documented contract (409 + code) instead of the generic 501, without side effects.
const legacyCash=cash();
for(const path of ['mensa/purchase','warehouse/withdraw']){
const legacy=await call('2',path,'POST',{itemName:'Ricambio alternativo',quantity:1});
assert.equal(legacy.status,409);
assert.equal((await legacy.json()).code,'LOCATION_SERVICE_REQUIRED');
}
assert.equal(cash(),legacyCash);

const placementScene=await (await call('1','admin/location-live')).json();
const masterPlace={type:'place',kind:'trainer',ids:[2],position:{locationId:1},pokemonMode:null,
  expectedRevision:placementScene.revision};
const sendPlace=body=>call('1','admin/location-live','POST',body);
assert.equal((await call('2','admin/location-live','POST',masterPlace)).status,403);
const setFollower={...masterPlace,kind:'pokemon',ids:[8],position:{locationId:2},pokemonMode:'follow'};
assert.equal((await sendPlace(setFollower)).status,200);
masterPlace.expectedRevision++;
sql.exec("INSERT INTO scene_battle_subjects VALUES ('master',999,'pokemon',8)");
assert.equal((await sendPlace(masterPlace)).status,409);
assert.equal((await (await call('2','locations/me')).json()).current.locationId,2);
sql.exec("DELETE FROM scene_battle_subjects WHERE battle=999");
assert.equal((await sendPlace({...masterPlace,position:{locationId:null}})).status,409);
assert.equal((await sendPlace(masterPlace)).status,200);
assert.equal((await sendPlace(masterPlace)).status,409);
const placedScene=await (await call('1','admin/location-live')).json();
assert.equal(placedScene.positions.find(p=>p.pokemon_id===8).location_id,1);
assert.equal((await (await call('2','locations/me')).json()).current.locationId,1);
sql.exec("INSERT INTO trainers VALUES ('master',4,'PNG prova','PNG',NULL,NULL,1)");
assert.equal((await sendPlace({...masterPlace,ids:[4],expectedRevision:placedScene.revision})).status,200);
const npcPosition=(await (await call('1','admin/location-live')).json()).positions.find(p=>p.trainer_id===4);
assert.ok(npcPosition?.public_key);
assert.equal(npcPosition.location_id,1);
sql.prepare("INSERT INTO location_directory VALUES ('master',3,2,?,NULL)").run(JSON.stringify({
  name:'Area oscurata',is_published:1,is_secret:1,discovery_blocked:1,parent_id:1
}));
const privatePlacement=(await (await call('1','admin/location-live')).json()).revision;
assert.equal((await sendPlace({...masterPlace,position:{locationId:3},expectedRevision:privatePlacement})).status,200);
assert.equal((await (await call('2','locations/me')).json()).current,null);
assert.equal(sql.prepare("SELECT allowed FROM scene_location_acl WHERE trainer=2 AND location=3").get(),undefined);
const directoryRevision=(await (await call('1',lootEditorPath)).json()).revision;
const newRoom={kind:'location',id:null,operation:'create',expectedRevision:directoryRevision,
  fields:{name:'Sala archivio',parentId:1,isPublished:true,isSecret:true,masterNotes:'Riservato'}};
const roomReceipt=await (await call('1',lootEditorPath,'POST',newRoom)).json();
assert.ok(roomReceipt.id>0);
assert.equal((await call('1',lootEditorPath,'POST',newRoom)).status,409);
assert.equal((await call('1',lootEditorPath,'POST',{...newRoom,id:roomReceipt.id,operation:'patch',
  expectedRevision:roomReceipt.revision,fields:{name:'Sala aggiornata'}})).status,200);
assert.ok((await (await call('1','admin/location-live')).json()).locations.some(room=>room.name==='Sala aggiornata'));
assert.ok(!(await (await call('2','locations/published')).json()).locations.some(room=>room.id===roomReceipt.id));
const directoryWrite=async body=>{
  const revision=(await (await call('1',lootEditorPath)).json()).revision;
  return call('1',lootEditorPath,'POST',{kind:'location',expectedRevision:revision,...body});
};
assert.equal((await directoryWrite({operation:'delete',id:1})).status,409);
assert.equal((await directoryWrite({operation:'patch',id:1,fields:{parentId:roomReceipt.id}})).status,409);
assert.equal((await directoryWrite({operation:'patch',id:roomReceipt.id,fields:{parentId:null}})).status,200);
assert.equal((await directoryWrite({operation:'delete',id:roomReceipt.id})).status,200);
assert.ok(!(await (await call('1','admin/location-live')).json()).locations.some(room=>room.id===roomReceipt.id));
const poiWrite=async body=>{
  const revision=(await (await call('1',lootEditorPath)).json()).revision;
  return call('1',lootEditorPath,'POST',{kind:'poi',expectedRevision:revision,...body});
};
const newPoi=await (await poiWrite({operation:'create',fields:{name:'Indicatore',locationId:1,defaultVisible:true}})).json();
assert.ok(newPoi.id>0);
assert.equal((await poiWrite({id:newPoi.id,operation:'patch',fields:{mapId:1,x:0.6,y:0.6}})).status,200);
const poiEntity=(await (await newEntity({action:'instance_create',poiId:newPoi.id,newModel:{
  category:'other',config:{name:'Controllo'}
}})).json()).id;
assert.ok(poiEntity>0);
assert.equal((await poiWrite({id:newPoi.id,operation:'patch',fields:{locationId:2,mapId:null,x:null,y:null}})).status,409);
assert.equal((await poiWrite({id:newPoi.id,operation:'delete'})).status,200);
assert.equal((await (await call('1','admin/entities')).json()).instances.find(entity=>entity.id===poiEntity).poi_id,null);
const linkWrite=async body=>{
  const revision=(await (await call('1',lootEditorPath)).json()).revision;
  return call('1',lootEditorPath,'POST',{kind:'link',expectedRevision:revision,...body});
};
const newLink=await (await linkWrite({operation:'create',fields:{name:'Varco nuovo',from:{locationId:1},to:{locationId:2}}})).json();
assert.ok(newLink.id>0);
assert.equal((await linkWrite({id:newLink.id,operation:'patch',fields:{to:{locationId:1}}})).status,400);
sql.prepare("INSERT INTO scene_move_receipts(campaign,trainer,account,request_key,fingerprint,status,link_id) VALUES ('master',2,'2','link-edit-test','test','pending',?)").run(newLink.id);
assert.equal((await linkWrite({id:newLink.id,operation:'patch',fields:{accessState:'available'}})).status,200);
assert.equal(sql.prepare("SELECT status FROM scene_move_receipts WHERE link_id=?").get(newLink.id).status,'cancelled');
assert.equal((await linkWrite({id:newLink.id,operation:'delete'})).status,409);
const unusedLink=await (await linkWrite({operation:'create',fields:{name:'Varco bozza',from:{locationId:2},to:{locationId:1}}})).json();
assert.equal((await linkWrite({id:unusedLink.id,operation:'delete'})).status,200);
const areaWrite=async body=>{
  const revision=(await (await call('1',lootEditorPath)).json()).revision;
  return call('1',lootEditorPath,'POST',{kind:'area',expectedRevision:revision,...body});
};
const square=[{x:0.1,y:0.1},{x:0.4,y:0.1},{x:0.4,y:0.4},{x:0.1,y:0.4}];
const areaFields={mapId:1,locationId:1,polygon:square,defaultVisible:false};
assert.equal((await areaWrite({operation:'create',fields:{...areaFields,polygon:[square[0],square[2],square[1],square[3]]}})).status,400);
const savedArea=(await (await areaWrite({operation:'create',fields:areaFields})).json()).id;
assert.ok(savedArea>0);
assert.equal((await areaWrite({operation:'patch',id:savedArea,fields:{defaultVisible:true}})).status,200);
assert.equal((await (await call('1','admin/location-live')).json()).areas.find(area=>area.id===savedArea).default_visible,1);
assert.equal((await areaWrite({operation:'delete',id:savedArea})).status,200);
const planForm=new FormData();
planForm.append('file',new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPoUFrQAAAESwHL3aHhAAAAAABJRU5ErkJggg==','base64')],'plan.png',{type:'image/png'}));
planForm.append('assetType','location_image');
const uploadMap=await worker.fetch(new Request('https://example.test/api/admin/upload',{method:'POST',
  headers:{Authorization:'Bearer '+'1'.repeat(64),'X-Pokelar-Campaign':'master',
    'X-Pokelar-Context-Revision':'1:1:1','Content-Length':'1024'},body:planForm}),env,{waitUntil(){}});
const planResult=await uploadMap.json();
const planAsset=planResult.asset;
assert.ok(planAsset?.id>0,JSON.stringify(planResult));
const mapWrite=async body=>{
  const revision=(await (await call('1',lootEditorPath)).json()).revision;
  return call('1',lootEditorPath,'POST',{kind:'map',expectedRevision:revision,...body});
};
const savedMap=(await (await mapWrite({operation:'create',fields:{name:'Pianta nuova',locationId:1,assetId:planAsset.id,useAsCover:true}})).json()).id;
assert.ok(savedMap>0);
assert.equal((await call('1','media/asset/'+planAsset.id)).status,200);
assert.equal((await call('2','media/asset/'+planAsset.id)).status,501);
assert.equal((await call('2','media/cover/1/'+planAsset.id)).status,200);
assert.equal((await call('2','media/cover/2/'+planAsset.id)).status,404);
const patchCover=coverAssetId=>directoryWrite({operation:'patch',id:1,fields:{coverAssetId}});
assert.equal((await patchCover(null)).status,200);
assert.equal((await call('2','media/cover/1/'+planAsset.id)).status,404);
assert.equal((await patchCover(-1)).status,400);
assert.equal((await patchCover(planAsset.id+1)).status,409);
assert.equal((await patchCover(planAsset.id)).status,200);
assert.equal((await call('2','media/cover/1/'+planAsset.id)).status,200);
assert.equal((await mapWrite({operation:'delete',id:savedMap})).status,200);
assert.equal((await call('2','media/cover/1/'+planAsset.id)).status,404);
const audioFolder='a'.repeat(32);
const audioTrack='b'.repeat(32);
sql.prepare("INSERT INTO audio_files VALUES ('master',?,'test','audio/mpeg')").run(audioTrack);
const audioBoard={mode:'manual',tracks:{[audioTrack]:{name:'Traccia',duration:100,parts:1,folderId:audioFolder}},
  folders:{[audioFolder]:{name:'Sessione',parent:''}},lists:{},pads:{},channels:{},places:{},mix:{},levels:{},battles:{}};
const saveAudio=(state,revision)=>call('1','audio/save','POST',{revision,state});
assert.equal((await saveAudio(audioBoard,0)).status,200);
assert.deepEqual((await (await call('1','audio/state')).json()).state.folders,audioBoard.folders);
const cycle={...audioBoard,folders:{[audioFolder]:{name:'Sessione',parent:audioFolder}}};
assert.equal((await saveAudio(cycle,1)).status,400);
assert.equal((await saveAudio({...audioBoard,folders:{}},1)).status,400);
assert.equal(Object.hasOwn(await (await call('2','audio/state')).json(),'state'),false);
{
  sql.exec('SAVEPOINT audioMissing');
  const missing='c'.repeat(32), fresh='d'.repeat(32);
  const old=structuredClone(audioBoard);
  old.tracks[missing]={name:'Importata',parts:8,duration:900,volume:65,folderId:audioFolder};
  old.lists.mix={name:'Lista',items:[missing,audioTrack],loop:true};
  old.places[1]={music:missing};
  old.pads.pad={name:'Pad',source:missing};
  old.battles[1]={victory:missing};
  old.channels.music={target:'all',ids:[],source:'mix',start:Date.now(),loop:true};
  sql.prepare("UPDATE soundboards SET config=? WHERE campaign='master'").run(JSON.stringify(old));
  const master=await (await call('1','audio/state')).json();
  assert.deepEqual(master.missingTracks,[missing]);
  const player=await (await call('2','audio/state')).json();
  assert.equal(player.missingTracks,undefined);
  assert.equal(player.play.music.id,audioTrack);
  const added={id:fresh,track:{duration:500,parts:1,name:'Nuova'}};
  const next=structuredClone(old);
  next.tracks[fresh]=added.track;
  assert.equal((await saveAudio(next,1)).status,409);
  sql.prepare("INSERT INTO audio_files VALUES ('master',?,'new','audio/mpeg')").run(fresh);
  assert.equal((await saveAudio(next,1)).status,200);
  assert.equal((await saveAudio(next,1)).status,409);
  assert.deepEqual((await (await call('1','audio/state')).json()).state.lists,old.lists);
  const replacement={id:'e'.repeat(32),track:added.track};
  sql.prepare("INSERT INTO audio_files VALUES ('master',?,'replacement','audio/mpeg')").run(replacement.id);
  relinkAudioTrack(next,missing,replacement);
  assert.equal((await saveAudio(next,2)).status,200);
  const reloaded=await (await call('1','audio/state')).json();
  assert.deepEqual(reloaded.missingTracks,[]);
  assert.deepEqual(reloaded.state.lists.mix.items,[replacement.id,audioTrack]);
  assert.equal(reloaded.state.places[1].music,replacement.id);
  assert.equal(reloaded.state.pads.pad.source,replacement.id);
  assert.equal(reloaded.state.battles[1].victory,replacement.id);
  assert.deepEqual(reloaded.state.tracks[replacement.id],{...old.tracks[missing],duration:500,parts:1});
  sql.exec('ROLLBACK TO audioMissing; RELEASE audioMissing');
}
// A Foraging grant exposes the resource catalogue and its cover, not the room.
sql.prepare("INSERT INTO location_directory VALUES ('master',1001,99,?,NULL)").run(JSON.stringify({
  name:'Archivio riservato',public_name:'Zona raccolta',is_published:0,is_secret:1,cover_asset_id:1001
}));
sql.exec("INSERT INTO scene_map_assets VALUES ('master',1001,'cover-object','image/png')");
sql.prepare("INSERT INTO activity_resources VALUES ('master',1001,'forest',8,6,1,3,'{}',?)")
  .run(JSON.stringify({collection:[{slug:'leaf',name:'Foglia'}]}));
sql.exec(`INSERT INTO activity_windows
  SELECT campaign,CAST(hour/24 AS INTEGER),1,4 FROM campaign_clock WHERE campaign='master';
  INSERT INTO activity_budgets
  SELECT campaign,3,CAST(hour/24 AS INTEGER),1,8,2,7 FROM campaign_clock WHERE campaign='master';`);
const forage=await (await call('3','activities/cf')).json();
assert.equal(forage.readOnly,false,JSON.stringify(forage));
assert.equal(forage.day.trainerId,3);
assert.equal(forage.day.available,true);
assert.equal(forage.day.budget.remainingUT,6);
assert.equal(forage.day.budget.revision,'7');
const activityDay=await (await call('1','admin/activities/day')).json();
assert.equal(activityDay.writable,true);
assert.equal(activityDay.trainers.find(row=>row.trainerId===3)?.budget.spentUT,2);
assert.equal((await call('2','admin/activities/day')).status,403);
const windowUpdate={day:activityDay.day,enabled:false,expectedRevision:'4'};
assert.equal((await call('3','admin/activities/window','PUT',windowUpdate)).status,403);
assert.equal((await call('1','admin/activities/window','PUT',windowUpdate)).status,200);
assert.equal((await call('1','admin/activities/window','PUT',windowUpdate)).status,409);
const budgetUpdate={day:activityDay.day,trainerId:3,totalBudgetUT:1,enabled:true,expectedRevision:'7'};
assert.equal((await call('1','admin/activities/budgets','PUT',budgetUpdate)).status,409);
assert.equal((await call('1','admin/activities/budgets','PUT',{...budgetUpdate,totalBudgetUT:4})).status,200);
const personalDay=await (await call('3','activities/day')).json();
assert.equal(personalDay.available,false);
assert.equal(personalDay.budget.remainingUT,2);

assert.equal(forage.foragingLocations.find(row=>row.locationId===1001)?.name,'Zona raccolta');
assert.equal((await call('1','activities/cf')).status,403);
assert.equal((await call('3','activities/cf/cover/1001/1001')).status,200);
assert.equal((await call('3','media/cover/1001/1001')).status,404);
sql.exec("UPDATE activity_resources SET enabled=0 WHERE campaign='master' AND location=1001");
assert.equal((await call('3','activities/cf/cover/1001/1001')).status,404);
const forageAdmin=await (await call('1','admin/activities/cf')).json();
const profile=forageAdmin.biomes.forest.collection;
const config={locationId:1001,biome:'forest',activities:{collection:{profile,enabledRare:[],excluded:[]}},
  capacity:8,enabled:true,restock:false,expectedRevision:'3'};
const saveForage=body=>call('1','admin/activities/cf/resources','PUT',body);
assert.equal((await call('3','admin/activities/cf')).status,403);
assert.equal((await saveForage(config)).status,409);
for(const [index,material] of forageAdmin.foragingProfiles[profile].filter(row=>!row.rareFamilies.length).entries()){
  sql.prepare("INSERT INTO scene_loot_catalog VALUES (?,?,NULL,NULL)").run(2000+index,material.name);
  sql.prepare("INSERT INTO activity_materials VALUES ('master',?,?)").run(material.slug,2000+index);
}
assert.equal((await saveForage(config)).status,200);
assert.equal((await saveForage(config)).status,409);
assert.equal((await saveForage({...config,capacity:16,expectedRevision:'4'})).status,409);
assert.equal((await saveForage({...config,capacity:16,expectedRevision:'4',restock:true})).status,200);
const changedForage=await (await call('3','activities/cf')).json();
assert.equal(changedForage.foragingLocations.find(row=>row.locationId===1001)?.remaining,16);
sql.prepare("INSERT INTO scene_trainer_roll_profiles VALUES ('master',3,?)")
  .run(JSON.stringify({stats:{insight:4},skills:{nature:2}}));
assert.equal((await call('1','admin/activities/window','PUT',{day:activityDay.day,enabled:true,expectedRevision:'5'})).status,200);
const targeted=changedForage.foragingLocations.find(row=>row.locationId===1001).materials.collection[0].slug;
const previewCommand={day:activityDay.day,windowRevision:'6',budgetRevision:'8',positionRevision:0,mode:'digital',
  locationId:1001,activity:'collection',resourceRevision:'5',ut:2,target:targeted};
const previewForage=command=>call('3','activities/cf/preview','POST',{kind:'foraging',command});
const previewResult=await (await previewForage(previewCommand)).json();
assert.equal(previewResult.pool,7,JSON.stringify(previewResult));
assert.ok(previewResult.targetMinimum>=1);
assert.match(previewResult.token,/^[a-f0-9]{64}$/);
assert.equal((await previewForage({...previewCommand,resourceRevision:'4'})).status,409);
assert.equal((await previewForage({...previewCommand,ut:1})).status,400);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='master' AND trainer=3 AND day=?").get(activityDay.day).spent,2);
assert.equal(sql.prepare("SELECT remaining FROM activity_resources WHERE campaign='master' AND location=1001").get().remaining,16);
const foragingKey='foraging-smoke-test-0001';
const resolveBody={kind:'foraging',command:previewCommand,requestKey:foragingKey,token:previewResult.token};
const resolvedForaging=await (await call('3','activities/cf/resolve','POST',resolveBody)).json();
assert.equal(resolvedForaging.requestKey,foragingKey,JSON.stringify(resolvedForaging));
assert.equal(resolvedForaging.result.roll.dice.length,7);
assert.equal(resolvedForaging.costUT,2);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='master' AND trainer=3 AND day=?").get(activityDay.day).spent,4);
assert.equal(sql.prepare("SELECT remaining FROM activity_resources WHERE campaign='master' AND location=1001").get().remaining,14);
assert.deepEqual(await (await call('3','activities/cf/resolve','POST',resolveBody)).json(),resolvedForaging);
assert.deepEqual(await (await call('3','activities/cf/receipt/'+foragingKey)).json(),resolvedForaging);
assert.equal((await call('2','activities/cf/receipt/'+foragingKey)).status,404);
const legacyHistory=sql.prepare("INSERT INTO legacy_activity_history VALUES ('master',?,3,0,'crafting','succeeded',0,NULL,1,0,NULL)");
const legacyParticipant=sql.prepare("INSERT INTO legacy_activity_participants VALUES ('master',? ,?,?,?,?)");
for(let id=1;id<=21;id++){
  legacyHistory.run(id);
  legacyParticipant.run(id,3,'PG3','principal',2);
}
legacyParticipant.run(21,2,'PG2','helper',1);
const mainHistory=await (await call('1','admin/activities/history')).json();
assert.equal(mainHistory.rows.length,20);
assert.equal(mainHistory.rows[0].kind,'foraging');
assert.equal(mainHistory.rows[1].costUT,3);
assert.equal(mainHistory.rows[0].requestKey,undefined);
assert.equal((await (await call('1','admin/activities/history/'+mainHistory.nextBefore)).json()).rows.length,2);
const helperHistory=await (await call('2','activities/history')).json();
assert.equal(helperHistory.rows.length,1);
assert.equal(helperHistory.rows[0].costUT,1);
assert.equal(helperHistory.rows[0].wp,undefined);
assert.equal((await call('2','admin/activities/history')).status,403);
assert.equal((await call('2','activities/history/99999999999999999999')).status,400);

assert.equal((await call('3','activities/cf/resolve','POST',{...resolveBody,token:'a'.repeat(64)})).status,409);
const resolvedQuantity=resolvedForaging.result.outputs[targeted]??0;
const targetedItem=sql.prepare("SELECT item FROM activity_materials WHERE campaign='master' AND slug=?").get(targeted).item;
assert.equal(JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=3").get().items)
  .filter(item=>item.itemId===targetedItem).reduce((sum,item)=>sum+item.quantity,0),resolvedQuantity);
sql.exec(`UPDATE activity_budgets SET budget=8,revision=revision+1 WHERE campaign='master' AND trainer=3;
  UPDATE roster SET revision=revision+1,state=json_set(state,'$.pokemon',
    json('[{"values":{"dbId":77,"name":"Supporto","hpCurrent":2,"isReserve":false}}]'))
    WHERE campaign='master' AND trainer=3;`);
const reviewCommand={...previewCommand,budgetRevision:'10',resourceRevision:'6',mode:'successes',evidence:6,
  support:{pokemonId:77,mode:'die'}};
assert.notEqual((await previewForage(reviewCommand)).status,200);
const requestReview=await (await call('3','activities/cf/request-review','POST',{
  kind:'foraging',command:reviewCommand,requestKey:'review-foraging-smoke-01'
})).json();
assert.equal(requestReview.status,'pending',JSON.stringify(requestReview));
const foragingDecision={id:requestReview.id,revision:'1',approve:true,note:'Supporto e prova verificati'};
assert.equal((await call('2','admin/activities/cf/decide-review','POST',foragingDecision)).status,403);
const decisionResponse=await call('1','admin/activities/cf/decide-review','POST',foragingDecision);
assert.equal(decisionResponse.status,200,await decisionResponse.text());
const reviewList=await (await call('3','activities/cf/reviews')).json();
assert.equal(reviewList.reviews[0].pokemonName,'Supporto');
const approvedCommand=reviewList.reviews[0].command;
assert.equal((await call('2','activities/cf/preview','POST',{kind:'foraging',command:approvedCommand})).status,404);
const approvedPreview=await (await previewForage(approvedCommand)).json();
assert.equal(approvedPreview.pool,8,JSON.stringify(approvedPreview));
assert.equal((await previewForage({...approvedCommand,evidence:5})).status,409);
const reviewResolve={kind:'foraging',command:approvedCommand,token:approvedPreview.token,requestKey:'approved-foraging-smoke-01'};
const reviewedReceipt=await (await call('3','activities/cf/resolve','POST',reviewResolve)).json();
assert.equal(reviewedReceipt.result?.roll.successes,6,JSON.stringify(reviewedReceipt));
assert.equal(reviewedReceipt.result.roll.dice,null);
assert.equal((await (await call('3','activities/cf/reviews')).json()).reviews[0].status,'used');
assert.equal((await call('3','activities/cf/resolve','POST',{...reviewResolve,requestKey:'approved-foraging-smoke-02'})).status,409);
sql.prepare("INSERT INTO location_directory VALUES ('master',1002,100,?,NULL)").run(JSON.stringify({
  name:'Punto di ritrovo',is_published:1,is_secret:0,discovery_blocked:0
}));
for(const trainer of [2,3]){
  sql.prepare("INSERT INTO scene_positions VALUES ('master',?,1002,1,NULL) ON CONFLICT(campaign,trainer) DO UPDATE SET location=1002,revision=revision+1").run(trainer);
  sql.prepare(`INSERT INTO activity_budgets VALUES ('master',?,?,1,10,0,1)
    ON CONFLICT(campaign,trainer,day) DO UPDATE SET budget=10,revision=revision+1`).run(trainer,activityDay.day);
}
const coopCommand={...previewCommand,budgetRevision:'12',resourceRevision:'7',target:null,ut:1};
const coopPreview=await (await previewForage(coopCommand)).json();
assert.ok(coopPreview.token,JSON.stringify(coopPreview));
const candidates=await (await call('3','activities/cf/collaboration')).json();
assert.ok(candidates.candidates.some(row=>row.id===2));
const inviteBody={kind:'foraging',command:coopCommand,token:coopPreview.token,helperId:2,requestKey:'cooperative-invite-smoke'};
const invitation=await (await call('3','activities/cf/invite','POST',inviteBody)).json();
assert.equal(invitation.status,'pending',JSON.stringify(invitation));
const runInvite={id:invitation.id,requestKey:'cooperative-execute-smoke'};
assert.equal((await call('3','activities/cf/execute-invite','POST',runInvite)).status,409);
assert.equal((await call('3','activities/cf/decide-invite','POST',{id:invitation.id,accept:true})).status,404);
const accepted=await (await call('2','activities/cf/decide-invite','POST',{id:invitation.id,accept:true})).json();
assert.equal(accepted.status,'accepted',JSON.stringify(accepted));
assert.equal((await call('2','activities/cf/execute-invite','POST',runInvite)).status,404);
const coopReceipt=await (await call('3','activities/cf/execute-invite','POST',runInvite)).json();
assert.equal(coopReceipt.result?.helperBonus,1,JSON.stringify(coopReceipt));
assert.equal(coopReceipt.result.roll.dice.length,coopPreview.pool+1);
assert.deepEqual(await (await call('3','activities/cf/execute-invite','POST',runInvite)).json(),coopReceipt);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='master' AND trainer=2 AND day=?").get(activityDay.day).spent,1);
const helperLive=await (await call('2','activities/history')).json();
assert.equal(helperLive.rows[0].costUT,1);
assert.equal(helperLive.rows[0].participants[0].role,'helper');
assert.equal((await (await call('1','admin/activities/history')).json()).rows[0].costUT,2);
assert.equal((await (await call('2','activities/invites')).json()).rows[0].status,'used');
const materialsAdmin=await (await call('1','admin/activities/cf')).json();
const [proposal,collision]=materialsAdmin.references.rows.filter(row=>row.status==='proposed_missing');
const publishMaterials=(slugs,createMissing=true)=>call('1','admin/activities/cf/materials','PUT',{slugs,createMissing});
sql.prepare("INSERT INTO activity_material_candidates VALUES (?,NULL,'collision')").run(collision.slug);
assert.equal((await publishMaterials([proposal.slug,collision.slug])).status,409);
assert.equal(sql.prepare('SELECT item FROM activity_material_candidates WHERE slug=?').get(proposal.slug),undefined);
assert.equal((await publishMaterials([proposal.slug],false)).status,409);
const provisioned=await (await publishMaterials([proposal.slug])).json();
assert.ok(provisioned.bindings?.[proposal.slug]);
assert.deepEqual((await (await publishMaterials([proposal.slug])).json()).bindings,provisioned.bindings);
const masterRecipes=await (await call('1','admin/activities/cf/recipes')).json();
assert.equal(masterRecipes.editable,true);
assert.ok(masterRecipes.recipes.length>20);
assert.equal((await call('3','admin/activities/cf/recipes')).status,403);
const baseRecipe=masterRecipes.recipes.find(recipe=>recipe.visibility==='normal');
const hiddenRecipe=masterRecipes.recipes.find(recipe=>recipe.recipe_id!==baseRecipe.recipe_id);
const saveRecipeFixture=sql.prepare("INSERT INTO crafting_recipe_edits VALUES ('master',?,2,?)");
saveRecipeFixture.run(baseRecipe.recipe_id,JSON.stringify({...baseRecipe,name:'Ricetta aggiornata'}));
saveRecipeFixture.run(hiddenRecipe.recipe_id,JSON.stringify({...hiddenRecipe,visibility:'hidden',notes:'Note Master'}));
const playerRecipes=await (await call('3','activities/cf')).json();
assert.equal(playerRecipes.recipes.find(recipe=>recipe.id===baseRecipe.recipe_id)?.name,'Ricetta aggiornata');
assert.ok(playerRecipes.craftingPresentation.recipes[baseRecipe.recipe_id]);
assert.ok(!playerRecipes.recipes.some(recipe=>recipe.id===hiddenRecipe.recipe_id));
assert.ok(!playerRecipes.craftingPresentation.recipes[hiddenRecipe.recipe_id]);
assert.ok(!JSON.stringify(playerRecipes).includes('Note Master'));
const recipeInput={recipeId:baseRecipe.recipe_id,expectedRevision:'2',name:'Ricetta dalla Regia',notes:'',
  timeUT:2,visibility:'normal',stationLevel:baseRecipe.station.min_level,formula:null};
assert.equal((await call('3','admin/activities/cf/recipes','PUT',recipeInput)).status,403);
assert.equal((await call('1','admin/activities/cf/recipes','PUT',recipeInput)).status,200);
assert.equal((await call('1','admin/activities/cf/recipes','PUT',recipeInput)).status,409);
for(const [id,slug,name] of [[9080,'materiale-prova-ricetta','Materiale prova'],[9081,'risultato-prova-ricetta','Risultato prova']]){
  sql.prepare("INSERT INTO scene_loot_catalog VALUES (?,?, 'Materiali',NULL)").run(id,name);
  sql.prepare("INSERT INTO crafting_item_refs VALUES (?,?, '',NULL)").run(id,slug);
}
const recipeFormula={specialization:'crafts',attribute:'dexterity',skill:'crafts',module:null,bonus:0,difficulty:2,cooling:false,
  ingredients:[{slug:'materiale-prova-ricetta',quantity:1}],
  tiers:[{successes:2,outputs:[{slug:'risultato-prova-ricetta',quantity:1}]}],
  loss:{mode:'none'},criticalLoss:{mode:'all_inputs'}};
const customInput={...recipeInput,recipeId:null,expectedRevision:null,stationLevel:0,formula:recipeFormula};
const automaticFixture={recipe_id:'CHECK',difficulty:2,is_recycling:false,roll_policy:{mode:'automatic',automatic_outcome_threshold:2},
  outcomes:[{min_successes:0,outputs:[]},{min_successes:2,outputs:[{slug:'result',quantity:1}]}],
  consume_on_failure:{mode:'none'},consume_on_critical_failure:{mode:'all_inputs'}};
const automaticResult=craftingOutcome(automaticFixture,{input:2},null,false);
assert.deepEqual(automaticResult.outputs,{result:1});
assert.deepEqual(automaticResult.consumed,{input:2});
const criticalFixture={...automaticFixture,difficulty:3};
const criticalResult=craftingOutcome(criticalFixture,{input:2},0,false);
assert.equal(criticalResult.critical,true);
assert.deepEqual(criticalResult.outputs,{});
assert.deepEqual(criticalResult.consumed,{input:2});
const recycleResult=craftingOutcome({...automaticFixture,is_recycling:true}, {input:2},0,false);
assert.deepEqual(recycleResult.consumed,{input:2});
const customRecipe=await (await call('1','admin/activities/cf/recipes','PUT',customInput)).json();
assert.match(customRecipe.recipeId??'',/^CUS-/,JSON.stringify(customRecipe));
sql.exec(`UPDATE scene_trainer_roll_profiles SET profile=json_set(profile,'$.stats.dexterity',4,'$.skills.crafts',2)
  WHERE campaign='master' AND trainer=3;
  UPDATE bags SET items=json_insert(items,'$[#]',json('{"dbId":9080,"id":"db-inv-9080","itemId":9080,"name":"Materiale prova",
    "quantity":1,"section":"BORSA","slotIndex":99,"availableQuantity":1,"equippedTo":[],"isStackable":true,
    "units":[],"usedCount":0,"maxUses":null}')) WHERE campaign='master' AND trainer=3;`);
const craftContext=await (await call('3','activities/cf')).json();
const craftCommand={recipeId:customRecipe.recipeId,day:craftContext.day.day,windowRevision:craftContext.day.window.revision,
  budgetRevision:craftContext.day.budget.revision,positionRevision:craftContext.current.positionRevision,
  mode:'digital',module:null,station:null,groups:{},pushFate:false};
const previewCraft=command=>call('3','activities/cf/preview','POST',{kind:'crafting',command});
const craftPreview=await (await previewCraft(craftCommand)).json();
assert.equal(craftPreview.pool,6,JSON.stringify(craftPreview));
assert.equal(craftPreview.costUT,2);
assert.deepEqual(craftPreview.inputs,{'materiale-prova-ricetta':1});
assert.match(craftPreview.token,/^[a-f0-9]{64}$/);
assert.equal((await previewCraft({...craftCommand,positionRevision:0})).status,409);
assert.equal((await previewCraft({...craftCommand,groups:{0:{'materiale-prova-ricetta':1}}})).status,400);
assert.equal((await previewCraft({...craftCommand,recipeId:hiddenRecipe.recipe_id})).status,404);
assert.equal((await (await call('3','activities/day')).json()).budget.revision,craftContext.day.budget.revision);
const craftResolveBody={kind:'crafting',command:craftCommand,token:craftPreview.token,requestKey:'crafting-resolve-smoke'};
const craftReceipt=await (await call('3','activities/cf/resolve','POST',craftResolveBody)).json();
assert.equal(craftReceipt.kind,'crafting',JSON.stringify(craftReceipt));
assert.equal(craftReceipt.costUT,2);
const craftingHistoryResponse=await (await call('3','activities/history')).json();
assert.equal(craftingHistoryResponse.rows?.[0]?.kind,'crafting',JSON.stringify(craftingHistoryResponse));
assert.deepEqual(await (await call('3','activities/cf/resolve','POST',craftResolveBody)).json(),craftReceipt);
assert.deepEqual(await (await call('3','activities/cf/receipt/'+craftResolveBody.requestKey)).json(),craftReceipt);
assert.equal((await call('2','activities/cf/receipt/'+craftResolveBody.requestKey)).status,404);
assert.equal(Number((await (await call('3','activities/day')).json()).budget.revision),Number(craftContext.day.budget.revision)+1);


assert.equal((await call('1','admin/activities/cf/recipes','PUT',{...customInput,
  formula:{...recipeFormula,loss:{mode:'specified',items:[{slug:'materiale-prova-ricetta',quantity:2}]}}})).status,400);
const stationPoi=JSON.parse(sql.prepare("SELECT data FROM scene_master_state WHERE campaign='master'").get().data).pois[0].id;
const entityStation={id:10001,category:'other',poi_id:stationPoi,revision:1,state:{integrity:'intact'}};
sql.prepare("INSERT INTO scene_entity_instances VALUES ('master',?,?)").run(entityStation.id,JSON.stringify(entityStation));
const stationInput={entityId:entityStation.id,specialization:'crafts',level:2,capabilities:['cooling'],enabled:true,expectedRevision:null};
assert.equal((await call('1','admin/activities/cf/station','PUT',stationInput)).status,200);
assert.equal((await call('1','admin/activities/cf/station','PUT',stationInput)).status,409);
assert.equal((await call('1','admin/activities/cf/station','PUT',{...stationInput,expectedRevision:'1',level:3})).status,200);

// Modulo 6A: CAMERA (D1 + R2 privato + ricevuta idempotente ARCHIVE)
const tinyPng=new Uint8Array([
  0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0x00,0x00,0x00,0x0d,0x49,0x48,0x44,0x52,
  0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x01,0x08,0x06,0x00,0x00,0x00,0x1f,0x15,0xc4,
  0x89,0x00,0x00,0x00,0x0a,0x49,0x44,0x41,0x54,0x78,0x9c,0x63,0x00,0x01,0x00,0x00,
  0x05,0x00,0x01,0x0d,0x0a,0x2d,0xb4,0x00,0x00,0x00,0x00,0x49,0x45,0x4e,0x44,0xae,
  0x42,0x60,0x82
]);
const prevMediaGet=env.MEDIA.get;
env.MEDIA.get=key=>{
  if(key==='pokelar/camera/room-8801'){
    return {body:tinyPng,size:tinyPng.byteLength,arrayBuffer:async()=>tinyPng.buffer.slice(0)};
  }
  return prevMediaGet(key);
};
assert.equal((await call('1','camera/current')).status,403);
const camLoc=8801,camAsset=88011;
sql.prepare("INSERT INTO location_directory VALUES ('master',?,90,?,NULL)").run(
  camLoc,JSON.stringify({id:camLoc,name:'Stanza Camera',public_name:'Stanza Camera',is_published:1,is_secret:0,discovery_blocked:0})
);
sql.prepare("INSERT INTO camera_location_assets VALUES ('master',?,?, 'pokelar/camera/room-8801','image/png','camera.png',?)")
  .run(camLoc,camAsset,tinyPng.byteLength);
sql.prepare("UPDATE scene_positions SET location=? WHERE campaign='master' AND trainer=2").run(camLoc);
sql.prepare("INSERT OR REPLACE INTO module_defs VALUES ('master','CAMERA',?)").run(
  JSON.stringify({moduleId:'CAMERA',displayName:'CAMERA',isEnabled:true,isSecret:false,sortOrder:1})
);
sql.prepare("INSERT OR REPLACE INTO module_defs VALUES ('master','TRACE',?)").run(
  JSON.stringify({moduleId:'TRACE',displayName:'TRACE',isEnabled:true,isSecret:false,sortOrder:2})
);
sql.prepare("INSERT OR REPLACE INTO module_defs VALUES ('master','DEX',?)").run(
  JSON.stringify({moduleId:'DEX',displayName:'DEX',isEnabled:true,isSecret:false,sortOrder:3})
);
sql.prepare("INSERT OR REPLACE INTO module_defs VALUES ('master','RADAR',?)").run(
  JSON.stringify({moduleId:'RADAR',displayName:'RADAR',isEnabled:true,isSecret:false,sortOrder:4})
);
sql.prepare("INSERT OR REPLACE INTO module_defs VALUES ('master','MED',?)").run(
  JSON.stringify({moduleId:'MED',displayName:'MED',isEnabled:true,isSecret:false,sortOrder:5})
);
const camMods=[
  {id:601,moduleId:'CAMERA',name:'CAMERA',level:1,enabled:true,equippedSlot:1},
  {id:602,moduleId:'TRACE',name:'TRACE',level:1,enabled:true,equippedSlot:2},
  {id:603,moduleId:'DEX',name:'DEX',level:2,enabled:true,equippedSlot:3}
];
const trainer2State=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify({...trainer2State,modules:camMods}));
sql.prepare("UPDATE trainers SET powered=1 WHERE campaign='master' AND id=2").run();
assert.equal((await (await call('3','camera/current')).json()).image,null);
const camCurrent=await (await call('2','camera/current')).json();
assert.equal(camCurrent.image?.assetId,camAsset);
assert.equal(camCurrent.image?.locationId,camLoc);
assert.equal(camCurrent.image?.path,'/api/media/camera/'+camAsset);
const camImgRes=await call('2','media/camera/'+camAsset);
assert.equal(camImgRes.status,200);
assert.equal(camImgRes.headers.get('content-type'),'image/png');
assert.equal(camImgRes.headers.get('cache-control'),'private, no-store');
assert.equal((await call('3','media/camera/'+camAsset)).status,404);
// Impedisce esposizione se lo stesso asset è registrato come mappa originale
sql.prepare("INSERT INTO scene_maps VALUES ('master',88999,?,?,?)").run(camLoc,camAsset,'{}');
assert.equal((await (await call('2','camera/current')).json()).image,null);
assert.equal((await call('2','media/camera/'+camAsset)).status,404);
sql.prepare("DELETE FROM scene_maps WHERE campaign='master' AND map=88999").run();
// Acquisizione idempotente in ARCHIVE
const camKey='camera_capture_key_0001';
assert.equal((await call('2','camera/current','POST',{locationId:camLoc,assetId:camAsset,requestKey:'short'})).status,400);
assert.equal((await call('2','camera/current','POST',{locationId:camLoc,assetId:camAsset,requestKey:camKey,extra:1})).status,400);
const eventsBeforeCam=events.length;
const camCap1=await (await call('2','camera/current','POST',{locationId:camLoc,assetId:camAsset,requestKey:camKey})).json();
assert.ok(Number.isInteger(camCap1.documentId));
assert.equal(events.length,eventsBeforeCam+1);
const camCap2=await (await call('2','camera/current','POST',{locationId:camLoc,assetId:camAsset,requestKey:camKey})).json();
assert.equal(camCap2.documentId,camCap1.documentId);
assert.equal((await call('2','camera/current','POST',{locationId:camLoc+1,assetId:camAsset,requestKey:camKey})).status,409);

// Modulo 6B: Sinergie Moduli
assert.equal((await call('2','admin/synergies/settings')).status,403);
assert.equal((await call('1','admin/synergies/DEX+MAP/settings','PUT',{description:'no',enabled:true})).status,404);
const synDash=await (await call('2','synergies')).json();
assert.equal(synDash.ready,true);
assert.deepEqual(synDash.available.map(s=>s.id),['CAMERA+TRACE']);
const synReqKey='synergy_req_0001';
const synReq=await (await call('2','synergies/request','POST',{
  synergyId:'CAMERA+TRACE',target:'Impronta sul muro',intention:'Analizzare origine',
  imageDocumentId:camCap1.documentId,requestKey:synReqKey
})).json();
assert.ok(Number.isInteger(synReq.id));
// Replay identico e deduplica open_key
assert.equal((await (await call('2','synergies/request','POST',{
  synergyId:'CAMERA+TRACE',target:'Impronta sul muro',intention:'Analizzare origine',
  imageDocumentId:camCap1.documentId,requestKey:synReqKey
})).json()).id,synReq.id);
assert.equal((await (await call('2','synergies/request','POST',{
  synergyId:'CAMERA+TRACE',target:'Impronta sul muro',intention:'Analizzare origine',
  imageDocumentId:camCap1.documentId,requestKey:'synergy_req_0002'
})).json()).id,synReq.id);
assert.equal((await call('2','synergies/request','POST',{
  synergyId:'DEX+MED',target:'Altro',intention:'Conflitto',requestKey:synReqKey
})).status,409);
// Flusso authorize -> roll -> publish -> archive
assert.equal((await call('1',`admin/synergies/operations/${synReq.id}/authorize`,'POST',{
  formula:'INT + TRACE',dice:5,difficulty:2,modifiers:''
})).status,200);
assert.equal((await call('2',`synergies/operations/${synReq.id}/roll`,'POST',{})).status,200);
assert.equal((await call('1',`admin/synergies/operations/${synReq.id}/publish`,'POST',{
  result:{title:'Evidenza analizzata',description:'Tracce compatibili.',fields:{trace:'Zampa'}}
})).status,200);
const eventsBeforeSynArch=events.length;
assert.equal((await call('2',`synergies/operations/${synReq.id}/archive`,'POST',{})).status,200);
assert.equal(events.length,eventsBeforeSynArch+1);
const synAfterArch=await (await call('2','synergies')).json();
assert.ok(synAfterArch.operations.find(o=>o.id===synReq.id)?.archiveDocumentId);
// Disabilitazione sinergia Master blocca nuove richieste
assert.equal((await call('1','admin/synergies/TRACE+CAMERA/settings','PUT',{description:'Spenta',enabled:false})).status,200);
assert.equal((await call('2','synergies/request','POST',{
  synergyId:'CAMERA+TRACE',target:'Nuova',intention:'Test disabilitata',requestKey:'synergy_req_0003'
})).status,409);
// CRUD risposte sinergie Master
assert.equal((await call('1','admin/synergies/CAMERA+TRACE/responses','POST',{
  successes:2,successLabel:'2 Successi',title:'Rilevazione base',description:'Dettaglio',isSecret:false,isActive:true
})).status,200);
assert.equal((await call('1','admin/synergies/CAMERA+TRACE/responses','POST',{
  successes:2,successLabel:'Duplicata',title:'Errore',description:'',isSecret:false,isActive:true
})).status,409);
const synResponses=await (await call('1','admin/synergies/CAMERA+TRACE/responses')).json();
assert.equal(synResponses.responses.length,1);
assert.equal((await call('1',`admin/synergies/CAMERA+TRACE/responses/${synResponses.responses[0].id}`,'DELETE')).status,200);
// DEX+RADAR detection Master -> ack giocatore
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify({
  ...trainer2State,
  modules:[
    {id:603,moduleId:'DEX',name:'DEX',level:2,enabled:true,equippedSlot:1},
    {id:604,moduleId:'RADAR',name:'RADAR',level:2,enabled:true,equippedSlot:2}
  ]
}));
const detRes=await (await call('1','admin/synergies/detection','POST',{
  trainerId:2,requestKey:'detection_req_0001',
  result:{title:'Eco RADAR',description:'Rilevazione.',fields:{detection:'identified',species:'Pikachu',presences:1}}
})).json();
assert.ok(Number.isInteger(detRes.id));
assert.equal((await call('2',`synergies/operations/${detRes.id}/ack`,'POST',{})).status,200);
assert.equal((await (await call('2','synergies')).json()).detection?.acknowledged,true);
assert.equal((await call('2','synergies/dex-scans')).status,200);

// Modulo 7A-7E: Combattimenti (core, azioni 7C, regole 7D, hook mosse 7E)
assert.equal(typeModifier('fire','grass'),1);
assert.equal(typeModifier('fire','grass/bug'),2);
assert.equal(typeModifier('fire','water'),-1);
assert.equal(typeModifier('electric','ground'),null);
assert.equal(typeModifier('water','grass/fire'),0);
assert.equal(damageAfterType(3,2),5);
assert.equal(damageAfterType(4,null),0);
assert.equal(computeDamageWithWeather({
  rawSuccesses:4,attackType:'electric',defenderTypes:'flying',damaging:true,defense:1,weather:'vento-misterioso',terrain:null
}).typeMod,0);
assert.equal(computeDamageWithWeather({
  rawSuccesses:4,attackType:'fire',defenderTypes:'normal',damaging:true,defense:1,weather:'sole-cocente',terrain:null
}).weatherMod,1);
assert.equal(computeDamageWithWeather({
  rawSuccesses:4,attackType:'dragon',defenderTypes:'normal',damaging:true,defense:1,weather:null,terrain:'terrain-fairy'
}).damage,3);
const abilityDamage={rawSuccesses:4,attackType:'ground',defenderTypes:'normal',damaging:true,defense:0,weather:null,terrain:null,hostile:true};
assert.equal(computeDamageWithWeather({...abilityDamage,defenderAbilities:['levitate']}).damage,0);
assert.ok(computeDamageWithWeather({...abilityDamage,defenderAbilities:['levitate'],attackerAbilities:['mold-breaker']}).damage>0);
assert.equal(computeDamageWithWeather({...abilityDamage,defenderAbilities:['wonder-guard']}).damage,0);
assert.ok(computeDamageWithWeather({...abilityDamage,defenderTypes:'electric',defenderAbilities:['wonder-guard']}).damage>0);
assert.equal(computeDamageWithWeather({...abilityDamage,hostile:false,allied:true,defenderAbilities:['telepathy'],attackerAbilities:['mold-breaker']}).damage,0);
for(const [attackType,ability,label] of [['water','water-absorb','Assorbacqua'],['water','dry-skin','Pellearsa'],['electric','volt-absorb','Assorbivolt'],['ground','earth-eater','Mangiaterra']]){
  const absorbed=computeDamageWithWeather({...abilityDamage,attackType,defenderAbilities:[ability]});
  assert.equal(absorbed.damage,0);assert.equal(absorbed.abilityImmunity,label);
  assert.equal(computeDamageWithWeather({...abilityDamage,attackType,defenderAbilities:[ability],attackerAbilities:['mold-breaker']}).abilityImmunity,undefined);
}
const flatAbilityBase={rawSuccesses:4,attackType:'normal',defenderTypes:'normal',category:'physical',damaging:true,defense:0,weather:null,terrain:null,hostile:true};
for(const [ability,attackType,category,expected] of [['fur-coat','normal','physical',2],['ice-scales','normal','special',2],['thick-fat','fire','special',3],['heatproof','fire','special',2],['dry-skin','fire','special',5],['purifying-salt','ghost','special',1],['fluffy','fire','physical',4]])
  assert.equal(computeDamageWithWeather({...flatAbilityBase,attackType,category,defenderTypes:ability==='purifying-salt'?'fire':'normal',defenderAbilities:[ability]}).damage,expected);
assert.equal(computeDamageWithWeather({...flatAbilityBase,rawSuccesses:2,defenderAbilities:['fur-coat'],attackerAbilities:['mold-breaker']}).damage,2);
assert.equal(computeDamageWithWeather({...flatAbilityBase,defenderAbilities:['multiscale'],defenderHpCurrent:8,defenderHpMax:8}).damage,3);
assert.equal(computeDamageWithWeather({...flatAbilityBase,defenderAbilities:['multiscale'],defenderHpCurrent:7,defenderHpMax:8}).damage,4);
assert.equal(computeDamageWithWeather({...flatAbilityBase,attackType:'fire',weather:'temporale',defenderAbilities:['dry-skin']}).damage,0);
const minimumBase={...flatAbilityBase,rawSuccesses:0,minimumOnHit:true,poolAdjustedEnvironment:true};
assert.equal(computeDamageWithWeather(minimumBase).damage,1);
assert.equal(computeDamageWithWeather({...minimumBase,attackType:'fire',defenderTypes:'grass'}).damage,1);
assert.equal(computeDamageWithWeather({...minimumBase,attackType:'fire',defenderTypes:'water'}).damage,0);
assert.equal(computeDamageWithWeather({...minimumBase,defenderTypes:'ghost'}).damage,0);
assert.equal(computeDamageWithWeather({...minimumBase,hasReflect:true}).damage,0);
assert.equal(computeDamageWithWeather({...minimumBase,attackType:'fire',weather:'temporale'}).damage,0);
assert.equal(computeDamageWithWeather({...minimumBase,damaging:false}).damage,0);
assert.equal(computeDamageWithWeather({...minimumBase,minimumOnHit:false}).damage,0);
assert.equal(damageEnvironment({attackWeather:'neve',defenseWeather:'neve',attackType:'normal',defenderTypes:'Ghiaccio',category:'physical',terrain:null}).defense,1);
assert.equal(damageEnvironment({attackWeather:'neve',defenseWeather:'neve',attackType:'normal',defenderTypes:'Ghiaccio',category:'special',terrain:null}).defense,0);
assert.equal(damageEnvironment({attackWeather:null,defenseWeather:'tempesta-di-sabbia',attackType:'normal',defenderTypes:'Roccia',category:'special',terrain:null}).defense,1);
assert.equal(conditionBlockedByField('freeze','sole-cocente',null),true);
assert.equal(conditionBlockedByField('burn','sole-cocente',null),false);
assert.equal(conditionBlockedByField('paralysis',null,'terrain-fairy'),true);
assert.equal(escalateCondition(['burn'],'burn').final,'majorBurn');

assert.equal((await call('2','battle')).status,403);
assert.equal((await call('2','battle','POST',{name:'Vietato'})).status,403);

// Ripristina CAMERA/DEX/MED e inserisce due Pokémon di prova (70, 71) + strumenti borsa (Poké Ball + Pozione)
const battlePoke1={mega:false,values:{dbId:70,name:'Riolu',species:'Riolu',type1:'fighting',hpCurrent:5,hpMax:5,willCurrent:4,willMax:4,def:1,spd:1}};
const battlePoke2={mega:false,values:{dbId:71,name:'Eevee',species:'Eevee',type1:'normal',hpCurrent:6,hpMax:6,willCurrent:3,willMax:3,def:1,spd:1}};
battlePoke1.values.abilities=[{id:7001,name:'Cecchino',slug:'sniper',isActive:false},{id:7002,name:'Impaccio',slug:'klutz',isActive:true}];
battlePoke2.values.abilities=[{id:7101,name:'Adattabilità',slug:'adaptability'}];
const battleTrainerState={
  ...trainer2State,
  modules:[
    {id:601,moduleId:'CAMERA',name:'CAMERA',level:1,enabled:true,equippedSlot:1},
    {id:603,moduleId:'DEX',name:'DEX',level:2,enabled:true,equippedSlot:2},
    {id:605,moduleId:'MED',name:'MED',level:1,enabled:true,equippedSlot:3}
  ],
  pokemon:[...trainer2State.pokemon,battlePoke1,battlePoke2]
};
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(battleTrainerState));
const savedBagRow=sql.prepare("SELECT token,items FROM bags WHERE campaign='master' AND trainer=2").get();
const battleBagItems=[
  ...JSON.parse(savedBagRow.items),
  {dbId:9001,itemId:10,name:'Poké Ball',quantity:2,availableQuantity:2},
  {dbId:9002,itemId:11,name:'Pozione Battle',quantity:1,availableQuantity:1}
];
sql.prepare("UPDATE bags SET items=?,token='battle-bag-v1' WHERE campaign='master' AND trainer=2").run(JSON.stringify(battleBagItems));
assert.equal((await (await call('2','camera/current')).json()).image?.assetId,camAsset);

const savedCampaignRules=sql.prepare("SELECT settings FROM rules WHERE campaign='master'").get();
sql.prepare("INSERT INTO rules VALUES ('master',?) ON CONFLICT(campaign) DO UPDATE SET settings=excluded.settings")
  .run(JSON.stringify({combatRules:{actionLimit:2,damageMode:'average',autoRoll:false,autoPass:false}}));
const configuredBattle=await (await call('1','battle','POST',{name:'Regole campagna'})).json();
const configuredState=(await (await call('1',`battle/${configuredBattle.id}`)).json()).battle.state;
assert.equal(configuredState.combatRules.actionLimit,2);
assert.equal(configuredState.combatRules.damageMode,'average');
assert.equal((await call('1',`battle/${configuredBattle.id}`,'DELETE')).status,200);
if(savedCampaignRules)sql.prepare("UPDATE rules SET settings=? WHERE campaign='master'").run(savedCampaignRules.settings);
else sql.exec("DELETE FROM rules WHERE campaign='master'");
const selectOwnedBattleAbilities=async id=>{
  const view=(await (await call('2',`battle/${id}`)).json()).battle;
  for(const row of view.state.abilitySelection.filter(row=>row.canSelect&&row.options.length)){
    const result=await call('2',`battle/${id}`,'POST',{action:'select_ability',pokemonId:row.pokemonId,abilityId:row.options[0].id});
    assert.equal(result.status,200,JSON.stringify(await result.json()));
  }
};
const battleCreated=await (await call('1','battle','POST',{name:'Test Arena 7A-7E'})).json();
assert.ok(Number.isInteger(battleCreated.id));
const bid=battleCreated.id;
assert.equal((await call('2',`battle/${bid}`)).status,404);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'add',kind:'trainer',trainerId:2,team:'blu',initiative:2,inArena:true})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:7,team:'blu',initiative:5})).status,404);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:70,team:'blu',initiative:5})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Rattata Selvatico',species:'Rattata',types:'normal',hpMax:5,willMax:2,defense:1,team:'rossa',initiative:3})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'settings',notes:'Nota segreta Master',location:'Bosco Smeraldo',combatRules:{actionLimit:4}})).status,200);

const bDraft=(await (await call('1',`battle/${bid}`)).json()).battle;
const npcKey=bDraft.state.participants.find(p=>p.key.startsWith('npc:'))?.key;
assert.ok(npcKey);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'start'})).status,409);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'select_ability',pokemonId:70,abilityId:7001})).status,403);
assert.equal((await call('2',`battle/${bid}`,'POST',{action:'select_ability',pokemonId:70,abilityId:999999})).status,400);
assert.equal((await (await call('2','battle/me')).json()).battle.status,'draft');
await selectOwnedBattleAbilities(bid);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'start'})).status,200);
assert.equal((await call('2',`battle/${bid}`,'POST',{action:'select_ability',pokemonId:70,abilityId:7002})).status,409);

// Blocco audio/scena/CAMERA
assert.equal(sql.prepare("SELECT status FROM audio_encounters WHERE campaign='master' AND id=?").get(bid)?.status,'active');
assert.ok(sql.prepare("SELECT count(*) c FROM scene_battle_subjects WHERE campaign='master' AND battle=?").get(bid)?.c>=2);
assert.equal((await (await call('2','camera/current')).json()).image,null);

{
  sql.exec("SAVEPOINT loyalty; UPDATE trainers SET rank='Starter' WHERE id=2 AND campaign='master'");
  const changeRank=rank=>{
    const roster=structuredClone(battleTrainerState);
    Object.assign(roster.pokemon.find(p=>p.values.dbId===70).values,{rank,loyalty:0,nature:'Calma'});
    sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(roster));
  };
  changeRank('Rookie');
  const post=(id,cmd)=>call(id,`battle/${bid}`,'POST',{key:'p:70',...cmd});
  const get=async()=> (await (await call('2',`battle/${bid}`)).json()).battle.state;
  const order={action:'submit',kind:'help',targets:['t:2']};
  assert.equal((await get()).participants.find(p=>p.key==='p:70').obedience,'low');
  assert.equal((await post('2',order)).status,409);
  assert.equal((await post('2',{action:'obedience'})).status,403);
  const check=await (await post('1',{action:'obedience',pool:9})).json();
  assert.equal(check.roll.passed,false);
  assert.equal((await post('1',{action:'obedience'})).status,409);
  const pendingId=(await (await post('2',order)).json()).pendingId;
  assert.ok(pendingId);
  assert.equal((await get()).pending.find(p=>p.id===pendingId).requestedBody,undefined);
  const decide={action:'disobedience_decision',choice:'lose',pendingId};
  assert.equal((await post('2',decide)).status,403);
  assert.equal((await post('1',{action:'resolve',pendingId,decision:'apply'})).status,409);
  assert.equal((await post('1',decide)).status,200);
  assert.equal((await get()).participants.find(p=>p.key==='p:70').roundActions,1);
  changeRank('Standard');
  assert.equal((await get()).participants.find(p=>p.key==='p:70').obedience,'high');
  for(const choice of ['execute','replace']){
    const pendingId=(await (await post('2',order)).json()).pendingId;
    const decided=await (await post('1',{...decide,choice,pendingId,replacement:{key:'t:2',kind:'pass'}})).json();
    assert.ok(decided.pendingId,JSON.stringify(decided));
    const result=(await get()).pending.find(p=>p.id===decided.pendingId);
    assert.equal(result.key,'p:70');
    assert.equal(result.kind,choice==='execute'?'help':'pass');
    assert.equal((await post('1',{action:'resolve',pendingId:result.id,decision:'cancel'})).status,200);
  }
  sql.exec('ROLLBACK TO loyalty; RELEASE loyalty');
}

// Proiezione PG + caching ?version=
const myBattle1=await (await call('2','battle/me')).json();
assert.equal(myBattle1.battle.state.notes,undefined);
assert.deepEqual(await (await call('2',`battle/me?version=${bid}-${myBattle1.battle.revision}`)).json(),{ok:true,unchanged:true});

// 7C: Scansione DEX in combattimento (vede HP esatti perché MED è equipaggiato)
assert.equal((await call('2',`battle/${bid}/dex`,'POST',{key:'p:70'})).status,403);
const dexPending=await (await call('2',`battle/${bid}`,'POST',{action:'submit',key:'t:2',kind:'module',module:'DEX',targets:['p:70']})).json();
assert.ok(dexPending.pendingId,JSON.stringify(dexPending));
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'resolve',id:dexPending.pendingId,decision:'apply'})).status,200);
const dexScanRes=await (await call('2',`battle/${bid}/dex`,'POST',{key:'p:70'})).json();
assert.equal(dexScanRes.dexTarget.authorizedDexLevel,2);
assert.equal(dexScanRes.dexTarget.hp.max,5);

// Meteo, effetto segreto nascosto e blocco Freeze sotto sole
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'field',key:'sun',presetId:'sole-cocente',rounds:2})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'field',key:'trap',name:'Trappola nascosta',secret:true})).status,200);
const myBattleAfterField=(await (await call('2','battle/me')).json()).battle;
assert.equal(myBattleAfterField.state.effects.some(e=>e.key==='trap'),false);
assert.equal(myBattleAfterField.events.some(e=>String(e.label??'').includes('Trappola nascosta')),false);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'participant',key:npcKey,addCondition:'freeze'})).status,409);

// 7E: Hook custom non migrato fallisce in modo esplicito con 501
assert.equal((await call('2',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'move',targets:[npcKey],hooks:[{kind:'custom-unmigrated-hook'}]})).status,501);

// Player-authored effects must not spend resources or create a pending action.
const beforeUntrusted=sql.prepare("SELECT state_json,revision FROM battle_encounters WHERE campaign='master' AND id=?").get(bid);
for(const payload of [{hooks:[{kind:'heal-percent',ratio:2}]},{kind:'held',hpDelta:100},{kind:'mega',defenseBonus:100}]){
  assert.equal((await call('2',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'move',targets:[npcKey],willFate:true,...payload})).status,501);
}
assert.deepEqual(sql.prepare("SELECT state_json,revision FROM battle_encounters WHERE campaign='master' AND id=?").get(bid),beforeUntrusted);

// 7B + 7E: Submit Master con hook espliciti (drain + pursuit + stat-stage) + willFate + idempotenza
const monOf=(id)=>(r)=>JSON.parse(r).pokemon.find(m=>m.values.dbId===id).values;
const willBefore=monOf(70)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent;
const submitReq={
  action:'submit',key:'p:70',kind:'move',label:'Assorbipugno',targets:[npcKey],
  move:{name:'Assorbipugno',type:'fighting',category:'physical'},
  hooks:[{kind:'pursuit',target:'target'},{kind:'stat-stage',target:'self',stat:'atk',value:1},{kind:'drain',ratio:0.5}],
  willFate:true,requestId:'battle_req_0001',
  roll:{mode:'digital',pool:3,difficulty:1,automatic:0}
};
const sub1=await (await call('1',`battle/${bid}`,'POST',submitReq)).json();
assert.ok(sub1.pendingId);
assert.equal((await (await call('1',`battle/${bid}`,'POST',submitReq)).json()).pendingId,sub1.pendingId);
assert.equal(monOf(70)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent,willBefore-1);
for(const successes of [undefined,-1,1.5,101]){
  assert.equal((await call('1',`battle/${bid}`,'POST',{action:'resolve',id:sub1.pendingId,decision:'hit',successes,defense:1,category:'physical'})).status,400);
}
const resNpc=await (await call('1',`battle/${bid}`,'POST',{action:'resolve',id:sub1.pendingId,decision:'hit',successes:3,defense:1,category:'physical'})).json();
assert.equal(resNpc.applied[npcKey].delta,-3);
assert.equal(resNpc.applied[npcKey].after,2);

// Revisione stantia 409 senza eventi orfani
const evCountBeforeStale=sql.prepare("SELECT count(*) c FROM battle_events WHERE campaign='master' AND battle=?").get(bid).c;
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'settings',location:'Stale',expectedRevision:1})).status,409);
assert.equal(sql.prepare("SELECT count(*) c FROM battle_events WHERE campaign='master' AND battle=?").get(bid).c,evCountBeforeStale);

// 7D: Escalation condizione + ferita oscura + cure bloccate + item + held + iceBreak
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'participant',key:npcKey,addCondition:'burn'})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'participant',key:npcKey,addCondition:'burn'})).status,200);
assert.equal((await (await call('1',`battle/${bid}`)).json()).battle.state.participants.find(p=>p.key===npcKey).conditions.some(c=>c.id==='majorBurn'),true);

assert.equal((await call('1',`battle/${bid}`,'POST',{action:'wound',pokemonId:70,op:'add',amount:3,hours:12})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'participant',key:'p:70',hpDelta:-3})).status,200);
sql.prepare("INSERT INTO scene_loot_catalog(item,name,inventory) VALUES (11,'Pozione Battle',?) ON CONFLICT(item) DO UPDATE SET inventory=excluded.inventory")
  .run(JSON.stringify({consumable:true,maxUses:null,useProfile:{effects:[{type:'healing',amount:4},{type:'cure',condition:'all'}]}}));
// PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
// (battle_routes.php:284-286): avancare il turno prima dell'item.
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'advance_turn'})).status,200);
const subItem=await (await call('2',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'item',inventoryId:9002,hpDelta:4,cureCondition:'all'})).json();
const resItem=await (await call('1',`battle/${bid}`,'POST',{action:'resolve',id:subItem.pendingId,decision:'apply'})).json();
assert.equal(resItem.applied['p:70'].blocked,true); // ferita oscura blocca cura
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'wound',pokemonId:70,op:'clear'})).status,200);

const subHeld=await (await call('1',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'held',hpDelta:2})).json();
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'resolve',id:subHeld.pendingId,decision:'apply'})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'held',hpDelta:2})).status,409);

// 7D: Mega evolution (costo Volontà, boost difesa, revert su end)
const subMega=await (await call('1',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'mega',defenseBonus:2})).json();
assert.equal((await (await call('1',`battle/${bid}`,'POST',{action:'resolve',id:subMega.pendingId,decision:'apply'})).json()).mega,true);
assert.equal((await (await call('1',`battle/${bid}`)).json()).battle.state.participants.find(p=>p.key==='p:70').mega,true);

// Mega HP and Will stay separate. Only the transformation cost reaches the roster.
const megaBase=id=>JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state)
  .pokemon.find(mon=>mon.values.dbId===id).values;
const baseAfterTransform=megaBase(70);
const megaSpend={action:'will',key:'p:70',purpose:'pain',requestId:'mega-pain-once'};
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'will',key:'p:70',purpose:'pain'})).status,409);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'participant',key:'p:70',hpDelta:-3})).status,200);
for(let replay=0;replay<2;replay++){
  const spend=await (await call('2',`battle/${bid}`,'POST',megaSpend)).json();
  assert.equal(spend.willCurrent,3,JSON.stringify(spend));
}
const transformed=(await (await call('1',`battle/${bid}`)).json()).battle.state.participants.find(p=>p.key==='p:70');
assert.equal(transformed.hp.current,2);
assert.equal(transformed.will.current,3);
assert.equal(megaBase(70).hpCurrent,baseAfterTransform.hpCurrent);
assert.equal(megaBase(70).willCurrent,baseAfterTransform.willCurrent);
// PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
// (battle_routes.php:284-286): avancare il turno prima della mossa.
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'advance_turn'})).status,200);
const subDisob=await (await call('2',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'move',targets:[npcKey]})).json();
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'resolve',key:'p:70',decision:'cancel',pendingId:subDisob.pendingId})).status,200);

// 7C: Switcher 70 -> 71 + limite switcherRound
const subSwitch=await (await call('2',`battle/${bid}`,'POST',{action:'submit',key:'p:70',kind:'switcher',switchToPokemonId:71})).json();
assert.equal((await (await call('1',`battle/${bid}`,'POST',{action:'resolve',id:subSwitch.pendingId,decision:'apply'})).json()).switchedTo,'p:71');
assert.equal((await call('2',`battle/${bid}`,'POST',{action:'submit',key:'p:71',kind:'switcher',switchToPokemonId:70})).status,409);

// 7D: Ice break sotto Neve (iceHp=7, danno normale 2 -> 5, poi fuoco rompe a 0)
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'field',key:'sun',presetId:'neve',rounds:3})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'participant',key:'p:71',addCondition:'freeze'})).status,200);
assert.equal((await (await call('2',`battle/${bid}`,'POST',{action:'iceBreak',key:'p:71',attackType:'normal',damage:2})).json()).iceHp,5);

// 7C: Cattura Poké Ball da bags + verifica aggiunta al roster
const subCap=await (await call('2',`battle/${bid}`,'POST',{action:'submit',key:'t:2',kind:'capture',targets:[npcKey],inventoryId:9001})).json();
const resCap=await (await call('1',`battle/${bid}`,'POST',{action:'resolve',id:subCap.pendingId,decision:'apply',forceCapture:true})).json();
assert.equal(resCap.captured,true);
assert.ok(Number.isInteger(resCap.pokemonDbId));
const ballAfter=JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items).find(i=>i.dbId===9001);
assert.equal(ballAfter.quantity,1);

// 7D: Round wrap (fine round, scadenza meteo) + pause/resume/end/delete + ripristino CAMERA
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'next'})).status,200);
assert.equal((await (await call('1',`battle/${bid}`)).json()).battle.state.round,2);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'pause'})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'resume'})).status,200);
assert.equal((await call('1',`battle/${bid}`,'POST',{action:'end',outcome:'Cattura riuscita'})).status,200);
assert.equal(megaBase(70).hpCurrent,baseAfterTransform.hpCurrent);
assert.equal(megaBase(70).willCurrent,baseAfterTransform.willCurrent);
assert.equal(sql.prepare("SELECT count(*) c FROM scene_battle_subjects WHERE campaign='master' AND battle=?").get(bid).c,0);
assert.equal((await (await call('2','camera/current')).json()).image?.assetId,camAsset);
assert.equal((await call('1',`battle/${bid}`,'DELETE')).status,200);
assert.equal((await call('1',`battle/${bid}`)).status,404);
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(trainer2State));
sql.prepare("UPDATE bags SET items=?,token=? WHERE campaign='master' AND trainer=2").run(savedBagRow.items,savedBagRow.token);

// Modulo 7F: strumenti a dosi, bacche canoniche, roll_accuracy / roll_damage e damageMode
const berryMon1={mega:false,values:{dbId:72,name:'Snorlax',species:'Snorlax',type1:'normal',hpCurrent:6,hpMax:12,willCurrent:4,willMax:4,def:1,spd:1,heldInventoryId:9010,heldItemName:'Baccacedro'}};
const berryMon2={mega:false,values:{dbId:73,name:'Eevee Bacca',species:'Eevee',type1:'normal',hpCurrent:6,hpMax:6,willCurrent:4,willMax:4,def:1,spd:1,heldInventoryId:9011,heldItemName:'Baccaliegia'}};
berryMon1.values.abilities=[{id:7201,name:'Ruminante',slug:'cud-chew'}];
berryMon2.values.abilities=[{id:7301,name:'Guancegonfie',slug:'cheek-pouch'}];
const harvestMon={mega:false,values:{dbId:78,name:'Trevenant',species:'Trevenant',type1:'grass',hpCurrent:5,hpMax:10,
  willCurrent:4,willMax:4,def:1,spd:1,heldInventoryId:9012,heldItemId:23,heldItemName:'Baccarancia',abilities:[{id:7801,name:'Coglibacche',slug:'harvest'}]}};
const unknownHeldMon={mega:false,values:{dbId:74,name:'Skarmory',species:'Skarmory',type1:'steel',type2:'flying',hpCurrent:6,hpMax:6,willCurrent:4,willMax:4,def:2,spd:1,heldItemId:24,heldInventoryId:9013,heldItemName:'Avanzi'}};
unknownHeldMon.values.abilities=[{id:7401,name:'Vigore',slug:'sturdy'}];
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify({
  ...trainer2State,
  pokemon:[...trainer2State.pokemon,berryMon1,berryMon2,unknownHeldMon,harvestMon]
}));
sql.prepare("INSERT INTO scene_loot_catalog(item,name,inventory) VALUES (12,'Pozione Multipla',?) ON CONFLICT(item) DO UPDATE SET inventory=excluded.inventory")
  .run(JSON.stringify({consumable:true,maxUses:3,useProfile:{effects:[{type:'healing',amount:2}]}}));
sql.prepare("UPDATE bags SET items=?,token='battle-bag-7f' WHERE campaign='master' AND trainer=2").run(JSON.stringify([
  ...JSON.parse(savedBagRow.items),
  {dbId:9013,itemId:24,name:'Avanzi',section:'BORSA',slotIndex:4,quantity:2,availableQuantity:1,equippedTo:[{pokemonId:74,name:'Skarmory'}]},
  {dbId:9012,itemId:23,name:'Baccarancia',quantity:1,availableQuantity:0,equippedTo:[{pokemonId:78,name:'Trevenant'}]},
  {dbId:9010,itemId:21,name:'Baccacedro',quantity:1,availableQuantity:0,equippedTo:[{pokemonId:72,name:'Snorlax'}]},
  {dbId:9011,itemId:22,name:'Baccaliegia',quantity:1,availableQuantity:0,equippedTo:[{pokemonId:73,name:'Eevee Bacca'}]},
  {dbId:9003,itemId:12,name:'Pozione Multipla',quantity:1,availableQuantity:1,usedCount:0}
]));

const b7fRes=await (await call('1','battle','POST',{name:'Test Arena 7F'})).json();
const bid7f=b7fRes.id;
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:72,team:'blu',initiative:6})).status,200);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:73,team:'blu',initiative:5})).status,200);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:74,team:'blu',initiative:4})).status,200);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Dummy',species:'Bidoof',types:'normal',hpMax:20,willMax:2,defense:1,team:'rossa',initiative:2})).status,200);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'settings',combatRules:{actionLimit:5,damageMode:'average'}})).status,200);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:78,team:'blu',initiative:1})).status,200);
await selectOwnedBattleAbilities(bid7f);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'start'})).status,200);
const dummyKey=(await (await call('1',`battle/${bid7f}`)).json()).battle.state.participants.find(p=>p.key.startsWith('npc:'))?.key;
assert.ok(dummyKey);

// 7F.1: Strumento a dosi (maxUses: 3)
for(const expectedUsed of [1,2,3]){
  const doseSub=await (await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:72',kind:'item',inventoryId:9003})).json();
  assert.ok(doseSub.pendingId,JSON.stringify(doseSub));
  const doseRes=await (await call('1',`battle/${bid7f}`,'POST',{action:'resolve',id:doseSub.pendingId,decision:'apply'})).json();
  assert.equal(doseRes.applied['p:72'].delta,2);
  const bagNow=JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items).find(i=>i.dbId===9003);
  if(expectedUsed<3){
    assert.equal(bagNow?.quantity,1);
    assert.equal(bagNow?.usedCount,expectedUsed);
  }else{
    assert.equal(bagNow,undefined);
  }
  // PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
  // (battle_routes.php:284-286): avancare il turno prima della prossima dose.
  assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'advance_turn'})).status,200);
}

// 7F.2: Bacche canoniche per giocatore + blocco campi manuali e oggetti sconosciuti
const before7fReject=sql.prepare("SELECT state_json,revision FROM battle_encounters WHERE campaign='master' AND id=?").get(bid7f);
assert.equal((await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:72',kind:'held',hpDelta:99})).status,501);
assert.equal((await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:74',kind:'held'})).status,501);
assert.deepEqual(sql.prepare("SELECT state_json,revision FROM battle_encounters WHERE campaign='master' AND id=?").get(bid7f),before7fReject);

assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'participant',key:'p:72',hpDelta:-4})).status,200);
const sitrusSub=await (await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:72',kind:'held'})).json();
assert.ok(sitrusSub.pendingId,JSON.stringify(sitrusSub));
const originalBerryRoster=sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state;
const swappedBerryRoster=JSON.parse(originalBerryRoster);
swappedBerryRoster.pokemon.find(m=>m.values.dbId===72).values.heldInventoryId=9012;
const updateBerryRoster=sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2");
updateBerryRoster.run(JSON.stringify(swappedBerryRoster));
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'resolve',id:sitrusSub.pendingId,decision:'apply'})).status,409);
updateBerryRoster.run(originalBerryRoster);
const sitrusRes=await (await call('1',`battle/${bid7f}`,'POST',{action:'resolve',id:sitrusSub.pendingId,decision:'apply'})).json();
assert.ok(sitrusRes.applied,JSON.stringify(sitrusRes));
assert.equal(sitrusRes.applied['p:72'].delta,3);
assert.equal(JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items).some(i=>i.dbId===9010),false);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(m=>m.values.dbId===72).values.heldItemName,null);
assert.equal((await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:72',kind:'held'})).status,409);

const berryView=async account=>(await (await call(account,`battle/${bid7f}`)).json()).battle.state.participants.find(p=>p.key==='p:72').abilityChoices;
assert.equal((await berryView('1'))['cud-chew'].options['0'],'Baccacedro');
assert.equal((await berryView('2'))['cud-chew'],undefined);
const chew=(account)=>call(account,`battle/${bid7f}`,'POST',{action:'ability_choice',key:'p:72',ability:'cud-chew',choice:'0'});
assert.equal((await chew('2')).status,403);
assert.equal((await chew('1')).status,200);
assert.equal((await chew('1')).status,409);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(m=>m.values.dbId===72).values.hpCurrent,11);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'participant',key:'p:73',hpDelta:-2})).status,200);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'participant',key:'p:73',addCondition:'paralysis'})).status,200);
assert.equal((await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:73',kind:'held'})).status,409);
const harvestBag=()=>JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items).filter(i=>i.itemId===23&&i.name==='Baccarancia');
const harvestHolder=()=>JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(m=>m.values.dbId===78).values;
assert.equal(harvestBag().length,1);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'participant',key:'p:78',hpDelta:-1})).status,200);
assert.equal(harvestHolder().hpCurrent,5);
assert.equal(harvestBag().length,0);
const pikaState=(await (await call('1',`battle/${bid7f}`)).json()).battle.state.participants.find(p=>p.key==='p:73');
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(m=>m.values.dbId===73).values.hpCurrent,6);
assert.equal(pikaState.conditions.some(c=>c.id==='paralysis'),false);

// 7F.3: roll_accuracy / roll_damage + damageMode (average, maximum, lucky, standard)
const avgMove=await (await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:72',kind:'move',label:'Placcaggio',targets:[dummyKey],move:{name:'Placcaggio',type:'normal',category:'physical'}})).json();
const accRoll=await call('1',`battle/${bid7f}`,'POST',{action:'roll_accuracy',pendingId:avgMove.pendingId,targetKey:dummyKey,roll:{mode:'physical',pool:2,difficulty:1,faces:[6,2]}});
assert.equal(accRoll.status,200);
assert.equal((await accRoll.json()).roll.successes,1);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'roll_accuracy',pendingId:avgMove.pendingId,roll:{mode:'digital',pool:2,difficulty:1}})).status,409);
const avgDmg=await (await call('1',`battle/${bid7f}`,'POST',{action:'roll_damage',pendingId:avgMove.pendingId,targetKey:dummyKey,beforeDefense:5,defense:1})).json();
assert.equal(avgDmg.damageRule,'average');
assert.equal(avgDmg.damageBreakdown.stab,1);
assert.equal(avgDmg.damageRoll.successes,3); // fullPool 5+1(STAB)-1(def)=5 -> intdiv(6,2)=3
assert.equal(avgDmg.damage,3);
const stagedView=(await (await call('1',`battle/${bid7f}`)).json()).battle.state.pending.find(p=>p.id===avgMove.pendingId).damageByTarget[dummyKey];
assert.equal(stagedView.details.damageRoll.successes,3);
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'roll_damage',pendingId:avgMove.pendingId,targetKey:dummyKey,beforeDefense:5})).status,409);
const avgResolve=await (await call('1',`battle/${bid7f}`,'POST',{action:'resolve',pendingId:avgMove.pendingId,decision:'confirm'})).json();
assert.equal(avgResolve.applied[dummyKey].delta,-3);
assert.equal(avgResolve.applied[dummyKey].damageRule,'average');

assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'settings',combatRules:{damageMode:'maximum'}})).status,200);
// PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
// (battle_routes.php:284-286): avancare il turno prima della seconda mossa.
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'advance_turn'})).status,200);
const maxMove=await (await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:72',kind:'move',label:'Corposcontro',targets:[dummyKey],move:{name:'Corposcontro',type:'normal',category:'physical'}})).json();
const maxDmg=await (await call('1',`battle/${bid7f}`,'POST',{action:'roll_damage',pendingId:maxMove.pendingId,targetKey:dummyKey,beforeDefense:5,defense:1})).json();
assert.equal(maxDmg.damageRule,'maximum');
assert.equal(maxDmg.damage,5); // fullPool 5+1(STAB)-1(def)=5
const maxResolve=await (await call('1',`battle/${bid7f}`,'POST',{action:'resolve',id:maxMove.pendingId,decision:'hit'})).json();
assert.equal(maxResolve.applied[dummyKey].delta,-5);

assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'settings',combatRules:{damageMode:'lucky'}})).status,200);
const luckyMove=await (await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:73',kind:'move',label:'Colpo Lucky',targets:[dummyKey],move:{name:'Colpo Lucky',type:'water',category:'physical',power:2}})).json();
assert.ok(luckyMove.pendingId,JSON.stringify(luckyMove));
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'roll_damage',pendingId:luckyMove.pendingId,targetKey:dummyKey,beforeDefense:5,defense:3,roll:{mode:'successes',successes:6}})).status,400);
const luckyDmg=await (await call('1',`battle/${bid7f}`,'POST',{action:'roll_damage',pendingId:luckyMove.pendingId,targetKey:dummyKey,beforeDefense:5,defense:3,roll:{mode:'successes',successes:4}})).json();
assert.equal(luckyDmg.damageRule,'lucky');
assert.equal(luckyDmg.damageRoll.pool,5);
assert.equal(luckyDmg.damage,3); // 2 Power + 4 successes - 3 defense
const luckyResolve=await (await call('1',`battle/${bid7f}`,'POST',{action:'resolve',id:luckyMove.pendingId,decision:'hit'})).json();
assert.equal(luckyResolve.applied[dummyKey].delta,-3);

assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'settings',combatRules:{damageMode:'standard'}})).status,200);
// PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
// (battle_routes.php:284-286): avancare il turno prima della seconda mossa.
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'advance_turn'})).status,200);
const stdMove=await (await call('2',`battle/${bid7f}`,'POST',{action:'submit',key:'p:73',kind:'move',label:'Azione',targets:[dummyKey],move:{name:'Azione',type:'water',category:'physical'}})).json();
assert.ok(stdMove.pendingId,JSON.stringify(stdMove));
const stdDmg=await (await call('1',`battle/${bid7f}`,'POST',{action:'roll_damage',pendingId:stdMove.pendingId,targetKey:dummyKey,defense:1,roll:{beforeDefense:4,mode:'physical',faces:[6,5,1]}})).json();
assert.equal(stdDmg.damageRule,'standard');
assert.equal(stdDmg.damageRoll.pool,3);
assert.equal(stdDmg.damage,2);
const stdResolve=await (await call('1',`battle/${bid7f}`,'POST',{action:'resolve',id:stdMove.pendingId,decision:'hit'})).json();
assert.equal(stdResolve.applied[dummyKey].delta,-2);

const leftoversBag=()=>JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items).filter(i=>i.itemId===24&&i.name==='Avanzi');
assert.equal((await call('1',`battle/${bid7f}`,'POST',{action:'participant',key:'p:74',hpDelta:-4})).status,200);
for(const n of [1,2,3]){
  const tick=await call('1',`battle/${bid7f}`,'POST',{action:'next',requestId:'leftovers-round-'+n});
  assert.equal(tick.status,200,await tick.text());
  const rows=leftoversBag();
  assert.equal(rows.length,n===3?1:2);
  assert.equal(rows.find(i=>i.dbId===9013).quantity,1);
  if(n<3)assert.equal(rows.find(i=>i.dbId!==9013).usedCount,n);
}
const close7f={action:'end',outcome:'Test 7F completato',requestId:'harvest-end-retry'};
for(let i=0;i<2;i++)assert.equal((await call('1',`battle/${bid7f}`,'POST',close7f)).status,200);
assert.equal(harvestBag().length,1);
assert.equal(harvestBag()[0].quantity,1);
assert.equal(harvestBag()[0].availableQuantity,0);
assert.equal(harvestBag()[0].equippedTo[0].pokemonId,78);
assert.equal(harvestHolder().heldInventoryId,harvestBag()[0].dbId);
assert.equal((await call('1',`battle/${bid7f}`,'DELETE')).status,200);
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(trainer2State));
sql.prepare("UPDATE bags SET items=?,token=? WHERE campaign='master' AND trainer=2").run(savedBagRow.items,savedBagRow.token);

// Modulo 7G: ciclo Mega (megaUsed + snapshot/restore), Ball speciale Master, guardie abilità bacche, azioni frontend
const gMon1={mega:false,values:{dbId:75,name:'Lucario',species:'Lucario',type1:'fighting',type2:'steel',hpCurrent:8,hpMax:8,willCurrent:4,willMax:4,def:1,spd:1,heldItemName:'Baccacedro'}};
const gMon2={mega:false,values:{dbId:76,name:'Buneary',species:'Buneary',type1:'normal',hpCurrent:6,hpMax:6,willCurrent:4,willMax:4,def:1,spd:1,heldItemName:'Baccacedro',abilities:['klutz']}};
const gMon3={mega:false,values:{dbId:77,name:'Appletun',species:'Appletun',type1:'grass',type2:'dragon',hpCurrent:6,hpMax:6,willCurrent:4,willMax:4,def:1,spd:1,heldItemName:'Baccacedro',abilities:['ripen']}};
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify({
  ...trainer2State,
  pokemon:[...trainer2State.pokemon,...[gMon1,gMon2,gMon3].map((mon,i)=>({...mon,values:{...mon.values,abilities:[{id:7501+i,name:mon.values.abilities?.[0]??'Giustizia',slug:mon.values.abilities?.[0]??'justified'}]}}))]
}));
sql.prepare("UPDATE bags SET items=?,token='battle-bag-7g' WHERE campaign='master' AND trainer=2").run(JSON.stringify([
  ...JSON.parse(savedBagRow.items),
  {dbId:9004,itemId:13,name:'Scuro Ball',quantity:1,availableQuantity:1}
]));

// The same wild campaign ID survives capture. Master notes never enter the player profile.
{
  sql.exec('SAVEPOINT battle_wild');
  const id=71077,key='p:'+id;
  const profile={dbId:id,name:'Selvatico',speciesId:71078,species:'Prova',rank:'Rookie',types:'Normal',
    hpMax:9,hpCurrent:8,willMax:4,willCurrent:3,hpPercent:89,statusCondition:'',hungerPercent:75,
    abilities:[{id:711,name:'Fugafacile',slug:'run-away'}]};
  sql.exec(`INSERT INTO species(id,dex,name) VALUES(71078,'#71078','Prova');
    INSERT INTO pokedex VALUES ('master',2,71078,1,0,'nota precedente')`);
  sql.prepare("INSERT INTO admin_pokemon VALUES ('master',?,?)").run(id,JSON.stringify({...profile,trainerId:null,masterNotes:'privato71',battleProfile:{capturable:false}}));
  sql.prepare("INSERT INTO wild_profiles VALUES ('master',?,1,0,?,NULL)").run(id,JSON.stringify(profile));
  const created=await (await call('1','battle','POST',{name:'Cattura persistente'})).json();
  const url='battle/'+created.id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,url,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  await post({action:'add',kind:'trainer',trainerId:2,team:'blu'});
  await post({action:'add',kind:'pokemon',pokemonId:id,team:'rossa'});
  const choice={action:'select_ability',pokemonId:id,abilityId:711};
  await post(choice,403,'2');
  await post(choice);
  await post({action:'start'});
  await post({action:'ability_choice',key,ability:'run-away',choice:'101'},400);
  await post({action:'ability_choice',key,ability:'run-away',choice:'3'});
  await post({action:'participant',key,hpDelta:-2,willDelta:-1});
  const wild=JSON.parse(sql.prepare("SELECT profile FROM wild_profiles WHERE campaign='master' AND pokemon=?").get(id).profile);
  assert.equal(wild.hpCurrent,6);
  assert.equal(wild.willCurrent,2);
  const capture={action:'captureDirect',trainerId:2,key,reserve:true,requestId:'wild-direct-71077'};
  await post(capture,403,'2');
  await post(capture,409);
  assert.equal(sql.prepare("SELECT count(*) n FROM holders WHERE pokemon=?").get(id).n,0);
  sql.prepare("UPDATE admin_pokemon SET card=json_set(card,'$.battleProfile.capturable',json('true')) WHERE campaign='master' AND pokemon=?").run(id);
  const receipt=await post(capture);
  assert.equal(receipt.pokemonDbId,id);
  assert.deepEqual(await post(capture),receipt);
  await post({...capture,requestId:'wild-direct-repeat'},404);
  assert.equal(sql.prepare("SELECT trainer FROM holders WHERE campaign='master' AND pokemon=?").get(id).trainer,2);
  const saved=sql.prepare("SELECT profile,master_notes FROM profiles WHERE campaign='master' AND pokemon=?").get(id);
  assert.equal(saved.master_notes,'privato71');
  assert.doesNotMatch(saved.profile,/privato71|battleProfile/);
  const party=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
  const mons=party.pokemon.filter(p=>p.values.dbId===id);
  assert.equal(mons.length,1);
  assert.equal(mons[0].values.isReserve,true);
  assert.equal(mons[0].values.hpCurrent,6);
  assert.equal(mons[0].values.hungerPercent,75);
  const dex=sql.prepare("SELECT seen,caught,notes FROM pokedex WHERE campaign='master' AND trainer=2 AND species=71078").get();
  assert.deepEqual([dex.seen,dex.caught,dex.notes],[1,1,'nota precedente']);
  assert.doesNotMatch(await (await call('2',url)).text(),/privato71/);
  sql.exec('ROLLBACK TO battle_wild; RELEASE battle_wild');
}

// Standalone tabletop wild capture (POST /api/battle/capture without battleId/key).
{
  sql.exec(`SAVEPOINT battle_wild_standalone;
    INSERT OR IGNORE INTO pokeball_catalog VALUES (13,'Friend Ball','/sprites/friend-ball.png');
    INSERT OR IGNORE INTO trainer_sheets VALUES ('master',2,'{"id":2,"name":"PG2","is_archived":0}','{"trainerId":2}','{"trainerId":2}');
    INSERT INTO trainers VALUES ('master',98,'ArchiviatoCap','PG','TR-98','Starter',0);
    INSERT INTO roster VALUES ('master',98,1,'{"trainer":{"hpCurrent":4,"hpMax":4,"willCurrent":2,"willMax":2,"porygonInsideIds":[]},"pokemon":[]}');
    INSERT INTO trainer_sheets VALUES ('master',98,'{"id":98,"name":"ArchiviatoCap","is_archived":1}','{"trainerId":98,"trainerStatus":{"isArchived":true}}',NULL);
    INSERT OR REPLACE INTO scene_master_state VALUES ('master','{"revision":12,"pokemon":[],"positions":[]}');
    INSERT INTO species(id,dex,name) VALUES (71099,'#71099','Ursaring');`);
  const makeWild=(id,cardExtra={})=>{
    const prof={dbId:id,name:'TEST03',speciesId:71099,species:'Ursaring',rank:'Starter',types:'Normal',
      hpMax:9,hpCurrent:8,willMax:4,willCurrent:3,hpPercent:89,statusCondition:'Sano',hungerPercent:100,abilities:[]};
    sql.prepare("INSERT INTO admin_pokemon VALUES ('master',?,?)").run(id,JSON.stringify({
      ...prof,trainerId:null,progressionVersion:'v-'+id,masterNotes:'solo-master',battleProfile:{state:'libero',capturable:true},...cardExtra
    }));
    sql.prepare("INSERT INTO wild_profiles VALUES ('master',?,0,0,?,NULL)").run(id,JSON.stringify(prof));
  };
  makeWild(71091);
  makeWild(71092,{battleProfile:{state:'libero',capturable:false}});
  makeWild(71093);
  const cap=(body,actor='1')=>call(actor,'battle/capture','POST',body);
  assert.equal((await cap({pokemonId:71091,trainerId:2,reserve:true})).status,503);
  sql.exec("INSERT OR IGNORE INTO imports(name) VALUES ('adminPokemon'),('wildProfiles')");
  assert.equal((await cap({pokemonId:71091,trainerId:2,reserve:true},'2')).status,403);
  assert.equal((await cap({trainerId:2})).status,400);
  assert.equal((await cap({pokemonId:0,trainerId:2})).status,400);
  assert.equal((await cap({pokemonId:71091,trainerId:2,reserve:'yes'})).status,400);
  assert.equal((await cap({pokemonId:71091,trainerId:2,happiness:6})).status,400);
  assert.equal((await cap({pokemonId:71091,trainerId:2,loyalty:-1})).status,400);
  assert.equal((await cap({pokemonId:71091,trainerId:2,pokeballItemId:9999})).status,400);
  assert.equal((await cap({pokemonId:71091,trainerId:999})).status,404);
  assert.equal((await cap({pokemonId:99999,trainerId:2})).status,404);
  assert.equal((await cap({pokemonId:71091,trainerId:98})).status,409);
  assert.equal((await cap({pokemonId:71092,trainerId:2,reserve:true})).status,409);
  // Open ended scene (sceneEnded:false) blocks standalone capture.
  sql.exec(`INSERT INTO battle_encounters (campaign,name,status,state_json)
    VALUES ('master','OpenScene','ended','{"sceneEnded":false,"participants":{"p:71091":{"kind":"pokemon","pokemonId":71091}}}')`);
  assert.equal((await cap({pokemonId:71091,trainerId:2,reserve:true})).status,409);
  sql.exec("DELETE FROM battle_encounters WHERE name='OpenScene'");
  // Happy path reserve capture (with Friend Ball, happiness=2, loyalty=2).
  const okRes=await cap({pokemonId:71091,trainerId:2,reserve:true,pokeballItemId:13,happiness:2,loyalty:2});
  assert.equal(okRes.status,200);
  const okBody=await okRes.json();
  assert.deepEqual([okBody.captured,okBody.pokemonDbId,okBody.trainerId,okBody.isReserve],[true,71091,2,true]);
  assert.equal(sql.prepare("SELECT trainer FROM holders WHERE campaign='master' AND pokemon=71091").get().trainer,2);
  assert.equal(sql.prepare("SELECT count(*) n FROM wild_profiles WHERE campaign='master' AND pokemon=71091").get().n,0);
  const prof=sql.prepare("SELECT profile,master_notes FROM profiles WHERE campaign='master' AND pokemon=71091").get();
  assert.equal(prof.master_notes,'solo-master');
  assert.doesNotMatch(prof.profile,/solo-master|battleProfile/);
  const savedCard=JSON.parse(sql.prepare("SELECT card FROM admin_pokemon WHERE campaign='master' AND pokemon=71091").get().card);
  assert.equal(savedCard.trainerId,2);
  assert.equal(savedCard.pokeballItemId,13);
  assert.equal(savedCard.pokeballName,'Friend Ball');
  assert.equal(savedCard.happiness,'2');
  assert.equal(savedCard.loyalty,'2');
  assert.equal(savedCard.battleProfile.state,'catturato');
  assert.equal(sql.prepare("SELECT score FROM pokemon_happiness_baseline WHERE campaign='master' AND pokemon=71091").get().score,2);
  const dexRow=sql.prepare("SELECT seen,caught FROM pokedex WHERE campaign='master' AND trainer=2 AND species=71099").get();
  assert.deepEqual([dexRow.seen,dexRow.caught],[1,1]);
  const rState=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
  const rEntry=rState.pokemon.find(p=>p.values.dbId===71091);
  assert.ok(rEntry);
  assert.equal(rEntry.values.isReserve,true);
  assert.equal(rEntry.values.pokeballItemId,13);
  assert.equal(sql.prepare("SELECT data->>'$.revision' rev FROM scene_master_state WHERE campaign='master'").get().rev,13);
  // Round-trip admin read & edit after standalone capture works cleanly.
  sql.exec(`INSERT OR IGNORE INTO imports(name) VALUES ('trainingLocks');
    INSERT INTO dex_members VALUES ('master',71091,'{}');
    INSERT INTO item_progression VALUES ('master','pokemon',71091,'{"rank":0,"attributes":{"str":1,"dex":2,"vit":2,"spe":1,"ins":2},"social":{},"limits":{},"vitals":{}}');`);
  const fetchedCard=(await (await call('1','admin/pokemon/71091')).json()).pokemon;
  assert.equal(fetchedCard.trainerId,2);
  assert.equal(fetchedCard.pokeballItemId,13);
  const postCapEdit=await call('1','admin/pokemon/71091','PUT',{
    dbId:71091,progressionVersion:fetchedCard.progressionVersion,nickname:'Orso'
  });
  assert.equal(postCapEdit.status,200);
  assert.equal((await postCapEdit.json()).pokemon.nickname,'Orso');
  // Already-captured Pokémon is rejected.
  assert.equal((await cap({pokemonId:71091,trainerId:2,reserve:true})).status,409);
  // Active team capture when full is rejected; otherwise succeeds and updates scene.
  const t2Before=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
  const fullState={...t2Before,pokemon:[1,2,3,4,5,6].map(n=>({mega:false,values:{dbId:8800+n,slotNumber:n,isReserve:false,hpCurrent:5,hpMax:5,willCurrent:2,willMax:2}}))};
  sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(fullState));
  assert.equal((await cap({pokemonId:71093,trainerId:2,reserve:false})).status,409);
  sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(t2Before));
  assert.equal((await cap({pokemonId:71093,trainerId:2,reserve:false})).status,200);
  const sceneAfter=JSON.parse(sql.prepare("SELECT data FROM scene_master_state WHERE campaign='master'").get().data);
  assert.equal(sceneAfter.pokemon.find(p=>p.id===71093).trainer_id,2);
  sql.exec('ROLLBACK TO battle_wild_standalone; RELEASE battle_wild_standalone');
}

const b7gRes=await (await call('1','battle','POST',{name:'Test Arena 7G'})).json();
const bid7g=b7gRes.id;
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'add',kind:'trainer',trainerId:2,team:'blu',initiative:8,inArena:true})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:75,team:'blu',initiative:6})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:76,team:'blu',initiative:5})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:77,team:'blu',initiative:4})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Tyranitar Selvatico',species:'Tyranitar',types:'rock/dark',hpMax:15,willMax:3,defense:2,team:'rossa',initiative:3,abilities:['unnerve']})).status,200);
await selectOwnedBattleAbilities(bid7g);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'start'})).status,200);
const tyraKey=(await (await call('1',`battle/${bid7g}`)).json()).battle.state.participants.find(p=>p.key.startsWith('npc:'))?.key;
assert.ok(tyraKey);

// 7G.1: Guardie abilità bacche (Klutz, Unnerve)
assert.equal((await call('2',`battle/${bid7g}`,'POST',{action:'submit',key:'p:76',kind:'held'})).status,409); // Klutz
assert.equal((await call('2',`battle/${bid7g}`,'POST',{action:'submit',key:'p:75',kind:'held'})).status,409); // Unnerve avversario

// 7G.2: Mega lifecycle (limite 1 per allenatore, pulizia e ripristino condizioni su end)
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'participant',key:'p:75',addCondition:'burn'})).status,200);
const megaSub=await (await call('1',`battle/${bid7g}`,'POST',{action:'submit',key:'p:75',kind:'mega',defenseBonus:2})).json();
assert.ok(megaSub.pendingId,JSON.stringify(megaSub));
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'resolve',id:megaSub.pendingId,decision:'apply'})).status,200);
assert.equal((await (await call('1',`battle/${bid7g}`)).json()).battle.state.participants.find(p=>p.key==='p:75').conditions.length,0);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'submit',key:'p:76',kind:'mega',defenseBonus:1})).status,409); // megaUsed

// 7G.3: Associazione bersaglio in roll_accuracy con tiro già inviato dal giocatore
const preRolledMove=await (await call('2',`battle/${bid7g}`,'POST',{action:'submit',key:'p:75',kind:'move',label:'Forzasfera',targets:[tyraKey],move:{name:'Forzasfera',type:'fighting',category:'special'},roll:{mode:'physical',pool:2,difficulty:1,faces:[6,1]}})).json();
assert.ok(preRolledMove.pendingId);
const assocAcc=await call('1',`battle/${bid7g}`,'POST',{action:'roll_accuracy',pendingId:preRolledMove.pendingId,targetKey:tyraKey});
assert.equal(assocAcc.status,200);
assert.equal((await assocAcc.json()).roll.successes,1);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'roll_accuracy',pendingId:preRolledMove.pendingId,targetKey:tyraKey})).status,409);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'resolve',id:preRolledMove.pendingId,decision:'cancel'})).status,200);

// 7G.4: Azioni frontend (module_rules, reorder, release_grapple, invalidate_cover, dex_revoke, advance_turn, close_scene)
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'module_rules',moduleRules:{DEX:'free'}})).status,200);
assert.equal((await (await call('1',`battle/${bid7g}`)).json()).battle.state.moduleRules.DEX,'free');
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'reorder',order:[tyraKey,'p:75']})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'field',key:'cov:p:75',kind:'cover',name:'Muro',protectedKey:'p:75'})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'invalidate_cover',key:'p:75'})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'release_grapple',key:'p:75'})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'dex_revoke',trainerId:2,key:tyraKey})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'close_scene'})).status,200);

// Authoritative throw, deflection, change of inventory identity, contextual seal and receipt.
{
  sql.exec('SAVEPOINT battle_capture');
  const profile={version:1,trigger:'capture',effects:[{kind:'sealDice',amount:3},{kind:'sealDiceIfContext',context:'night',amount:5}]};
  sql.prepare("INSERT INTO battle_capture_catalog VALUES ('master',13,?)").run(JSON.stringify(profile));
  sql.prepare("UPDATE scene_trainer_roll_profiles SET profile=? WHERE campaign='master' AND trainer=2")
    .run(JSON.stringify({stats:{strength:4,dexterity:3},skills:{throw:2}}));
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,'battle/'+bid7g,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  await post({action:'settings',combatRules:{autoRoll:false,actionLimit:5}});
  const shot={action:'submit',kind:'capture',key:'t:2',targets:[tyraKey],inventoryId:9004,
    roll:{mode:'successes',successes:4,pool:99,automatic:99}};
  const inventory=()=>JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='master' AND trainer=2").get().items);
  const ball=()=>inventory().find(i=>i.dbId===9004);
  const first=await post(shot,200,'2');
  assert.equal(first.roll.automatic,0);
  assert.ok(first.roll.pool>=4&&first.roll.pool<99);
  const block={action:'resolve',decision:'confirm',pendingId:first.pendingId,captureDefended:true};
  assert.equal((await post(block)).captured,false);
  assert.equal(ball().quantity,1);
  // PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
  // (battle_routes.php:284-286): avancare il turno prima del secondo lancio.
  await post({action:'advance_turn'});
  const next=await post(shot,200,'2');
  const seal={action:'resolve',decision:'confirm',pendingId:next.pendingId,captureNight:true,
    captureRoll:{mode:'successes',successes:5,pool:99},requestId:'special-seal-001'};
  const change=sql.prepare("UPDATE bags SET items=? WHERE campaign='master' AND trainer=2");
  const original=inventory();
  change.run(JSON.stringify(original.map(i=>i.dbId===9004?{...i,itemId:99}:i)));
  await post(seal,409);
  change.run(JSON.stringify(original));
  await post({...seal,captureNight:false},400);
  assert.equal(ball().quantity,1);
  // A missed seal spends the last Ball, then restores one unit at scene close only.
  for(const successes of [0,2]){
    sql.exec('SAVEPOINT missed_seal');
    const missed=await post({...seal,reserve:true,captureRoll:{mode:'successes',successes}});
    assert.equal(missed.captured,false);
    assert.match(missed.captureResult,successes===0?/critico/:/fine scena/);
    const count=()=>inventory().filter(i=>i.itemId===13).reduce((n,i)=>n+i.quantity,0);
    assert.equal(count(),0);
    const close={action:'close_scene',requestId:'close-capture-001'};
    const receipt=await post(close);
    assert.equal(count(),successes===0?0:1);
    assert.deepEqual(await post(close),receipt);
    await post({action:'close_scene'});
    assert.equal(count(),successes===0?0:1);
    sql.exec('ROLLBACK TO missed_seal; RELEASE missed_seal');
  }
  const team=()=>JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
  const filled=team();
  Object.assign(filled.pokemon.find(p=>p.values.dbId===75).values,{slotNumber:6,isReserve:false});
  sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(filled));
  await post(seal,409);
  assert.equal(ball().quantity,1);
  assert.deepEqual(team(),filled);
  const reserveSeal={...seal,reserve:true};
  const result=await post(reserveSeal);
  assert.equal(result.sealRoll.pool,8);
  assert.equal(result.captured,true);
  assert.deepEqual(await post(reserveSeal),result);
  const caught=team().pokemon.filter(p=>p.values.dbId===result.pokemonDbId);
  assert.equal(caught.length,1);
  assert.equal(caught[0].values.isReserve,true);
  assert.ok(caught[0].values.slotNumber>0);
  assert.equal(caught[0].values.pokeballItemId,13);
  assert.equal(ball(),undefined);
  sql.exec('ROLLBACK TO battle_capture; RELEASE battle_capture');
}

// 7G.5: Ball speciale (501 per PG / Master senza pool, ok per Master con capturePool 1..9)
assert.equal((await call('2',`battle/${bid7g}`,'POST',{action:'submit',key:'t:2',kind:'capture',targets:[tyraKey],inventoryId:9004})).status,501);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'submit',key:'t:2',kind:'capture',targets:[tyraKey],inventoryId:9004})).status,501);
const specCap=await (await call('1',`battle/${bid7g}`,'POST',{action:'submit',key:'t:2',kind:'capture',targets:[tyraKey],inventoryId:9004,capturePool:7})).json();
assert.ok(specCap.pendingId,JSON.stringify(specCap));
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'resolve',id:specCap.pendingId,decision:'apply',forceCapture:true,reserve:true})).status,200);

// 7G.1b: Ripen richiede Master (ora che Unnerve non è più attivo)
assert.equal((await call('2',`battle/${bid7g}`,'POST',{action:'submit',key:'p:77',kind:'held'})).status,501);

const ripenChoice=(choice)=>call('1',`battle/${bid7g}`,'POST',{action:'ability_choice',key:'p:77',ability:'ripen',choice});
assert.equal((await ripenChoice('1000')).status,409);
assert.equal((await ripenChoice('4')).status,200);

// Exhaustion in the transformed form faints the base Pokémon only on encounter close.
const preExhaustion=megaBase(75);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'participant',key:'p:75',willDelta:-4})).status,200);
assert.equal(megaBase(75).hpCurrent,preExhaustion.hpCurrent);
assert.equal(megaBase(75).willCurrent,preExhaustion.willCurrent);
assert.equal((await call('1',`battle/${bid7g}`,'POST',{action:'end',outcome:'Test 7G completato'})).status,200);
const lucarioAfterEnd=(await (await call('1',`battle/${bid7g}`)).json()).battle.state.participants.find(p=>p.key==='p:75');
assert.equal(megaBase(75).hpCurrent,0);
assert.equal(lucarioAfterEnd.hp.current,0);
assert.equal(lucarioAfterEnd.will.current,preExhaustion.willCurrent);
assert.equal(lucarioAfterEnd.conditions.some(c=>c.id==='burn'),true);
assert.equal((await call('1',`battle/${bid7g}`,'DELETE')).status,200);
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(trainer2State));
sql.prepare("UPDATE bags SET items=?,token=? WHERE campaign='master' AND trainer=2").run(savedBagRow.items,savedBagRow.token);

// Modulo 7H: Critical automatici, precedenza reazioni, strumenti tenuti passivi (Avanzi, Fangopece, Focalnastro, Bitorzolelmo)
const b7hRes=await (await call('1','battle','POST',{name:'Test Arena 7H'})).json();
const bid7h=b7hRes.id;
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'SniperMon',species:'Inteleon',types:'water',hpMax:10,willMax:3,defense:1,team:'blu',initiative:6,abilities:['sniper'],heldItem:'Avanzi'})).status,200);
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'SashHelmet',species:'Ferrothorn',types:'grass/steel',hpMax:5,willMax:3,defense:1,team:'rossa',initiative:4,heldItem:'Focalnastro'})).status,200);
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'HelmetMon',species:'Garchomp',types:'dragon/ground',hpMax:10,willMax:3,defense:1,team:'rossa',initiative:3,heldItem:'Bitorzolelmo'})).status,200);
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'SludgeVictim',species:'Eevee',types:'normal',hpMax:6,willMax:3,defense:1,team:'rossa',initiative:2,heldItem:'Fangopece'})).status,200);
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'settings',combatRules:{actionLimit:5,damageMode:'maximum'}})).status,200);
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'start'})).status,200);
const p7h=(await (await call('1',`battle/${bid7h}`)).json()).battle.state.participants;
const sniperKey=p7h.find(p=>p.publicName==='SniperMon').key;
const sashKey=p7h.find(p=>p.publicName==='SashHelmet').key;
const helmKey=p7h.find(p=>p.publicName==='HelmetMon').key;
const sludgeKey=p7h.find(p=>p.publicName==='SludgeVictim').key;

// 7H.1: Critico automatico con Sniper (+3) + STAB (+1) + Focalnastro (salva da KO con 1 PS)
const critMove=await (await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sniperKey,kind:'move',label:'Idropompa',targets:[sashKey],move:{name:'Idropompa',type:'water',category:'special'},roll:{mode:'physical',pool:4,difficulty:1,faces:[6,6,6,6]}})).json();
const critDmg=await (await call('1',`battle/${bid7h}`,'POST',{action:'roll_damage',pendingId:critMove.pendingId,targetKey:sashKey,beforeDefense:4,defense:1})).json();
assert.equal(critDmg.damageBreakdown.stab,1);
assert.equal(critDmg.damageBreakdown.critical,3);
assert.equal(critDmg.damageBreakdown.fullPool,7); // 4+1+3-1=7
const critRes=await (await call('1',`battle/${bid7h}`,'POST',{action:'resolve',id:critMove.pendingId,decision:'hit'})).json();
assert.equal(critRes.applied[sashKey].after,1);
assert.equal(critRes.applied[sashKey].focusSash,true);

// 7H.2: Bitorzolelmo infligge 1 danno di rinculo su mossa fisica
// PHP blocca una seconda azione counted dello stesso pagante nello stesso turno
// (battle_routes.php:284-286): avancare il turno prima della seconda mossa.
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'advance_turn'})).status,200);
const physMove=await (await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sniperKey,kind:'move',label:'Azione',targets:[helmKey],move:{name:'Azione',type:'normal',category:'physical',contact:true}})).json();
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'resolve',id:physMove.pendingId,decision:'hit',successes:3,defense:1,category:'physical'})).status,200);
assert.equal((await (await call('1',`battle/${bid7h}`)).json()).battle.state.participants.find(p=>p.key===sniperKey).hp.current,9);

// 7H.3: Precedenza reazioni (reazione-1 non può rispondere a reazione-2 o reazione-tardiva-1; reazione-3 sì)
const parentReact=await (await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sashKey,kind:'react',label:'Reazione 2',targets:[sniperKey]})).json();
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sniperKey,kind:'react',label:'Reazione 1',reactionTo:parentReact.pendingId})).status,409);
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sniperKey,kind:'react',label:'Reazione 3',reactionTo:parentReact.pendingId})).status,200);
const lateParent=await (await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sashKey,kind:'react',label:'Reazione tardiva 1',targets:[sniperKey]})).json();
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'submit',key:sniperKey,kind:'react',label:'Reazione 4',reactionTo:lateParent.pendingId})).status,409);

while(true){
  const pending=(await (await call('1',`battle/${bid7h}`)).json()).battle.state.pending[0];
  if(!pending)break;
  assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'resolve',pendingId:pending.id,decision:'cancel'})).status,200);
}

// An entire initiative tour is not an end round: no healing, damage or round increment.
const beforeTurnTour=(await (await call('1',`battle/${bid7h}`)).json()).battle.state;
assert.equal((await call('2',`battle/${bid7h}`,'POST',{action:'advance_turn'})).status,404);
for(let i=0;i<4;i++)assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'advance_turn'})).status,200);
const afterTurnTour=(await (await call('1',`battle/${bid7h}`)).json()).battle.state;
assert.equal(afterTurnTour.round,beforeTurnTour.round);
assert.deepEqual(afterTurnTour.participants.map(p=>p.hp),beforeTurnTour.participants.map(p=>p.hp));
assert.deepEqual(afterTurnTour.effects,beforeTurnTour.effects);
// 7H.4: Fine round: Avanzi (+1 PS su SniperMon: 9->10) e Fangopece (-1 PS su non-Veleno: 6->5)
assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'next'})).status,200);
const afterRound=(await (await call('1',`battle/${bid7h}`)).json()).battle.state.participants;
assert.equal(afterRound.find(p=>p.key===sniperKey).hp.current,10);
assert.equal(afterRound.find(p=>p.key===sludgeKey).hp.current,5);

assert.equal((await call('1',`battle/${bid7h}`,'POST',{action:'end',outcome:'Test 7H completato'})).status,200);
assert.equal((await call('1',`battle/${bid7h}`,'DELETE')).status,200);

// Action reservations use the same ledger as resolution and cannot cross a round.
const ledger=(await (await call('1','battle','POST',{name:'Action ledger'})).json()).id;
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Ledger',hpMax:5,willMax:3,initiative:1})).status,200);
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'settings',combatRules:{actionLimit:1}})).status,200);
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'start'})).status,200);
const ledgerKey=(await (await call('1',`battle/${ledger}`)).json()).battle.state.participants[0].key;
const queue=()=>call('1',`battle/${ledger}`,'POST',{action:'submit',kind:'move',key:ledgerKey,move:{category:'support'}});
const firstQueue=(await (await queue()).json()).pendingId;
const secondQueue=(await (await queue()).json()).pendingId;
const precision={action:'roll_accuracy',pendingId:firstQueue,roll:{mode:'successes',pool:1,successes:1,difficulty:1}};
assert.equal((await call('1',`battle/${ledger}`,'POST',precision)).status,200);
assert.equal((await call('1',`battle/${ledger}`,'POST',{...precision,pendingId:secondQueue})).status,409);
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'next'})).status,409);
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'resolve',pendingId:firstQueue,decision:'cancel'})).status,200);
assert.equal((await call('1',`battle/${ledger}`,'POST',{...precision,pendingId:secondQueue})).status,200);
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'resolve',pendingId:secondQueue,decision:'confirm'})).status,200);
assert.equal((await queue()).status,409);
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'next'})).status,200);
const queuedAfterReset=await queue();
assert.equal(queuedAfterReset.status,200);
await call('1',`battle/${ledger}`,'POST',{action:'resolve',pendingId:(await queuedAfterReset.json()).pendingId,decision:'cancel'});
assert.equal((await call('1',`battle/${ledger}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${ledger}`,'DELETE')).status,200);

// Production snapshots keep immutable profiles separate from mutable roster vitals.
const metadataRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
metadataRoster.pokemon.push({mega:false,values:{dbId:80,hpCurrent:7,hpMax:8,willCurrent:3,willMax:4,isReserve:false}});
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(metadataRoster));
sql.prepare("INSERT INTO holders(campaign,trainer,pokemon,name,blocked) VALUES ('master',2,80,'ProfileMon',NULL)").run();
sql.prepare("INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) VALUES ('master',80,0,0,?,'Secret Master profile note')")
  .run(JSON.stringify({dbId:80,name:'ProfileMon',species:'Squirtle',types:'Acqua',stats:{dex:3,spe:4,ins:2},skills:{channel:1,athletic:1},derived:{defense:3,specialDefense:2},
    abilities:[{id:8001,name:'Acquaiuto',slug:'torrent',isActive:false}],
    moves:[{id:8002,moveId:880,name:'Pistolacqua',type:'Acqua',category:'Speciale',accuracyFormula:'Destrezza + Canalizzazione',damageFormula:'Speciale + Potenza',isLearned:true,isPrepared:true}]}));
sql.prepare("INSERT INTO teaching_moves(id,category,power) VALUES (880,'Speciale','2')").run();
sql.prepare('INSERT INTO battle_move_catalog VALUES (?,?)').run(880,JSON.stringify({id:880,power:'2',reaction:null,properties_text:null}));
// Use the same catalogue profiles as the import, with distinct per-card move IDs.
{
  sql.exec('SAVEPOINT scene_moves');
  const catalogue=(await import('../packages/mosse-v2-v3/completamento/01_profili.json',{with:{type:'json'}})).default;
  const moves=new Map();
  for(const record of catalogue.filter(r=>['taunt','torment','imprison','last-resort','power-swap','skill-swap','conversion','grudge','thrash','future-sight'].includes(r.slug))){
    const base=record.mechanics.mechanics[0];
    const moveId=record.id+100000;
    sql.prepare('INSERT INTO battle_move_catalog VALUES (?,?)').run(moveId,JSON.stringify({id:moveId,slug:record.slug,
      name_it:record.name,target:record.target,mechanics_json:JSON.stringify(record.mechanics)}));
    moves.set(record.slug,{moveId,name:record.name,category:base.category,isPrepared:true,isLearned:true});
  }
  const wishProfile=(await import('../packages/mosse-v2-v3/v6/04_profili_runtime.json',{with:{type:'json'}})).default.find(p=>p.slug==='wish');
  sql.prepare('INSERT INTO battle_move_catalog VALUES (?,?)').run(100258,JSON.stringify({id:100258,slug:'wish',
    target:'Chi la usa o un alleato',mechanics_json:JSON.stringify(wishProfile.mechanics)}));
  moves.set('wish',{moveId:100258,name:'Desiderio',category:'Supporto',accuracyFormula:'Volontà + Canalizzazione',isPrepared:true,isLearned:true});
  const id=(await (await call('1','battle','POST',{name:'Restrizioni'})).json()).id;
  const post=async(body,status=200)=>{
    const res=await call('1','battle/'+id,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,175));
    return data;
  };
  const raw=()=>JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=?').get(id).state_json);
  const a=71031,b=71032,c=71033;
  const ids=new Map();
  for(const [pid,slug,learned] of [[a,'torrent',['torment','taunt','imprison','skill-swap','power-swap','conversion','thrash','future-sight']],
    [b,'insomnia',['taunt','power-swap','grudge','wish']],[c,'torrent',['last-resort','conversion']]]){
    const profile={dbId:pid,name:slug+pid,rank:'Rookie',types:'Normal',stats:{str:pid===a?2:5,spe:3,dex:3,ins:5},
      socialStats:{clever:5,tough:5,cute:5},skills:{channel:2,brawl:3},loyalty:0,hpMax:10,hpCurrent:10,willMax:5,willCurrent:5,
      hpPercent:100,statusCondition:'',abilities:[{id:pid,name:slug,slug}],
      moves:learned.map((name,index)=>{
        const id=pid*10+index;
        ids.set(pid+name,id);
        return {...moves.get(name),id};
      })};
    sql.prepare("INSERT INTO admin_pokemon VALUES ('master',?,?)").run(pid,JSON.stringify(profile));
    sql.prepare("INSERT INTO wild_profiles VALUES ('master',?,1,0,?,NULL)").run(pid,JSON.stringify(profile));
    await post({action:'add',kind:'pokemon',pokemonId:pid,team:pid===a?'blue':'red'});
    await post({action:'select_ability',pokemonId:pid,abilityId:pid});
  }
  await post({action:'settings',combatRules:{autoPass:false,autoRoll:false}});
  await post({action:'start'});
  const play=async(pid,name,against,decision='confirm')=>{
    const denied=decision==='blocked';
    const result=await post({action:'submit',kind:'move',moveId:ids.get(pid+name),key:'p:'+pid,
      targets:['p:'+against],roll:{mode:'successes',successes:4}},denied?409:200);
    if(denied)return assert.equal(result.code,'MOVE_RESTRICTED');
    await post({action:'resolve',decision,pendingId:result.pendingId});
  };
  await play(a,'torment',b);
  await play(b,'power-swap',a);
  assert.equal(raw().closeout[a].statOffsets.str,3);
  assert.equal(raw().closeout[b].statOffsets.str,-3);
  await play(c,'conversion',c,'cancel');
  await play(c,'last-resort',a,'blocked');
  await play(c,'conversion',c);
  assert.notEqual(raw().participants['p:'+c].types,'Normal');
  // PHP already_acted (battle_routes.php:284-287): the same key cannot act twice in one
  // turnSequence; advance the initiative turn between charged actions of the same participant.
  await post({action:'advance_turn'});
  await play(c,'last-resort',a,'cancel');
  await post({action:'next'});
  await play(b,'power-swap',a,'blocked');
  await play(b,'taunt',a,'cancel');
  await play(a,'skill-swap',b);
  assert.ok(raw().participants['p:'+a].abilities.includes('insomnia'));
  await post({action:'advance_turn'});
  await play(a,'imprison',a);
  await play(b,'taunt',a,'blocked');
  await post({action:'participant',key:'p:'+a,active:false});
  await play(b,'taunt',c);
  await play(c,'conversion',c,'blocked');
  for(let n=0;n<3;n++)await post({action:'next'});
  await play(c,'conversion',c,'blocked');
  await post({action:'next'});
  await play(c,'conversion',c,'cancel');
  // Future Sight ignores cover and follows the original side after withdrawal.
  await post({action:'participant',key:'p:'+a,active:true});
  await post({action:'field',key:'shelter',kind:'Copertura',presetId:'cover-full',protectedKey:'p:'+b});
  const attack=async(pid,name,against)=>{
    const targetKey='p:'+against;
    const {pendingId}=await post({action:'submit',kind:'move',moveId:ids.get(pid+name),key:'p:'+pid,
      targets:[targetKey],roll:{mode:'successes',successes:4}});
    const {damage}=await post({action:'roll_damage',pendingId,targetKey,roll:{mode:'successes',successes:2}});
    await post({action:'resolve',decision:'confirm',pendingId});
    return damage;
  };
  const damage=await attack(a,'future-sight',b);
  assert.ok(damage>0);
  assert.equal(raw().participants['p:'+b].hpCurrent,10);
  assert.equal(raw().closeoutDelayed[0].damage,damage);
  await post({action:'participant',key:'p:'+b,active:false});
  const next={action:'next',requestId:'future-sight-retry'};
  await post(next);
  await post(next);
  assert.equal(raw().participants['p:'+c].hpCurrent,10-damage);
  assert.equal(raw().closeoutDelayed.length,0);
  await attack(a,'thrash',c);
  assert.equal(raw().closeout[a].fury,'thrash');
  await post({action:'next'});
  assert.equal(raw().closeout[a].fury,undefined);
  assert.ok(raw().conditions['p:'+a].confusion);
  await post({action:'participant',key:'p:'+b,active:true});
  await post({action:'field',key:'shelter',remove:true});
  await post({action:'participant',key:'p:'+b,hpDelta:-4});
  const wish=await post({action:'submit',kind:'move',moveId:ids.get(b+'wish'),key:'p:'+b,
    targets:['p:'+b],roll:{mode:'successes',successes:3}});
  await post({action:'resolve',decision:'confirm',pendingId:wish.pendingId,activateHealing:true});
  assert.equal(raw().participants['p:'+b].hpCurrent,6);
  assert.equal(raw().participants['p:'+b].willCurrent,4);
  await post({action:'next'});
  assert.equal(raw().participants['p:'+b].hpCurrent,9);
  await play(b,'grudge',a);
  assert.equal(raw().participants['p:'+b].hpCurrent,0);
  assert.equal(raw().participants['p:'+a].willCurrent,0);
  assert.equal(raw().closeout[a].grudgeDifficulty,1);
  await post({action:'next'});
  assert.equal(raw().participants['p:'+a].hpCurrent,0);
  await post({action:'end'});
  assert.equal(raw().closeout,undefined);
  assert.equal(raw().participants['p:'+c].types,'Normal');
  assert.ok(raw().participants['p:'+a].abilities.includes('torrent'));
  sql.exec('ROLLBACK TO scene_moves; RELEASE scene_moves');
}

// Canonical V6 profiles must go through the Worker, including the split multi-target resolution.
{
  sql.exec('SAVEPOINT advanced_moves');
  const catalogue=(await import('../packages/mosse-v2-v3/v6/04_profili_runtime.json',{with:{type:'json'}})).default;
  const moves=new Map();
  for(const [slug,target] of Object.entries({
    stockpile:'Chi la usa',swallow:'Chi la usa','aqua-ring':'Chi la usa',ingrain:'Chi la usa',
    'purify':'Un nemico o un alleato','lunar-blessing':'Un nemico',
    'pain-split':'Un nemico','jungle-healing':'Chi la usa e gli alleati','heal-block':'Un nemico',
    'secret-power':'Un nemico','magma-storm':'Un nemico','sappy-seed':'Un nemico','nature-s-power':'Un nemico'
  })){
    const profile=catalogue.find(r=>r.slug===slug),moveId=110000+profile.id;
    sql.prepare('INSERT INTO battle_move_catalog VALUES (?,?)').run(moveId,JSON.stringify({id:moveId,slug,target,
      name_it:slug,mechanics_json:JSON.stringify(profile.mechanics)}));
    const hit=['secret-power','magma-storm','sappy-seed','nature-s-power'].includes(slug);
    moves.set(slug,{moveId,id:moveId,name:slug,category:hit?'Speciale':'Supporto',accuracyFormula:'Volontà + Canalizzazione',
      ...(hit?{type:'Normale',damageFormula:'Speciale + 2',power:2}:{}),isPrepared:true,isLearned:true});
  }
  const id=(await (await call('1','battle','POST',{name:'V6'})).json()).id;
  const post=async(body,status=200)=>{
    const res=await call('1','battle/'+id,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,175));
    return data;
  };
  const raw=()=>JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=?').get(id).state_json);
  const a='p:72101',b='p:72102',c='p:72103';
  for(const pid of [72101,72102,72103]){
    const profile={dbId:pid,name:'v6'+pid,rank:'Rookie',types:'Normal',stats:{str:3,spe:3,dex:3,ins:5},
      socialStats:{clever:5,tough:5,cute:5},skills:{channel:2,brawl:3},loyalty:0,hpMax:20,hpCurrent:20,
      willMax:8,willCurrent:8,hpPercent:100,statusCondition:'',abilities:[{id:pid,name:'Torrent',slug:'torrent'}],
      moves:[...moves.values()].map(m=>({...m,id:m.id+pid*1000}))};
    sql.prepare("INSERT INTO admin_pokemon VALUES ('master',?,?)").run(pid,JSON.stringify(profile));
    sql.prepare("INSERT INTO wild_profiles VALUES ('master',?,1,0,?,NULL)").run(pid,JSON.stringify(profile));
    await post({action:'add',kind:'pokemon',pokemonId:pid,team:pid===72102?'red':'blue'});
    await post({action:'select_ability',pokemonId:pid,abilityId:pid});
  }
  await post({action:'settings',combatRules:{autoPass:false,autoRoll:false}});
  await post({action:'start'});
  const submit=async(key,slug,targets=[key],opts={},expected=200)=>{
    const moveId=moves.get(slug).id+Number(key.slice(2))*1000;
    return post({action:'submit',kind:'move',moveId,key,targets,roll:{mode:'successes',successes:4},...opts},expected);
  };
  const resolve=(pendingId,opts={},status=200)=>post({action:'resolve',decision:'confirm',pendingId,...opts},status);
  const mon=key=>raw().participants[key];
  await submit(a,'swallow',[a],{},409);
  await post({action:'participant',key:a,hpDelta:-11});
  await resolve((await submit(a,'stockpile')).pendingId);
  // PHP move-reuse rule (battle_routes.php:278-281): the same move cannot be used twice
  // in one round unless it carries repeat properties; V6 stockpile has none.
  await submit(a,'stockpile',[a],{},409);
  assert.equal(raw().combatEffects[a].stockpile,1);
  assert.equal(raw().combatEffects[a].traits.defense.up,1);
  await post({action:'advance_turn'});
  await resolve((await submit(a,'swallow')).pendingId,{activateHealing:true});
  assert.equal(mon(a).hpCurrent,14);
  assert.equal(mon(a).willCurrent,7);
  assert.equal(raw().combatEffects[a].stockpile,undefined);
  await post({action:'next'});
  await resolve((await submit(a,'ingrain')).pendingId,{activateHealing:true});
  await post({action:'advance_turn'});
  await resolve((await submit(a,'aqua-ring')).pendingId,{activateHealing:true});
  // Same-move reuse within a round is blocked by PHP (battle_routes.php:278-281).
  await submit(a,'aqua-ring',[a],{},409);
  assert.equal(mon(a).willCurrent,5);
  for(let n=0;n<2;n++)await post({action:'next',requestId:'v6-regeneration-next'});
  assert.equal(mon(a).hpCurrent,16);
  await post({action:'participant',key:c,hpDelta:-2});
  const group=(await submit(c,'jungle-healing',[c,a])).pendingId;
  await resolve(group,{targetKey:c,activateHealing:true});
  await resolve(group,{targetKey:a,activateHealing:true});
  assert.equal(mon(c).willCurrent,7);
  assert.equal(mon(c).hpCurrent,19);
  assert.equal(mon(a).hpCurrent,17);
  await resolve((await submit(b,'heal-block',[a])).pendingId);
  await post({action:'next'});
  assert.equal(mon(a).hpCurrent,17);
  await post({action:'participant',key:c,hpDelta:-10});
  const split=(await submit(c,'pain-split',[b])).pendingId;
  await resolve(split,{activateHealing:true,v6Amount:4},409);
  assert.equal(mon(c).willCurrent,7);
  await resolve(split,{activateHealing:true,v6Amount:3});
  assert.equal(mon(c).hpCurrent,12);
  assert.equal(mon(b).hpCurrent,17);
  await post({action:'condition_edit',key:b,condition:'paralysis'});
  await resolve((await submit(a,'purify',[b])).pendingId,{activateHealing:false});
  assert.equal(raw().conditions[b]?.paralysis,undefined);
  assert.equal(mon(a).willCurrent,5);
  await post({action:'advance_turn'});
  const lunar=(await submit(c,'lunar-blessing',[b])).pendingId;
  await resolve(lunar,{activateHealing:true,v6Target:b},409);
  await resolve(lunar,{activateHealing:true,v6Target:c});
  assert.equal(mon(c).hpCurrent,17);
  assert.equal(raw().combatEffects[b].v6LunarPenalty,true);
  await post({action:'advance_turn'});
  const nature=await submit(a,'nature-s-power',[b],{environment:'water'});
  assert.equal(raw().pending[nature.pendingId].move.type,'water');
  await post({action:'resolve',decision:'cancel',pendingId:nature.pendingId});
  await submit(a,'secret-power',[b],{},409);
  await submit(a,'sappy-seed',[b],{evolutionStage:'final'},409);
  const attack=async(slug,extra={})=>{
    const {pendingId}=await submit(a,slug,[b],extra);
    await post({action:'roll_damage',pendingId,targetKey:b,roll:{mode:'successes',successes:1}});
    return pendingId;
  };
  const secret=await attack('secret-power',{environment:'desert'});
  await resolve(secret,{},409);
  assert.equal(mon(b).hpCurrent,17);
  await resolve(secret,{v6Condition:'burn'});
  await post({action:'advance_turn'});
  await resolve(await attack('magma-storm'));
  assert.equal(raw().effects['magma-storm:'+b].rounds,4);
  await post({action:'advance_turn'});
  await resolve(await attack('sappy-seed',{evolutionStage:'not-final'}),{activateHealing:true});
  assert.equal(mon(a).willCurrent,4);
  assert.equal(raw().effects['sappy-seed:'+b].rounds,1);
  await post({action:'next'});
  assert.equal(raw().effects['sappy-seed:'+b],undefined);
  assert.equal(raw().effects['magma-storm:'+b].rounds,3);
  assert.equal(raw().effects['magma-storm:'+b].lastTickRound,raw().round-1);
  await post({action:'end'});
  assert.equal(raw().effects['magma-storm:'+b],undefined);
  assert.equal(raw().combatEffects[a]?.v6Regeneration,undefined);
  sql.exec('ROLLBACK TO advanced_moves; RELEASE advanced_moves');
}

// Canonical dances copy the accuracy result once and use the dancer's own stats.
{
  sql.exec('SAVEPOINT battle_followups');
  const profile={dbId:71077,name:'Danzatore',rank:'Rookie',types:'Normal',stats:{spe:2},
    hpMax:9,hpCurrent:9,willMax:4,willCurrent:3,hpPercent:100,statusCondition:'',
    abilities:[{id:711,name:'Sincrodanza',slug:'dancer'}]};
  sql.prepare("INSERT INTO admin_pokemon VALUES ('master',71077,?)").run(JSON.stringify(profile));
  sql.prepare("INSERT INTO wild_profiles VALUES ('master',71077,1,0,?,NULL)").run(JSON.stringify(profile));
  const book=sql.prepare('UPDATE battle_move_catalog SET record=? WHERE id=880');
  book.run(JSON.stringify({id:880,name_en:'Test Dance',slug:'test-dance',name_it:'Danza di prova',target:'Chi la usa',power:'2'}));
  const id=(await (await call('1','battle','POST',{name:'Sincrodanza'})).json()).id;
  const path='battle/'+id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,path,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async()=>(await (await call('1',path)).json()).battle.state;
  const key='p:71077';
  await post({action:'add',kind:'pokemon',pokemonId:71077,team:'red'});
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'select_ability',pokemonId:71077,abilityId:711});
  await selectOwnedBattleAbilities(id);
  await post({action:'settings',combatRules:{autoPass:false,autoRoll:false}});
  await post({action:'start'});
  const shot={action:'submit',kind:'move',moveId:8002,key:'p:80',targets:['p:80'],roll:{mode:'successes',successes:3}};
  const first=await post(shot);
  await post({action:'resolve',decision:'confirm',pendingId:first.pendingId,successes:0});
  const dancer=async()=>(await view()).participants.find(p=>p.key===key);
  assert.ok((await dancer()).abilityChoices.dancer.options[key]);
  await post({action:'advance_turn'},409);
  const dance={action:'ability_choice',key,ability:'dancer',choice:key};
  await post({...dance,choice:'p:80'},409);
  await post(dance,403,'2');
  const copy=await post(dance);
  const pending=(await view()).pending.find(p=>p.id===copy.pendingId);
  assert.equal(pending.roll.successes,3);
  assert.equal(pending.damageBase,4);
  await post({action:'resolve',decision:'confirm',pendingId:copy.pendingId,successes:0});
  assert.equal((await dancer()).roundActions,0);
  // PHP move-reuse rule (battle_routes.php:278-281): the same move cannot be used twice
  // in one round; p:80's re-submit is rejected and the dance offer stays cleared.
  await post(shot,409);
  assert.equal((await dancer()).abilityChoices.dancer,undefined);
  await post({action:'next'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Melma',abilities:['liquid-ooze'],team:'red',hpMax:15});
  const victim=(await view()).participants.find(p=>p.name==='Melma').key;
  const attacker=async()=>(await view()).participants.find(p=>p.key==='p:80').hp.current;
  const before=await attacker();
  const drain={kind:'drain',recipient:'user',numerator:1,denominator:2,rounding:'floor',source:'directDamageApplied',willCost:0};
  book.run(JSON.stringify({id:880,name_en:'Drain',slug:'drain',target:'Un nemico',power:'2',
    mechanics_json:JSON.stringify({version:1,mechanics:[drain]})}));
  const siphon=await post({...shot,targets:[victim],roll:{mode:'successes',successes:4}});
  await post({action:'roll_damage',pendingId:siphon.pendingId,targetKey:victim,roll:{mode:'successes',successes:4}});
  await post({action:'resolve',decision:'confirm',pendingId:siphon.pendingId});
  const lost=15-(await view()).participants.find(p=>p.key===victim).hp.current;
  assert.ok(lost>=2);
  assert.equal(await attacker(),before-Math.floor(lost/2));
  await post({action:'next'});
  sql.exec("UPDATE profiles SET profile=json_set(profile,'$.moves[0].category','Supporto') WHERE campaign='master' AND pokemon=80");
  const caster=async()=>(await view()).participants.find(p=>p.key==='p:80');
  const use=async()=>post({...shot,targets:[victim],roll:{mode:'successes',successes:3}});
  const sap={version:1,mechanics:[{kind:'phaseSix',move:'strength-sap'}]};
  const debuff={version:1,groups:[{id:'g1',recipient:'resolved_target',chanceDice:0,rollScope:'per_recipient',
    effects:[{kind:'stat',stat:'str',amount:-1}]}]};
  book.run(JSON.stringify({id:880,name_en:'Strength Sap',slug:'strength-sap',target:'Un bersaglio',
    mechanics_json:JSON.stringify(sap),effects_json:JSON.stringify(debuff)}));
  const declined=await use();
  assert.equal((await view()).pending[0].mechanismV6,'strength-sap');
  await post({action:'resolve',decision:'confirm',pendingId:declined.pendingId,activateHealing:false});
  assert.equal((await caster()).will.current,3);
  // Same-move reuse needs a fresh round in PHP (battle_routes.php:278-281).
  await post({action:'next'});
  const sapHp=await attacker();
  const accepted=await use();
  await post({action:'resolve',decision:'confirm',pendingId:accepted.pendingId,activateHealing:true});
  assert.equal((await caster()).will.current,2);
  assert.equal(await attacker(),sapHp-1);
  await post({action:'next'});
  const seed={kind:'leechSeed',duration:'scene',willCost:1,damageDice:2,damageType:'typeless',ignoreDefense:true,
    immuneType:'grass',healPerDamage:1,healRequiresActiveSource:true,removeOnTargetWithdraw:true};
  book.run(JSON.stringify({id:880,name_en:'Leech Seed',slug:'leech-seed',target:'Un bersaglio',
    mechanics_json:JSON.stringify({version:1,mechanics:[seed]})}));
  for(let n=0;n<2;n++){
    if(n===1)await post({action:'next'});
    const cast=await use();
    assert.ok((await view()).pending[0].fieldChoices.seed);
    await post({action:'resolve',decision:'confirm',pendingId:cast.pendingId,fieldChoices:{seed:true}});
    assert.equal((await caster()).will.current,1);
  }
  const seeded=async()=>(await view()).effects.filter(e=>e.name==='Parassiseme');
  assert.equal((await seeded()).length,1);
  const victimHp=async()=>(await view()).participants.find(p=>p.key===victim).hp.current;
  const seedBefore=[await attacker(),await victimHp()];
  const next={action:'next',requestId:'seed-round-replayed'};
  await post(next);
  await post(next);
  const taken=seedBefore[1]-await victimHp();
  assert.ok(taken>=0&&taken<=2);
  assert.equal(await attacker(),seedBefore[0]-taken);
  await post({action:'participant',key:victim,active:false});
  assert.equal((await seeded()).length,0);
  await post({action:'add',kind:'pokemon',custom:true,name:'Erba',types:'Erba',team:'red',hpMax:8});
  const grass=(await view()).participants.find(p=>p.name==='Erba').key;
  const immune=await post({...shot,targets:[grass],roll:{mode:'successes',successes:2}});
  await post({action:'resolve',decision:'confirm',pendingId:immune.pendingId,fieldChoices:{seed:true}});
  assert.equal((await seeded()).length,0);
  assert.equal((await caster()).will.current,1);
  sql.exec('ROLLBACK TO battle_followups; RELEASE battle_followups');
}

// Ability priority beats numeric initiative. Truant rolls only on alternating turns.
{
  sql.exec('SAVEPOINT battle_round_abilities');
  const id=(await (await call('1','battle','POST',{name:'Ordine e abilità'})).json()).id;
  const path='battle/'+id;
  const post=async(body,status=200)=>{
    const res=await call('1',path,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async()=>(await (await call('1',path)).json()).battle.state;
  for(const [pid,slug,initiative] of [[71111,'truant',6],[71112,'stall',10],[71113,'speed-boost',1],[71114,'primordial-sea',0]]){
    const profile={dbId:pid,name:slug,rank:'Rookie',types:pid===71114?'Water':'Normal',stats:{dex:2,vit:0},loyalty:0,
      hpMax:9,hpCurrent:9,willMax:4,willCurrent:3,hpPercent:100,statusCondition:'',
      abilities:[{id:pid,name:slug,slug}]};
    sql.prepare("INSERT INTO admin_pokemon VALUES ('master',?,?)").run(pid,JSON.stringify(profile));
    sql.prepare("INSERT INTO wild_profiles VALUES ('master',?,1,0,?,NULL)").run(pid,JSON.stringify(profile));
    await post({action:'add',kind:'pokemon',pokemonId:pid,team:pid===71111?'blue':'red',initiative});
    await post({action:'select_ability',pokemonId:pid,abilityId:pid});
  }
  await post({action:'settings',combatRules:{autoPass:false,autoRoll:false}});
  await post({action:'start'});
  const key='p:71111';
  const opening=await view();
  assert.equal(opening.activeKey,key);
  assert.ok(Object.values(opening.effects).some(e=>e.name==='Temporale'));
  assert.equal(opening.participants.find(p=>p.key===key).hp.current,7);
  assert.equal(opening.participants.find(p=>p.key==='p:71114').hp.current,9);
  await post({action:'participant',key:'p:71114',active:false});
  assert.equal(Object.values((await view()).effects).some(e=>e.name==='Temporale'),false);
  const move={action:'submit',kind:'move',key,move:{category:'support'}};
  await post(move,409);
  await post(move,409);
  await post({action:'advance_turn'});
  assert.equal((await view()).activeKey,'p:71113');
  await post({action:'next'});
  const state=await view();
  assert.equal(state.activeKey,key);
  assert.equal(state.participants.find(p=>p.key==='p:71113').pokemon.stats.dex,3);
  const accepted=await post(move);
  await post({action:'resolve',pendingId:accepted.pendingId,decision:'cancel'});
  await post({action:'settings',combatRules:{autoPass:true,autoRoll:false}});
  await post({action:'next'});
  assert.equal((await view()).activeKey,'p:71113');
  sql.exec('ROLLBACK TO battle_round_abilities; RELEASE battle_round_abilities');
}

// Before initiative, opposed ambush ties favor the defender. Only a winning
// ambusher gets a single free move, then the ordinary order starts at its head.
{
  sql.exec('SAVEPOINT battle_ambush');
  const id=(await (await call('1','battle','POST',{name:'Imboscata'})).json()).id;
  const path='battle/'+id;
  const post=async(body,status=200)=>{
    const res=await call('1',path,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async()=>(await (await call('1',path)).json()).battle.state;
  await post({action:'add',kind:'pokemon',custom:true,name:'Avversario',team:'red'});
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await selectOwnedBattleAbilities(id);
  await post({action:'settings',combatRules:{autoPass:false,autoRoll:false}});
  const key='p:80',target=(await view()).participants.find(p=>p.key!==key).key;
  const declare={action:'submit',kind:'ambush',key,targets:[target],roll:{mode:'successes',successes:2,pool:99,automatic:99}};
  const oppose=n=>({[target]:{mode:'successes',successes:n,pool:3}});
  await post({...declare,roll:{mode:'successes',successes:99,pool:99}},400);
  const tie=await post(declare);
  assert.equal(tie.roll.pool,3);
  assert.equal(tie.roll.automatic,0);
  await post({action:'start'},409);
  await post({action:'participant',key,initiative:8},409);
  await post({action:'resolve',decision:'confirm',pendingId:tie.pendingId,opposition:oppose(2)});
  assert.equal((await view()).ambush,null);
  const win={action:'resolve',decision:'confirm',pendingId:(await post(declare)).pendingId,opposition:oppose(1),requestId:'ambush-confirm'};
  await post(win);
  await post(win);
  await post({action:'start'});
  assert.equal((await view()).activeKey,key);
  await post({action:'next'},409);
  const move={action:'submit',kind:'move',targets:[target],key,roll:{mode:'successes',successes:1,pool:2}};
  await post({...move,key:target,targets:[key]},409);
  const attack=await post(move);
  await post({...move,key:target,kind:'evade',reactionTo:attack.pendingId},409);
  await post({action:'resolve',pendingId:attack.pendingId,decision:'miss'});
  await post(move,409);
  await post({action:'advance_turn'});
  const after=await view();
  assert.equal(after.ambush,null);
  assert.equal(after.round,1);
  assert.equal(after.participants.find(p=>p.key===key).roundActions,0);
  await post({action:'participant',key,initiative:8});
  await post(declare,409);
  sql.exec('ROLLBACK TO battle_ambush; RELEASE battle_ambush');
}

const profileBattle=(await (await call('1','battle','POST',{name:'Canonical profile'})).json()).id;
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
const profileView=(await (await call('2',`battle/${profileBattle}`)).json()).battle;
assert.equal(profileView.state.participants[0].publicName,'ProfileMon');
assert.equal(profileView.state.participants[0].pokemon.derived.defense,3);
assert.equal(profileView.state.participants[0].pokemon.hpCurrent,7);
assert.equal(profileView.state.participants[0].pokemon.masterNotes,undefined);
assert.equal(profileView.state.abilitySelection.find(r=>r.pokemonId===80).options[0].id,8001);
assert.equal((await call('2',`battle/${profileBattle}`,'POST',{action:'select_ability',pokemonId:80,abilityId:8001})).status,200);
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'start'})).status,200);
assert.equal((await call('2',`battle/${profileBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:999999})).status,409);
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'settings',combatRules:{damageMode:'maximum'}})).status,200);
const canonicalMove=(await (await call('2',`battle/${profileBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002,targets:['p:80'],roll:{mode:'successes',pool:100,successes:1,automatic:99,difficulty:1},
  move:{name:'Forged',category:'support',power:100}})).json()).pendingId;
const canonicalPending=(await (await call('1',`battle/${profileBattle}`)).json()).battle.state.pending.find(p=>p.id===canonicalMove);
assert.equal(canonicalPending.move.name,'Pistolacqua');
assert.equal(canonicalPending.move.category,'Speciale');
assert.equal(canonicalPending.move.power,2);
assert.equal(canonicalPending.roll.pool,4);
assert.equal(canonicalPending.roll.successes,1);
assert.equal(canonicalPending.accuracyBase,4);
assert.equal(canonicalPending.damageBase,6);
const defenseSettingsBefore=sql.prepare("SELECT settings FROM rules WHERE campaign='master'").get()?.settings??null;
if(defenseSettingsBefore===null)sql.exec("INSERT INTO rules VALUES ('master','{}')");
const defenseEffectsBefore=sql.prepare("SELECT effects FROM campaign_clock WHERE campaign='master'").get().effects;
sql.exec("UPDATE rules SET settings=json_set(settings,'$.defenseMode','separate') WHERE campaign='master'");
sql.prepare("INSERT INTO defensive_traits VALUES ('master',80,'separate',3,1,10,10),('master',80,'tabletop',4,4,10,10)").run();
sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(JSON.stringify([...JSON.parse(defenseEffectsBefore),
  {pokemon_id:80,state:'active',expire_hour:null,effect_json:JSON.stringify({type:'campaignTrait',stat:'specialDefense',amount:1})}]));
const canonicalDamage=await (await call('1',`battle/${profileBattle}`,'POST',{action:'roll_damage',pendingId:canonicalMove,targetKey:'p:80'})).json();
assert.equal(canonicalDamage.damageBreakdown.basePool,6);
assert.equal(canonicalDamage.damageBreakdown.fullPool,5); // Special defense 2, STAB +1
assert.equal(canonicalDamage.damageBreakdown.defense,2); // baseline 1 + campaign effect 1
sql.exec("UPDATE rules SET settings=json_set(settings,'$.defenseMode','tabletop') WHERE campaign='master'");
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'resolve',pendingId:canonicalMove,decision:'confirm'})).status,409);
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'resolve',pendingId:canonicalMove,decision:'cancel'})).status,200);
const tabletopMove=(await (await call('2',`battle/${profileBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002,targets:['p:80'],deferAccuracy:true})).json()).pendingId;
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'roll_damage',pendingId:tabletopMove,targetKey:'p:80'})).status,409);
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'roll_accuracy',pendingId:tabletopMove,roll:{mode:'successes',pool:4,successes:1,difficulty:1}})).status,200);
const tabletopDamage=await (await call('1',`battle/${profileBattle}`,'POST',{action:'roll_damage',pendingId:tabletopMove,targetKey:'p:80'})).json();
assert.equal(tabletopDamage.damageBreakdown.defense,5); // tabletop 4 + same effect 1
assert.equal(tabletopDamage.damageBreakdown.fullPool,2);
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'resolve',pendingId:tabletopMove,decision:'confirm'})).status,200);


assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(p=>p.values.dbId===80).values.name,undefined);
assert.equal((await call('1',`battle/${profileBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${profileBattle}`,'DELETE')).status,200);
if(defenseSettingsBefore===null)sql.exec("DELETE FROM rules WHERE campaign='master'");
else sql.prepare("UPDATE rules SET settings=? WHERE campaign='master'").run(defenseSettingsBefore);
sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(defenseEffectsBefore);

// Explicit targets cannot reveal hidden subjects or apply a hit more than once.
const statusRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
statusRoster.pokemon.find(p=>p.values.dbId===80).values.statusCondition='Paralisi, Confusione, Nota narrativa';
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(statusRoster));
const targetingBattle=(await (await call('1','battle','POST',{name:'Target authorizations'})).json()).id;
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Hidden target',visible:false,hpMax:5,team:'rossa'})).status,200);
await selectOwnedBattleAbilities(targetingBattle);
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'start'})).status,200);
const initialConditions=(await (await call('1',`battle/${targetingBattle}`)).json()).battle.state.participants.find(p=>p.key==='p:80').conditions;
assert.equal(initialConditions.some(c=>c.id==='paralysis'),true);
assert.equal(initialConditions.some(c=>c.id==='confusion'),true);
assert.equal((await call('2',`battle/${targetingBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'paralysis',remove:true})).status,403);
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'paralysis',remove:true})).status,200);
const hpBeforeCondition=(await (await call('1',`battle/${targetingBattle}`)).json()).battle.state.participants.find(p=>p.key==='p:80').hp.current;
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'poison'})).status,200);
assert.equal((await (await call('1',`battle/${targetingBattle}`)).json()).battle.state.participants.find(p=>p.key==='p:80').hp.current,hpBeforeCondition-2);
const savedStatus=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(p=>p.values.dbId===80).values.statusCondition;
assert.equal(savedStatus.includes('Paralisi'),false);
assert.equal(savedStatus.includes('Avvelenamento'),true);
const hiddenKey=(await (await call('1',`battle/${targetingBattle}`)).json()).battle.state.participants.find(p=>p.publicName==='Hidden target').key;
const targetRequest={action:'submit',kind:'move',key:'p:80',move:{category:'support'}};
assert.equal((await call('2',`battle/${targetingBattle}`,'POST',{...targetRequest,targets:[hiddenKey]})).status,404);
assert.equal((await call('2',`battle/${targetingBattle}`,'POST',{...targetRequest,targets:['p:80','p:80']})).status,400);
assert.equal((await call('2',`battle/${targetingBattle}`,'POST',{...targetRequest,targets:['missing']})).status,404);
const parentAction=(await (await call('2',`battle/${targetingBattle}`,'POST',{...targetRequest,targets:['p:80']})).json()).pendingId;
const evadeAction=(await (await call('2',`battle/${targetingBattle}`,'POST',{action:'submit',kind:'evade',key:'p:80',reactionTo:parentAction})).json()).pendingId;
assert.ok(evadeAction);
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'resolve',pendingId:parentAction,decision:'confirm'})).status,409);
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'resolve',pendingId:parentAction,decision:'cancel'})).status,200);
assert.equal((await (await call('1',`battle/${targetingBattle}`)).json()).battle.state.pending.length,0);
assert.equal((await call('1',`battle/${targetingBattle}`,'POST',{action:'end'})).status,200);
const afterBattleStatus=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(p=>p.values.dbId===80).values.statusCondition;
assert.equal(afterBattleStatus.includes('Confusione'),false);
assert.equal(afterBattleStatus.includes('Avvelenamento'),true);
assert.equal(afterBattleStatus.includes('Nota narrativa'),true);

assert.equal((await call('1',`battle/${targetingBattle}`,'DELETE')).status,200);

// Poison Heal suppresses poison damage, heals one per round and cures after three ticks.
const healBattle=(await (await call('1','battle','POST',{name:'Poison Heal'})).json()).id;
assert.equal((await call('1',`battle/${healBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Heal subject',types:'normal',hpMax:8,abilities:['poison-heal']})).status,200);
const healKey=(await (await call('1',`battle/${healBattle}`)).json()).battle.state.participants[0].key;
assert.equal((await call('1',`battle/${healBattle}`,'POST',{action:'start'})).status,200);
assert.equal((await call('1',`battle/${healBattle}`,'POST',{action:'participant',key:healKey,hpDelta:-4})).status,200);
assert.equal((await call('1',`battle/${healBattle}`,'POST',{action:'condition_edit',key:healKey,condition:'poison'})).status,200);
for(let i=0;i<3;i++)assert.equal((await call('1',`battle/${healBattle}`,'POST',{action:'next'})).status,200);
const healed=(await (await call('1',`battle/${healBattle}`)).json()).battle.state.participants[0];
assert.equal(healed.hp.current,7);
assert.equal(healed.conditions.some(c=>c.id==='poison'),false);
assert.equal((await call('1',`battle/${healBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${healBattle}`,'DELETE')).status,200);

// Recovery uses canonical pools, accumulates once per turn and charges sleep actions.
const recoveryRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
Object.assign(recoveryRoster.pokemon.find(p=>p.values.dbId===80).values,{hpCurrent:8,statusCondition:'Sano'});
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(recoveryRoster));
const recoveryBattle=(await (await call('1','battle','POST',{name:'Recovery checks'})).json()).id;
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
await selectOwnedBattleAbilities(recoveryBattle);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{action:'start'})).status,200);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'sleep'})).status,200);
assert.equal((await call('2',`battle/${recoveryBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002})).status,409);
const recover={action:'condition_check',key:'p:80',condition:'sleep',roll:{mode:'successes',pool:100,successes:2,automatic:99}};
assert.equal((await call('2',`battle/${recoveryBattle}`,'POST',recover)).status,403);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{...recover,roll:{...recover.roll,successes:3}})).status,400);
const firstRecovery={...recover,requestId:'recover_sleep_01'};
const recovered1=await (await call('1',`battle/${recoveryBattle}`,'POST',firstRecovery)).json();
assert.equal(recovered1.roll.pool,2);
assert.equal(recovered1.successes,2);
assert.deepEqual(await (await call('1',`battle/${recoveryBattle}`,'POST',firstRecovery)).json(),recovered1);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',recover)).status,409);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await (await call('1',`battle/${recoveryBattle}`,'POST',recover)).json()).successes,4);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await (await call('1',`battle/${recoveryBattle}`,'POST',{...recover,roll:{...recover.roll,successes:1}})).json()).recovered,true);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).pokemon.find(p=>p.values.dbId===80).values.statusCondition,'Sano');
assert.equal((await (await call('1',`battle/${recoveryBattle}`)).json()).battle.state.participants[0].roundActions,1);
assert.equal((await call('1',`battle/${recoveryBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${recoveryBattle}`,'DELETE')).status,200);

// Persistent counters survive closing and reopening a different encounter.
const counterBattle=async()=>{
  const id=(await (await call('1','battle','POST',{name:'Persistent counter'})).json()).id;
  assert.equal((await call('1',`battle/${id}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
  await selectOwnedBattleAbilities(id);
  assert.equal((await call('1',`battle/${id}`,'POST',{action:'start'})).status,200);
  return id;
};
const counterA=await counterBattle();
assert.equal((await call('1',`battle/${counterA}`,'POST',{action:'condition_edit',key:'p:80',condition:'burn'})).status,200);
const burnRecovery={action:'condition_check',key:'p:80',condition:'burn',roll:{mode:'successes',successes:1}};
assert.equal((await call('1',`battle/${counterA}`,'POST',burnRecovery)).status,200);
assert.equal((await call('1',`battle/${counterA}`,'POST',{action:'next'})).status,200);
assert.equal((await call('1',`battle/${counterA}`,'POST',{action:'end'})).status,200);
const counters=JSON.parse(sql.prepare("SELECT record FROM battle_condition_state WHERE campaign='master' AND pokemon=80").get().record);
assert.equal(counters.burn.successes,1);
assert.equal(counters.burn.elapsed,1);
assert.equal(counters.burn.lastTest,undefined);
sql.exec("UPDATE battle_condition_state SET record=json_set(record,'$.burn.applier','private-counter-source'),revision=revision+1 WHERE campaign='master' AND pokemon=80");
const counterB=await counterBattle();
const restoredCounter=(await (await call('2',`battle/${counterB}`)).json()).battle;
assert.equal(restoredCounter.state.participants[0].conditions.find(c=>c.id==='burn').successes,1);
assert.equal(JSON.stringify(restoredCounter).includes('private-counter-source'),false);
assert.equal((await call('1',`battle/${counterB}`,'POST',burnRecovery)).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT record FROM battle_condition_state WHERE campaign='master' AND pokemon=80").get().record).burn.applier,'private-counter-source');
assert.equal((await call('1',`battle/${counterB}`,'POST',{action:'next'})).status,200);
assert.equal((await (await call('1',`battle/${counterB}`,'POST',{...burnRecovery,roll:{mode:'successes',successes:2}})).json()).recovered,true);
assert.deepEqual(JSON.parse(sql.prepare("SELECT record FROM battle_condition_state WHERE campaign='master' AND pokemon=80").get().record),{});
for(const id of [counterA,counterB]){
  if(id===counterB)assert.equal((await call('1',`battle/${id}`,'POST',{action:'end'})).status,200);
  assert.equal((await call('1',`battle/${id}`,'DELETE')).status,200);
}

// Modulo 7I: attraction recovery, finish_actions, release_grapple ownership, DEX blocked & revoke cleanup.
const m7iRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
Object.assign(m7iRoster.pokemon.find(p=>p.values.dbId===80).values,{hpCurrent:8,statusCondition:'Sano',loyalty:4});
sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(m7iRoster));
const m7iBattle=(await (await call('1','battle','POST',{name:'Modulo 7I'})).json()).id;
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'NPC Foil',types:'normal',hpMax:8,team:'rosso'})).status,200);
await selectOwnedBattleAbilities(m7iBattle);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'start'})).status,200);

// Attraction recovery uses Lealta o Percezione (pool 4), cost 0, non-accumulating, sets clearTurn without removing.
const m7iRow=sql.prepare("SELECT state_json FROM battle_encounters WHERE id=?").get(m7iBattle);
const m7iState=JSON.parse(m7iRow.state_json);
m7iState.activeKey='p:80';
const m7iNpcKey=Object.keys(m7iState.participants).find(k=>k!=='p:80');
m7iState.conditions['p:80']={attraction:{id:'attraction',origin:'Attrazione',appliedRound:1,successes:0,iceHp:null,expiresRound:null,sourceKey:m7iNpcKey}};
m7iState.effects['grapple:p:80']={key:'grapple:p:80',kind:'blocco',name:'Lotta in presa',team:'rosso',rounds:null,secret:false,protectedKey:m7iNpcKey,linkedTarget:'p:80',owner:'p:80',grapple:true};

sql.prepare("UPDATE battle_encounters SET state_json=? WHERE id=?").run(JSON.stringify(m7iState),m7iBattle);

const attractCheck={action:'condition_check',key:'p:80',condition:'attraction',roll:{mode:'successes',successes:2}};
const attr1=await (await call('1',`battle/${m7iBattle}`,'POST',attractCheck)).json();
assert.equal(attr1.roll.pool,4);
assert.equal(attr1.successes,2);
assert.equal(attr1.recovered,false);
// Duplicate test same turn rejected.
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',attractCheck)).status,409);
// The source engine halves damage and suppresses crits/additional effects while infatuated.
const infatuatedMove={action:'submit',kind:'move',key:'p:80',targets:[m7iNpcKey],move:{name:'Infatuation proof',type:'normal',category:'physical'},roll:{mode:'physical',pool:4,difficulty:1,faces:[6,6,6,6]}};
const infatuatedPending=(await (await call('1',`battle/${m7iBattle}`,'POST',infatuatedMove)).json()).pendingId;
const rosterBeforeDamageRead=sql.prepare("SELECT revision FROM roster WHERE campaign='master' AND trainer=2").get().revision;
const infatuatedDamage=await (await call('1',`battle/${m7iBattle}`,'POST',{action:'roll_damage',pendingId:infatuatedPending,targetKey:m7iNpcKey,beforeDefense:4,defense:0,roll:{mode:'successes',successes:4}})).json();
assert.equal(infatuatedDamage.damageBreakdown.critical,0);
assert.equal(sql.prepare("SELECT revision FROM roster WHERE campaign='master' AND trainer=2").get().revision,rosterBeforeDamageRead);
const infatuatedResolution=await (await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:infatuatedPending,decision:'confirm',applyCondition:true,condition:'paralysis'})).json();
assert.equal(infatuatedResolution.applied[m7iNpcKey].delta,-2);
assert.equal((await (await call('1',`battle/${m7iBattle}`)).json()).battle.state.participants.find(p=>p.key===m7iNpcKey).conditions.some(c=>c.id==='paralysis'),false);
// Advance two turns to return to p:80 turn; successes must NOT accumulate (2 + 1 = 1 < 3).
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'advance_turn'})).status,200);
const attr2=await (await call('1',`battle/${m7iBattle}`,'POST',{action:'condition_check',key:'p:80',condition:'attraction',roll:{mode:'successes',successes:1}})).json();
assert.equal(attr2.successes,1);
assert.equal(attr2.recovered,false);
assert.equal((await (await call('1',`battle/${m7iBattle}`)).json()).battle.state.round,m7iState.round);
// Next turn cycle: 3 successes clears only for this turn without removing attraction, cost 0.
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'advance_turn'})).status,200);
const attr3=await (await call('1',`battle/${m7iBattle}`,'POST',{action:'condition_check',key:'p:80',condition:'attraction',roll:{mode:'successes',successes:3}})).json();
assert.equal(attr3.recovered,false);
assert.equal(attr3.clearedTurn,true);
const attrView=(await (await call('1',`battle/${m7iBattle}`)).json()).battle.state.participants.find(p=>p.key==='p:80');
assert.equal(attrView.conditions.some(c=>c.id==='attraction'&&c.clearTurn!==undefined),true);
assert.equal(attrView.roundActions,1);
const clearedPending=(await (await call('1',`battle/${m7iBattle}`,'POST',infatuatedMove)).json()).pendingId;
const clearedDamage=await (await call('1',`battle/${m7iBattle}`,'POST',{action:'roll_damage',pendingId:clearedPending,targetKey:m7iNpcKey,beforeDefense:4,defense:0,roll:{mode:'successes',successes:4}})).json();
assert.equal(clearedDamage.damageBreakdown.critical,2);
assert.equal((await (await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:clearedPending,decision:'confirm'})).json()).applied[m7iNpcKey].delta,-4);


// release_grapple: owner can release own grapple, non-owner gets 403, second attempt gets 409.
assert.equal(attrView.grappling,true);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'release_grapple',key:m7iNpcKey})).status,403);
const rel=await call('2',`battle/${m7iBattle}`,'POST',{action:'release_grapple',key:'p:80'});
assert.equal(rel.status,200);
assert.equal((await rel.json()).released,1);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'release_grapple',key:'p:80'})).status,409);

const m7iDexState=JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE id=?").get(m7iBattle).state_json);
m7iDexState.dexGrants={'2':{[m7iNpcKey]:999},'3':{[m7iNpcKey]:999}};
m7iDexState.pending={'dex_p2':{id:'dex_p2',key:'p:80',trainerId:2,kind:'module',label:'DEX',note:'',targets:[m7iNpcKey],module:'DEX',countsAction:false},
  'dex_child':{id:'dex_child',key:'p:80',trainerId:2,kind:'help',label:'DEX help',note:'',targets:[],maneuverParent:'dex_p2',countsAction:false},
  'dex_p3':{id:'dex_p3',key:'p:80',trainerId:3,kind:'module',label:'DEX',note:'',targets:[m7iNpcKey],module:'DEX',countsAction:false}};
sql.prepare("UPDATE battle_encounters SET state_json=? WHERE id=?").run(JSON.stringify(m7iDexState),m7iBattle);
// dex_revoke removes grant and matching pending DEX request; module_rules DEX->blocked clears all remaining.
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'dex_revoke',trainerId:2,targetKey:m7iNpcKey})).status,200);
let m7iAfterDex=(await (await call('1',`battle/${m7iBattle}`)).json()).battle.state;
assert.equal(m7iAfterDex.dexGrants['2'],undefined);
assert.equal(m7iAfterDex.pending.some(p=>p.id==='dex_p2'||p.id==='dex_child'),false);
assert.equal(m7iAfterDex.pending.some(p=>p.id==='dex_p3'),true);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'settings',moduleRules:{DEX:'blocked'}})).status,200);
m7iAfterDex=(await (await call('1',`battle/${m7iBattle}`)).json()).battle.state;
assert.deepEqual(m7iAfterDex.dexGrants,{});
assert.equal(m7iAfterDex.pending.some(p=>p.module==='DEX'),false);

assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'settings',moduleRules:{DEX:['blocked']}})).status,400);

// finish_actions: requires autoPass, exact round, ownership (Master only NPC, Player only own), blocks pending charged action & resets on round wrap.
const curRound=m7iAfterDex.round;
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'finish_actions',key:'p:80',round:curRound})).status,403);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'settings',combatRules:{autoPass:true}})).status,200);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'finish_actions',key:'p:80',round:curRound})).status,403);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'finish_actions',key:'p:80',round:curRound+1})).status,403);
// p:80 resolved the cleared move in the previous turnSequence; already_acted
// (battle_routes.php:284-287) requires a fresh turn before the charged submit.
await call('1',`battle/${m7iBattle}`,'POST',{action:'advance_turn'});
const chargedMoveId=(await (await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002})).json()).pendingId;
assert.ok(chargedMoveId);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'next'})).status,409);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'advance_turn'})).status,409);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'advance_turn'})).status,403);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'finish_actions',key:'p:80',round:curRound})).status,409);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:chargedMoveId,decision:'cancel'})).status,200);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'finish_actions',key:'p:80',round:curRound})).status,200);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'finish_actions',key:'p:80',round:curRound})).status,403);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002})).status,409);
assert.equal((await (await call('2',`battle/${m7iBattle}`)).json()).battle.state.participants.find(p=>p.key==='p:80').finishedRound,true);
assert.equal((await (await call('2',`battle/${m7iBattle}`)).json()).battle.state.activeKey,m7iNpcKey);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',kind:'evade',key:'p:80'})).status,409);
// PHP rejects react after finish_actions through the check_move_usage budget
// (battle_routes.php:288-290): action_limit 0 < accuracy_minimum >= 1.
const finishedReact=await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',kind:'react',key:'p:80'});
assert.equal(finishedReact.status,409);
const finishedReactBody=await finishedReact.json();
assert.equal(finishedReactBody.code,'MOVE_USAGE_BLOCKED');
assert.equal(finishedReactBody.error,'Il combattente ha esaurito le azioni del round.');
const freePass=(await (await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',kind:'pass',key:'p:80'})).json()).pendingId;
assert.ok(freePass);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:freePass,decision:'cancel'})).status,200);
// With both participants finished, report completion without ticking conditions or advancing rounds.
const finishNpc={action:'finish_actions',key:m7iNpcKey,round:curRound,requestId:'auto-pass-finish-npc'};
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',finishNpc)).status,200);
const completedAutoPass=(await (await call('1',`battle/${m7iBattle}`)).json()).battle;
assert.equal(completedAutoPass.state.roundComplete,true);
assert.equal(completedAutoPass.state.round,curRound);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',finishNpc)).status,200);
assert.equal((await (await call('1',`battle/${m7iBattle}`)).json()).battle.revision,completedAutoPass.revision);


assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await (await call('2',`battle/${m7iBattle}`)).json()).battle.state.participants.find(p=>p.key==='p:80').finishedRound,false);
// Exhaustion is server-side; a sleeping participant keeps its recovery decision.
const attractionFixture=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=?').get(m7iBattle).state_json);
delete attractionFixture.conditions['p:80'].attraction;
sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=?').run(JSON.stringify(attractionFixture),m7iBattle);

const sleepFixture=await call('1',`battle/${m7iBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'sleep'});
assert.equal(sleepFixture.status,200,await sleepFixture.text());
const exhaustionState=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=?').get(m7iBattle).state_json);
exhaustionState.activeKey=m7iNpcKey;
exhaustionState.roundActions={[m7iNpcKey]:5};
sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=?').run(JSON.stringify(exhaustionState),m7iBattle);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'settings',combatRules:{autoPass:true}})).status,200);
const sleepTurn=(await (await call('1',`battle/${m7iBattle}`)).json()).battle.state;
assert.equal(sleepTurn.activeKey,'p:80');
assert.equal(sleepTurn.roundComplete,false);
// Remove the fixture condition before leaving the encounter.
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'sleep',remove:true})).status,200);
// Will endpoints use the pending owner, prevent cross-participant boosts and charge once.
const willFixture=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=?').get(m7iBattle).state_json);
willFixture.roundActions={};willFixture.finishedActions={};
sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=?').run(JSON.stringify(willFixture),m7iBattle);

const otherWillPending=(await (await call('1',`battle/${m7iBattle}`,'POST',{action:'submit',key:m7iNpcKey,kind:'move',targets:['p:80'],roll:{mode:'physical',pool:1,faces:[1]}})).json()).pendingId;
assert.ok(otherWillPending);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'push_fate',pendingId:otherWillPending})).status,403);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'will',key:'p:80',purpose:'fate',pendingId:otherWillPending})).status,403);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:otherWillPending,decision:'cancel'})).status,200);
const ownWillPending=(await (await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',key:'p:80',kind:'move',moveId:8002,targets:[m7iNpcKey],roll:{mode:'physical',faces:[1,1,1,1]}})).json()).pendingId;
assert.ok(ownWillPending);
const willBeforeFate=monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent;
const pushFate={action:'push_fate',pendingId:ownWillPending,requestId:'will-fate-once-0001'};
const fateApplied=await (await call('2',`battle/${m7iBattle}`,'POST',pushFate)).json();
assert.equal(fateApplied.roll.willFate,true);
assert.equal(fateApplied.roll.effectiveSuccesses,1);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',pushFate)).status,200);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent,willBeforeFate-1);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'push_fate',pendingId:ownWillPending})).status,409);
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'spend_will',key:'p:80',purpose:'reroll'})).status,409);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:ownWillPending,decision:'cancel'})).status,200);
for(const chanceDie of [true,false]){
  const blockedRoll=(await (await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',key:'p:80',kind:'move',moveId:8002,targets:[m7iNpcKey],roll:{mode:'successes',successes:0,chanceDie}})).json()).pendingId;
  assert.ok(blockedRoll);
  if(!chanceDie)assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'roll_accuracy',pendingId:blockedRoll,targetKey:m7iNpcKey})).status,200);
  assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'push_fate',pendingId:blockedRoll})).status,409);
  assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'resolve',pendingId:blockedRoll,decision:'cancel'})).status,200);
}
// Changes outside the encounter cannot leave spendable stale Will in its cached participant.
const drainedWill=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
drainedWill.pokemon.find(p=>p.values.dbId===80).values.willCurrent=0;
sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='master' AND trainer=2").run(JSON.stringify(drainedWill));
const noWill=await call('2',`battle/${m7iBattle}`,'POST',{action:'spend_will',key:'p:80',purpose:'reroll'});
assert.equal(noWill.status,409);
assert.equal((await noWill.json()).code,'WILL_UNAVAILABLE');
// An unrolled action cannot consume a prepaid success.
assert.equal((await call('2',`battle/${m7iBattle}`,'POST',{action:'submit',key:'p:80',kind:'move',moveId:8002,deferAccuracy:true,willFate:true})).status,409);
assert.equal((await call('1',`battle/${m7iBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${m7iBattle}`,'DELETE')).status,200);


// Action Will modifiers: physical reroll, scene pain relief and expiration at a round boundary.
const modifierRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
Object.assign(modifierRoster.pokemon.find(p=>p.values.dbId===80).values,{hpCurrent:1,willCurrent:4,statusCondition:'Sano'});
sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='master' AND trainer=2").run(JSON.stringify(modifierRoster));
const modifierProfile=JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile);
const normalModifierProfile=structuredClone(modifierProfile);normalModifierProfile.moves[0].type='Normale';
sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(normalModifierProfile));
const modifierBattle=(await (await call('1','battle','POST',{name:'Will modifiers'})).json()).id;
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Modifier foil',types:'normal',hpMax:20,team:'rosso'})).status,200);
await selectOwnedBattleAbilities(modifierBattle);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'start'})).status,200);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'spend_will',key:'p:80',purpose:'reroll'})).status,200);
const modifierMove={action:'submit',kind:'move',key:'p:80',moveId:8002,roll:{mode:'physical',faces:[1,6,6,6]}};
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',modifierMove)).status,400);
const rerolled=await (await call('2',`battle/${modifierBattle}`,'POST',{...modifierMove,roll:{...modifierMove.roll,willRerollFace:6}})).json();
assert.deepEqual(rerolled.roll.willReroll,{from:1,to:6});
assert.equal(rerolled.roll.painPenalty,3);
assert.equal(rerolled.roll.effectiveSuccesses,1);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:rerolled.pendingId,decision:'cancel'})).status,200);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'spend_will',key:'p:80',purpose:'pain'})).status,200);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'next'})).status,200);
const expiredReroll=await (await call('2',`battle/${modifierBattle}`,'POST',modifierMove)).json();
assert.ok(expiredReroll.pendingId);
assert.equal(expiredReroll.roll.willReroll,undefined);
assert.equal(expiredReroll.roll.painPenalty,2);
assert.equal(expiredReroll.roll.effectiveSuccesses,1);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:expiredReroll.pendingId,decision:'cancel'})).status,200);
const deferredModifier=(await (await call('2',`battle/${modifierBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002,deferAccuracy:true})).json()).pendingId;
const deferredRoll=await (await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_accuracy',pendingId:deferredModifier,roll:modifierMove.roll})).json();
assert.equal(deferredRoll.roll.painPenalty,2);
assert.equal(deferredRoll.roll.effectiveSuccesses,1);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:deferredModifier,decision:'cancel'})).status,200);
const modifierTarget=(await (await call('1',`battle/${modifierBattle}`)).json()).battle.state.participants.find(p=>p.key!=='p:80').key;
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'spend_will',key:'p:80',purpose:'reroll'})).status,200);
for(const [damageMode,successes,effective] of [['standard',3,1],['average',2,0],['maximum',4,2],['lucky',3,1]]){
  assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'settings',combatRules:{damageMode}})).status,200);
  const damagePending=(await (await call('2',`battle/${modifierBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002,targets:[modifierTarget],roll:{mode:'successes',successes:4}})).json()).pendingId;
  const modifiedDamage=await (await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_damage',pendingId:damagePending,targetKey:modifierTarget,beforeDefense:4,luckyPower:2,defense:0,autoBonuses:false,roll:{mode:'physical',faces:[6,6,6,1]}})).json();
  assert.equal(modifiedDamage.damageRoll.successes,successes);
  assert.equal(modifiedDamage.damageRoll.painPenalty,2);
  assert.equal(modifiedDamage.damageRoll.effectiveSuccesses,effective);
  assert.equal(modifiedDamage.damageRoll.willReroll,undefined);
  if(damageMode==='lucky')assert.equal(modifiedDamage.damage,3);
  assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:damagePending,decision:'cancel'})).status,200);
}
// Torrent matches the Water move: ignore pain, and add two damage dice at half HP or below.
sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(modifierProfile));
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'settings',combatRules:{damageMode:'standard'}})).status,200);
const torrentMove=await (await call('2',`battle/${modifierBattle}`,'POST',{action:'submit',kind:'move',key:'p:80',moveId:8002,targets:[modifierTarget],roll:{mode:'physical',faces:[6,6,6,6]}})).json();
assert.equal(torrentMove.roll.painPenalty,undefined);
assert.equal(torrentMove.roll.effectiveSuccesses,4);
const torrentDamage=await (await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_damage',pendingId:torrentMove.pendingId,targetKey:modifierTarget,beforeDefense:4,defense:0,autoBonuses:false,roll:{mode:'physical',faces:[6,6,6,1,1,1]}})).json();
assert.equal(torrentDamage.damageBreakdown.abilityDice,2);
assert.equal(torrentDamage.damageRoll.pool,6);
assert.equal(torrentDamage.damageRoll.painPenalty,undefined);
assert.equal(torrentDamage.damageRoll.willReroll,undefined);
assert.equal(torrentDamage.damageRoll.effectiveSuccesses,3);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:torrentMove.pendingId,decision:'cancel'})).status,200);
// Only a decisive +1 success offers the existing Fate decision, without charging for the preview.
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'settings',combatRules:{autoRoll:true}})).status,200);
// Fix only the four accuracy dice for this decision matrix. The Worker still
// has to reject client-provided faces and success totals in automatic mode.
let accuracyFaces=[1,1,1,1];
const sample=crypto.getRandomValues.bind(crypto);
const accuracySamples=mock.method(crypto,'getRandomValues',array=>{
  if(array instanceof Uint8Array&&array.length===8){
    array.set(accuracyFaces.map(face=>face-1));
    return array;
  }
  return sample(array);
});
const fateDecisionMove={action:'submit',kind:'move',key:'p:80',moveId:8002,targets:[modifierTarget],roll:{mode:'physical',faces:[1,1,1,1]}};
const fateDecisionId=(await (await call('2',`battle/${modifierBattle}`,'POST',fateDecisionMove)).json()).pendingId;
const fatePending=async id=>(await (await call('2',`battle/${modifierBattle}`)).json()).battle.state.pending.find(p=>p.id===id);
assert.equal((await fatePending(fateDecisionId)).roll.mode,'digital');
assert.equal((await fatePending(fateDecisionId)).askFate,true);
assert.equal((await fatePending(fateDecisionId)).fateOutcome,'Precisione riuscita');
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_accuracy',pendingId:fateDecisionId})).status,409);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_damage',pendingId:fateDecisionId,targetKey:modifierTarget,beforeDefense:4})).status,409);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:fateDecisionId,decision:'confirm'})).status,409);

const decisionWillBefore=monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent;
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'decline_fate',pendingId:fateDecisionId})).status,403);
const declineDecision={action:'decline_fate',pendingId:fateDecisionId,requestId:'decline-fate-decision-0001'};
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',declineDecision)).status,200);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',declineDecision)).status,200);
assert.equal((await fatePending(fateDecisionId)).askFate,undefined);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent,decisionWillBefore);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:fateDecisionId,decision:'cancel'})).status,200);
for(const variant of [{fatePrompt:false},{roll:{mode:'physical',faces:[1,1,1,1]}}]){
  accuracyFaces=variant.fatePrompt===false?[1,1,1,1]:[6,1,1,1];
  const noPromptId=(await (await call('2',`battle/${modifierBattle}`,'POST',{...fateDecisionMove,...variant})).json()).pendingId;
  assert.ok(noPromptId);
  assert.equal((await fatePending(noPromptId)).askFate,undefined);
  assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:noPromptId,decision:'cancel'})).status,200);
}
accuracyFaces=[1,1,1,1];
const acceptedFate=(await (await call('2',`battle/${modifierBattle}`,'POST',fateDecisionMove)).json()).pendingId;
assert.equal((await fatePending(acceptedFate)).askFate,true);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'push_fate',pendingId:acceptedFate})).status,200);
assert.equal((await fatePending(acceptedFate)).askFate,undefined);
assert.equal((await fatePending(acceptedFate)).roll.passed,true);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).willCurrent,decisionWillBefore-1);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:acceptedFate,decision:'cancel'})).status,200);
// Deferred accuracy opens the decision after the first roll, before target association locks it.
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'participant',key:'p:80',willDelta:1})).status,200);
const deferredFate=(await (await call('2',`battle/${modifierBattle}`,'POST',{...fateDecisionMove,roll:undefined,deferAccuracy:true})).json()).pendingId;
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_accuracy',pendingId:deferredFate,roll:fateDecisionMove.roll})).status,200);
assert.equal((await fatePending(deferredFate)).askFate,true);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'submit',kind:'noDefense',key:modifierTarget,reactionTo:deferredFate})).status,409);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'decline_fate',pendingId:deferredFate})).status,200);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_accuracy',pendingId:deferredFate,targetKey:modifierTarget})).status,200);
assert.equal((await fatePending(deferredFate)).accuracyLocked,true);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'push_fate',pendingId:deferredFate})).status,409);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:deferredFate,decision:'cancel'})).status,200);
const deferredAccept=(await (await call('2',`battle/${modifierBattle}`,'POST',{...fateDecisionMove,roll:undefined,deferAccuracy:true})).json()).pendingId;
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_accuracy',pendingId:deferredAccept,roll:fateDecisionMove.roll})).status,200);
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'push_fate',pendingId:deferredAccept})).status,200);
assert.equal((await fatePending(deferredAccept)).roll.passed,true);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:deferredAccept,decision:'cancel'})).status,200);
// Committing a response locks the attack even if the response is later cancelled.
accuracyFaces=[6,1,1,1];
const answeredAttack=(await (await call('2',`battle/${modifierBattle}`,'POST',{...fateDecisionMove,roll:{mode:'successes',successes:1}})).json()).pendingId;
const lockedResponse=(await (await call('1',`battle/${modifierBattle}`,'POST',{action:'submit',kind:'noDefense',key:modifierTarget,reactionTo:answeredAttack})).json()).pendingId;
assert.ok(lockedResponse);
assert.equal((await fatePending(answeredAttack)).accuracyLocked,true);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:lockedResponse,decision:'cancel'})).status,200);
assert.equal((await fatePending(answeredAttack)).accuracyLocked,true);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:answeredAttack,decision:'cancel'})).status,200);
// A single extra success may unlock a critical on the simple canonical path.
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'participant',key:'p:80',willDelta:1})).status,200);
accuracyFaces=[6,6,6,1];
const criticalDecisionMove={...fateDecisionMove,roll:{mode:'successes',successes:0}};
const criticalDecision=(await (await call('2',`battle/${modifierBattle}`,'POST',criticalDecisionMove)).json()).pendingId;
assert.equal((await fatePending(criticalDecision)).fateOutcome,'Colpo critico');
assert.equal((await call('2',`battle/${modifierBattle}`,'POST',{action:'decline_fate',pendingId:criticalDecision})).status,200);
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:criticalDecision,decision:'cancel'})).status,200);
for(const armor of [true,false]){
  const criticalFixture=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=?').get(modifierBattle).state_json);
  criticalFixture.participants[modifierTarget].abilities=armor?['battle-armor']:[];
  criticalFixture.combatEffects[modifierTarget]={luckyChantRound:armor?0:criticalFixture.round+2};
  sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=?').run(JSON.stringify(criticalFixture),modifierBattle);
  const protectedCritical=(await (await call('2',`battle/${modifierBattle}`,'POST',criticalDecisionMove)).json()).pendingId;
  assert.equal((await fatePending(protectedCritical)).askFate,undefined);
  const protectedDamage=await (await call('1',`battle/${modifierBattle}`,'POST',{action:'roll_damage',pendingId:protectedCritical,targetKey:modifierTarget,beforeDefense:4,defense:0,roll:{mode:'successes',successes:0}})).json();
  assert.equal(protectedDamage.damageBreakdown.critical,0);
  assert.equal(protectedDamage.damageRoll.mode,'digital');
  assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'resolve',pendingId:protectedCritical,decision:'cancel'})).status,200);
}
accuracySamples.mock.restore();
assert.equal((await call('1',`battle/${modifierBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${modifierBattle}`,'DELETE')).status,200);

// Early Bird numeric choice uses the original form's string value and persists its turn counter.
const earlyProfile=structuredClone(modifierProfile);
earlyProfile.abilities=[{id:8101,name:'Sveglialampo',slug:'early-bird'}];
sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(earlyProfile));
const turnRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
Object.assign(turnRoster.pokemon.find(p=>p.values.dbId===80).values,{hpCurrent:8,statusCondition:'Sano'});
sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='master' AND trainer=2").run(JSON.stringify(turnRoster));
const turnBattle=(await (await call('1','battle','POST',{name:'Turn effects'})).json()).id;
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Turn foil',types:'normal',abilities:['levitate'],hpMax:8,team:'rosso'})).status,200);
await selectOwnedBattleAbilities(turnBattle);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'start'})).status,200);
const turnView=async()=>(await (await call('1',`battle/${turnBattle}`)).json()).battle.state;
if((await turnView()).activeKey!=='p:80')assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'sleep'})).status,200);
assert.equal((await turnView()).participants.find(p=>p.key==='p:80').abilityChoices['early-bird'].numeric,true);
assert.equal((await call('2',`battle/${turnBattle}`,'POST',{action:'ability_choice',key:'p:80',ability:'early-bird',choice:'3'})).status,403);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'ability_choice',key:'p:80',ability:'early-bird',choice:'1.5'})).status,400);
const earlyChoice={action:'ability_choice',key:'p:80',ability:'early-bird',choice:'3',requestId:'early-bird-choice-0001'};
assert.equal((await (await call('1',`battle/${turnBattle}`,'POST',earlyChoice)).json()).remainingTurns,2);
assert.equal((await (await call('1',`battle/${turnBattle}`,'POST',earlyChoice)).json()).remainingTurns,2);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT record FROM battle_condition_state WHERE campaign='master' AND pokemon=80").get().record).sleep.earlyBirdTurns,1);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await turnView()).participants.find(p=>p.key==='p:80').conditions.some(c=>c.id==='sleep'),false);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).statusCondition,'Sano');
// Flinch consumes one action once, and removes the status in the same mutation.
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'participant',key:'p:80',addCondition:'flinch'})).status,200);
const flinchAdvance={action:'advance_turn',requestId:'flinch-advance-once'};
assert.equal((await call('1',`battle/${turnBattle}`,'POST',flinchAdvance)).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',flinchAdvance)).status,200);
assert.equal((await turnView()).participants.find(p=>p.key==='p:80').roundActions,1);
assert.equal((await turnView()).participants.find(p=>p.key==='p:80').conditions.some(c=>c.id==='flinch'),false);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).statusCondition,'Sano');
const immuneTarget=(await turnView()).participants.find(p=>p.key!=='p:80').key;
let immuneIter=0;
for(const damageMode of ['standard','average','maximum','lucky']){
  immuneIter+=1;
  // PHP already_acted blocks a second action from the same Pokémon in one turn, so each
  // damage-mode cycle runs on a fresh turn (advance_turn rotates and increments turnSequence).
  if(immuneIter>1)assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
  assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'settings',combatRules:{damageMode}})).status,200);
  const immuneMoveRaw=await call('1',`battle/${turnBattle}`,'POST',{action:'submit',key:'p:80',kind:'move',targets:[immuneTarget],move:{name:'Ground fixture',type:'ground',category:'physical',power:2},roll:{mode:'successes',successes:4}});
  const immuneMoveText=await immuneMoveRaw.text();
  const immuneMove=JSON.parse(immuneMoveText).pendingId;
  const immuneDamageRaw=await call('1',`battle/${turnBattle}`,'POST',{action:'roll_damage',pendingId:immuneMove,targetKey:immuneTarget,beforeDefense:4,luckyPower:2,defense:0,autoBonuses:false,roll:{mode:'successes',successes:3}});
  const immuneDamage=await immuneDamageRaw.json();
  assert.equal(immuneDamage.damage,0);
  const immuneResolution=await (await call('1',`battle/${turnBattle}`,'POST',{action:'resolve',pendingId:immuneMove,decision:'confirm',applyCondition:true,condition:'paralysis'})).json();
  assert.equal(immuneResolution.applied[immuneTarget].delta,0);
  assert.equal((await turnView()).participants.find(p=>p.key===immuneTarget).hp.current,8);
  assert.equal((await turnView()).participants.find(p=>p.key===immuneTarget).conditions.length,0);
}
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'settings',combatRules:{damageMode:'standard'}})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Breaker',types:'normal',abilities:['mold-breaker'],hpMax:8,team:'blu'})).status,200);
const breakerKey=(await turnView()).participants.find(p=>p.name==='Breaker').key;
const breakerMove=(await (await call('1',`battle/${turnBattle}`,'POST',{action:'submit',key:breakerKey,kind:'move',targets:[immuneTarget],move:{name:'Ground fixture',type:'ground',category:'physical'},roll:{mode:'successes',successes:4}})).json()).pendingId;
const brokenImmunity=await (await call('1',`battle/${turnBattle}`,'POST',{action:'resolve',pendingId:breakerMove,decision:'confirm',attackType:'ground',successes:3,defense:0})).json();
assert.equal(brokenImmunity.applied[immuneTarget].delta,-3);
// Absorption is preview-only until confirmation and heals at most three PS per round.
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Absorber',types:'normal',abilities:['water-absorb'],hpMax:8,team:'rosso'})).status,200);
const absorberKey=(await turnView()).participants.find(p=>p.name==='Absorber').key;
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'participant',key:absorberKey,hpDelta:-4})).status,200);
const absorbHp=async()=>(await turnView()).participants.find(p=>p.key===absorberKey).hp.current;
// Gas is derived from conscious opponents. A staged roll must not cross a change in suppression.
{
  sql.exec('SAVEPOINT ability_gas');
  const post=async(body,status=200)=>{
    const res=await call('1',`battle/${turnBattle}`,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  await post({action:'settings',combatRules:{damageMode:'standard'}});
  await post({action:'add',kind:'pokemon',custom:true,name:'Gas',team:'blu',abilities:['Gas Reagente'],hpMax:4});
  const gas=(await turnView()).participants.find(p=>p.name==='Gas').key;
  await post({action:'add',kind:'pokemon',custom:true,name:'Multi',team:'rosso',abilities:['multitype','water-absorb']});
  const multi=(await turnView()).participants.find(p=>p.name==='Multi').key;
  const shot=async key=>{
    const {pendingId}=await post({action:'submit',key:'p:80',kind:'move',targets:[key],
      move:{name:'Acqua',type:'water',category:'special',power:2},roll:{mode:'successes',successes:4}});
    const preview=await post({action:'roll_damage',pendingId,targetKey:key,beforeDefense:4,defense:0,
      autoBonuses:false,roll:{mode:'successes',successes:3}});
    return {pendingId,preview};
  };
  const cancel=pendingId=>post({action:'resolve',pendingId,decision:'cancel'});
  const protectedMon=await shot(multi);
  assert.equal(protectedMon.preview.details.abilityImmunity,'Assorbacqua');
  await cancel(protectedMon.pendingId);
  const hostile=await shot(absorberKey);
  assert.ok(hostile.preview.damage>0);
  await post({action:'participant',key:gas,team:'rosso'});
  await post({action:'resolve',pendingId:hostile.pendingId,decision:'confirm'},409);
  await cancel(hostile.pendingId);
  const ally=await shot(absorberKey);
  assert.equal(ally.preview.details.abilityImmunity,'Assorbacqua');
  await cancel(ally.pendingId);
  await post({action:'participant',key:gas,team:'blu',hpDelta:-4});
  const fainted=await shot(absorberKey);
  assert.equal(fainted.preview.details.abilityImmunity,'Assorbacqua');
  await cancel(fainted.pendingId);
  assert.equal(await absorbHp(),4);
  sql.exec('ROLLBACK TO ability_gas; RELEASE ability_gas');
}

const absorbShot=async(damageMode,absorbHealing,requestId)=>{
  // Each absorption is a distinct action, so it runs on a fresh turn; advance_turn keeps the
  // round intact so the per-round healing cap still accumulates across cycles.
  assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'advance_turn'})).status,200);
  assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'settings',combatRules:{damageMode}})).status,200);
  const pid=(await (await call('1',`battle/${turnBattle}`,'POST',{action:'submit',key:'p:80',kind:'move',targets:[absorberKey],move:{name:'Absorb fixture',type:'water',category:'special',power:2},roll:{mode:'successes',successes:4}})).json()).pendingId;
  const priorHp=await absorbHp();
  const stage=await (await call('1',`battle/${turnBattle}`,'POST',{action:'roll_damage',pendingId:pid,targetKey:absorberKey,beforeDefense:4,luckyPower:2,defense:0,autoBonuses:false,roll:{mode:'successes',successes:3}})).json();
  assert.equal(stage.damage,0);assert.equal(stage.details.abilityImmunity,'Assorbacqua');
  assert.equal(await absorbHp(),priorHp);
  const command={action:'resolve',pendingId:pid,decision:'confirm',absorbHealing,requestId};
  const resolved=await (await call('1',`battle/${turnBattle}`,'POST',command)).json();
  assert.deepEqual(await (await call('1',`battle/${turnBattle}`,'POST',command)).json(),resolved);
};
await absorbShot('standard',false,'absorb-declined-0001');
assert.equal(await absorbHp(),4);
for(const [i,mode] of ['standard','average','maximum','lucky'].entries()){
  await absorbShot(mode,true,`absorb-healing-${i}-once`);
  assert.equal(await absorbHp(),[5,6,7,7][i]);
}
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'next'})).status,200);
await absorbShot('standard',true,'absorb-new-round-once');
assert.equal(await absorbHp(),8);
await absorbShot('standard',true,'absorb-at-full-hp-once');
assert.equal(await absorbHp(),8);
assert.equal((await call('1',`battle/${turnBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${turnBattle}`,'DELETE')).status,200);

// Weather effects use selected abilities and combine base healing/damage before applying HP.
const weatherProfile=structuredClone(modifierProfile);
weatherProfile.abilities=[{id:8201,name:'Copripioggia',slug:'rain-dish'}];
sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(weatherProfile));
const weatherRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
Object.assign(weatherRoster.pokemon.find(p=>p.values.dbId===80).values,{hpCurrent:2,statusCondition:'Sano'});
sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='master' AND trainer=2").run(JSON.stringify(weatherRoster));
const weatherBattle=(await (await call('1','battle','POST',{name:'Weather rounds'})).json()).id;
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blu'})).status,200);
for(const [name,abilities] of [['Dry',['dry-skin']],['Solar',['solar-power']],['Ice',['ice-body']],['Hydration',['hydration']],['Guard',['solar-power','magic-guard']]])
  assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name,abilities,hpMax:6,types:'normal',team:'rosso'})).status,200);
await selectOwnedBattleAbilities(weatherBattle);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'start'})).status,200);
const weatherView=async()=>(await (await call('1',`battle/${weatherBattle}`)).json()).battle.state;
const weatherKeys=Object.fromEntries((await weatherView()).participants.map(p=>[p.name,p.key]));
for(const name of ['Dry','Solar','Ice','Guard'])assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'participant',key:weatherKeys[name],hpDelta:-4})).status,200);
for(const key of ['p:80',weatherKeys.Hydration])assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'condition_edit',key,condition:'burn'})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'field',kind:'Meteo',scope:'global',presetId:'pioggia'})).status,200);
const rainRound={action:'next',requestId:'weather-rain-round-once'};
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',rainRound)).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',rainRound)).status,200);
assert.equal((await weatherView()).participants.find(p=>p.key==='p:80').hp.current,1);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).hpCurrent,1);
assert.equal((await weatherView()).participants.find(p=>p.key===weatherKeys.Hydration).conditions.length,0);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'condition_edit',key:'p:80',condition:'burn',remove:true})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'field',kind:'Meteo',scope:'global',presetId:'sole-cocente'})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'next'})).status,200);
for(const name of ['Dry','Solar'])assert.equal((await weatherView()).participants.find(p=>p.key===weatherKeys[name]).hp.current,1);
assert.equal((await weatherView()).participants.find(p=>p.key===weatherKeys.Guard).hp.current,2);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name:'Airlock',abilities:['air-lock'],hpMax:6,team:'rosso'})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'next'})).status,200);
for(const name of ['Dry','Solar'])assert.equal((await weatherView()).participants.find(p=>p.key===weatherKeys[name]).hp.current,1);
const airlockKey=(await weatherView()).participants.find(p=>p.name==='Airlock').key;
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'participant',key:airlockKey,active:false})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'field',key:'climate',presetId:'grandine'})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await weatherView()).participants.find(p=>p.key===weatherKeys.Ice).hp.current,3);
assert.equal((await call('1',`battle/${weatherBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${weatherBattle}`,'DELETE')).status,200);

// A campaign change between heal calculation and its D1 batch must reject the entire command.
const healRaceRoster=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state);
Object.assign(healRaceRoster.pokemon.find(p=>p.values.dbId===80).values,{hpCurrent:2,statusCondition:'Sano'});
sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='master' AND trainer=2").run(JSON.stringify(healRaceRoster));
const healRaceClock=sql.prepare("SELECT effects FROM campaign_clock WHERE campaign='master'").get().effects;
sql.prepare("UPDATE campaign_clock SET effects='[]' WHERE campaign='master'").run();
const healRaceBattle=(await (await call('1','battle','POST',{name:'Healing CAS'})).json()).id;
assert.equal((await call('1',`battle/${healRaceBattle}`,'POST',{action:'add',kind:'pokemon',trainerId:2,pokemonId:80})).status,200);
await selectOwnedBattleAbilities(healRaceBattle);
assert.equal((await call('1',`battle/${healRaceBattle}`,'POST',{action:'start'})).status,200);
const healRacePending=(await (await call('1',`battle/${healRaceBattle}`,'POST',{action:'submit',kind:'held',key:'p:80',hpDelta:1})).json()).pendingId;
assert.ok(healRacePending);
const healRaceCommand={action:'resolve',pendingId:healRacePending,decision:'confirm',requestId:'heal-race-request-once'};
const healRaceBefore=sql.prepare('SELECT revision,state_json FROM battle_encounters WHERE id=?').get(healRaceBattle);
const healRaceRosterBefore=sql.prepare("SELECT revision,state FROM roster WHERE campaign='master' AND trainer=2").get();
const healRaceEventsBefore=sql.prepare('SELECT count(*) n FROM battle_events WHERE battle=?').get(healRaceBattle).n;
const realBatch=DB.batch;
for(const race of ['clock','wounds']){
  DB.batch=items=>{
    DB.batch=realBatch;
    if(race==='clock')sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(JSON.stringify([{state:'active',pokemon_id:80,effect_json:JSON.stringify({type:'healingBlock'})}]));
    else sql.prepare("INSERT INTO battle_shadow_wounds(id,campaign,pokemon_id,amount,expires_at_hour,source) VALUES (999990,'master',80,8,NULL,'race fixture')").run();
    return realBatch(items);
  };
  try{assert.equal((await call('1',`battle/${healRaceBattle}`,'POST',healRaceCommand)).status,409);}
  finally{DB.batch=realBatch;}
  assert.deepEqual(sql.prepare('SELECT revision,state_json FROM battle_encounters WHERE id=?').get(healRaceBattle),healRaceBefore);
  assert.deepEqual(sql.prepare("SELECT revision,state FROM roster WHERE campaign='master' AND trainer=2").get(),healRaceRosterBefore);
  assert.equal(sql.prepare('SELECT count(*) n FROM battle_events WHERE battle=?').get(healRaceBattle).n,healRaceEventsBefore);
  assert.equal(sql.prepare('SELECT count(*) n FROM battle_request_receipts WHERE battle=? AND request_id=?').get(healRaceBattle,healRaceCommand.requestId).n,0);
  sql.prepare("UPDATE campaign_clock SET effects='[]' WHERE campaign='master'").run();
  sql.prepare("DELETE FROM battle_shadow_wounds WHERE id=999990 AND campaign='master'").run();
}
assert.equal((await call('1',`battle/${healRaceBattle}`,'POST',healRaceCommand)).status,200);
assert.equal((await call('1',`battle/${healRaceBattle}`,'POST',healRaceCommand)).status,200);
assert.equal(monOf(80)(sql.prepare("SELECT state FROM roster WHERE campaign='master' AND trainer=2").get().state).hpCurrent,3);
assert.equal((await call('1',`battle/${healRaceBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${healRaceBattle}`,'DELETE')).status,200);
sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(healRaceClock);

// The defense CAS uses four parameters for 64 targets, while checking every target's bases and context.
const defenseGuardSnapshot=(await readBattleDefense(DB,'master',99001)).snapshot;
const defenseGuardMap=JSON.stringify(Object.fromEntries(Array.from({length:64},(_,i)=>[99001+i,defenseGuardSnapshot])));
const defenseGuardQuery=sql.prepare(`SELECT NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value IS NOT (${battleDefenseGuardSQL})) valid`);
const defenseGuardValid=()=>defenseGuardQuery.get(defenseGuardMap,'master','master','master').valid;
assert.equal(defenseGuardValid(),1);
sql.prepare("INSERT INTO defensive_traits(campaign,pokemon,mode,defense,special_defense) VALUES ('master',99017,'separate',3,2)").run();
assert.equal(defenseGuardValid(),0);
sql.prepare("DELETE FROM defensive_traits WHERE campaign='master' AND pokemon=99017").run();
assert.equal(defenseGuardValid(),1);
const defenseGuardClock=sql.prepare("SELECT effects FROM campaign_clock WHERE campaign='master'").get().effects;
sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(JSON.stringify([...JSON.parse(defenseGuardClock),{state:'inactive',pokemon_id:99001,effect_json:'{}'}]));
assert.equal(defenseGuardValid(),0);
sql.prepare("UPDATE campaign_clock SET effects=? WHERE campaign='master'").run(defenseGuardClock);
assert.equal(defenseGuardValid(),1);

// Flat defensive abilities are applied exactly once in Standard, Average, Maximum and Lucky.
const flatBattle=(await (await call('1','battle','POST',{name:'Flat ability damage'})).json()).id;
for(const [name,abilities] of [['Flat source',[]],['Heatproof target',['heatproof']],['Dry target',['dry-skin']]])
  assert.equal((await call('1',`battle/${flatBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name,abilities,hpMax:10,types:'normal',team:name==='Flat source'?'blu':'rosso'})).status,200);
assert.equal((await call('1',`battle/${flatBattle}`,'POST',{action:'start'})).status,200);
const flatView=async()=>(await (await call('1',`battle/${flatBattle}`)).json()).battle.state;
const flatKeys=Object.fromEntries((await flatView()).participants.map(p=>[p.name,p.key]));
for(const [damageMode,expected] of [['standard',1],['average',0],['maximum',2],['lucky',3]]){
  assert.equal((await call('1',`battle/${flatBattle}`,'POST',{action:'settings',combatRules:{damageMode}})).status,200);
  const pid=(await (await call('1',`battle/${flatBattle}`,'POST',{action:'submit',key:flatKeys['Flat source'],kind:'move',targets:[flatKeys['Heatproof target']],move:{name:'Fire fixture',type:'fire',category:'special',power:2},roll:{mode:'successes',successes:4}})).json()).pendingId;
  const stage=await (await call('1',`battle/${flatBattle}`,'POST',{action:'roll_damage',pendingId:pid,targetKey:flatKeys['Heatproof target'],beforeDefense:4,luckyPower:2,defense:0,autoBonuses:false,roll:{mode:'successes',successes:3}})).json();
  assert.equal(stage.damage,expected);
  assert.equal(stage.details.abilityDamageAdjustments.Antifuoco,-2);
  const resolution=await (await call('1',`battle/${flatBattle}`,'POST',{action:'resolve',pendingId:pid,decision:'confirm'})).json();
  assert.equal(resolution.applied[flatKeys['Heatproof target']].delta,-expected||0);
  // PHP already_acted allows one action per turn, so advance to a fresh turn for the next
  // damage-mode cycle (and for the Dry-target shot below).
  assert.equal((await call('1',`battle/${flatBattle}`,'POST',{action:'advance_turn'})).status,200);
}
assert.equal((await call('1',`battle/${flatBattle}`,'POST',{action:'settings',combatRules:{damageMode:'standard'}})).status,200);
const dryMove=(await (await call('1',`battle/${flatBattle}`,'POST',{action:'submit',key:flatKeys['Flat source'],kind:'move',targets:[flatKeys['Dry target']],move:{name:'Fire fixture',type:'fire',category:'special'},roll:{mode:'successes',successes:4}})).json()).pendingId;
const dryResolution=await (await call('1',`battle/${flatBattle}`,'POST',{action:'resolve',pendingId:dryMove,decision:'confirm',attackType:'fire',category:'special',successes:3,defense:0})).json();
assert.equal(dryResolution.applied[flatKeys['Dry target']].delta,-4);
assert.equal((await call('1',`battle/${flatBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${flatBattle}`,'DELETE')).status,200);

// A landed move's minimum precedes resistance; Lucky keeps its explicit zero floor.
const minBattle=(await (await call('1','battle','POST',{name:'Minimum damage and environment'})).json()).id;
for(const name of ['Minimum source','Minimum target'])assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'add',kind:'pokemon',custom:true,name,types:'normal',hpMax:30,team:name==='Minimum source'?'blu':'rosso'})).status,200);
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'start'})).status,200);
const minView=async()=>(await (await call('1',`battle/${minBattle}`)).json()).battle.state;
const minKeys=Object.fromEntries((await minView()).participants.map(p=>[p.name,p.key]));
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'participant',key:minKeys['Minimum source'],hpDelta:-29})).status,200);
const minShot=async(type,category,roll,beforeDefense,luckyPower=0)=>{
  // PHP already_acted allows one action per turn, so each shot runs on a fresh turn.
  // advance_turn leaves the field climate/terrain intact for the damage math below.
  assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'advance_turn'})).status,200);
  const pid=(await (await call('1',`battle/${minBattle}`,'POST',{action:'submit',kind:'move',key:minKeys['Minimum source'],targets:[minKeys['Minimum target']],move:{name:'Minimum fixture',type,category,power:0},roll:{mode:'successes',successes:1}})).json()).pendingId;
  const stage=await (await call('1',`battle/${minBattle}`,'POST',{action:'roll_damage',pendingId:pid,targetKey:minKeys['Minimum target'],beforeDefense,defense:0,autoBonuses:false,luckyPower,roll})).json();
  assert.ok(stage.damageRoll);
  assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'resolve',pendingId:pid,decision:'confirm'})).status,200);
  return stage;
};
for(const mode of ['standard','average','maximum','lucky']){
  assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'settings',combatRules:{damageMode:mode}})).status,200);
  const stage=await minShot('normal','physical',{mode:'successes',successes:0},1);
  assert.equal(stage.damage,mode==='lucky'?0:1);
}
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'settings',combatRules:{damageMode:'standard'}})).status,200);
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'field',key:'climate',presetId:'sole-cocente'})).status,200);
const sunnyDamage=await minShot('fire','special',{mode:'physical',faces:[6,6,6,6,6]},4);
assert.equal(sunnyDamage.damageRoll.pool,5);
assert.equal(sunnyDamage.damageBreakdown.weatherDice,1);
assert.equal(sunnyDamage.damage,2);
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'next'})).status,200);
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'field',key:'climate',presetId:'pioggia'})).status,200);
const rainyDamage=await minShot('fire','special',{mode:'successes',successes:0},1);
assert.equal(rainyDamage.damage,1);
assert.equal(rainyDamage.details.weatherReduction,1);
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'field',key:'terrain',presetId:'terrain-electric'})).status,200);
const terrainDamage=await minShot('electric','special',{mode:'successes',successes:2},1);
assert.equal(terrainDamage.damageRoll.pool,2);
assert.equal(terrainDamage.damage,2);
assert.equal((await call('1',`battle/${minBattle}`,'POST',{action:'end'})).status,200);
assert.equal((await call('1',`battle/${minBattle}`,'DELETE')).status,200);

// One move, one accuracy and one action, even with separate target confirmations.
{
  const faces=progressiveDamageRoll({mode:'physical',faces:[2,6,5]},3).roll;
  assert.deepEqual(progressiveDamageRoll({mode:'physical'},2,faces).roll.faces,[2,6]);
  const aggregate=progressiveDamageRoll({mode:'successes',successes:2},3).roll;
  assert.throws(()=>progressiveDamageRoll({mode:'successes',pool:0,successes:0},2,aggregate));
  const smaller=progressiveDamageRoll({mode:'successes',successes:1},2,aggregate);
  assert.equal(smaller.independentTargetRoll,true);
  assert.equal(smaller.roll.successes,1);
  const path='battle/'+(await (await call('1','battle','POST',{name:'Progressive damage'})).json()).id;
  const post=async(body,status=200)=>{
    const res=await call('1',path,'POST',body);
    const data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async()=>(await (await call('1',path)).json()).battle.state;
  for(const [name,defense] of [['Source',1],['Hard',4],['Soft',1],['Equal',1]]){
    await post({action:'add',kind:'pokemon',custom:true,name,defense,abilities:name==='Hard'?['tangled-feet']:[],hpMax:50,team:name==='Source'?'blue':'red'});
  }
  await post({action:'settings',combatRules:{actionLimit:1,damageMode:'standard'}});
  await post({action:'start'});
  const {Source:key,Hard:hard,Soft:soft,Equal:equal}=Object.fromEntries((await view()).participants.map(p=>[p.name,p.key]));
  const move={action:'submit',kind:'move',key,targets:[soft,hard,equal],move:{name:'Area',type:'normal',category:'physical',power:2},roll:{mode:'successes',successes:1}};
  let {pendingId}=await post(move);
  const stage=(targetKey,roll,status=200)=>post({action:'roll_damage',pendingId,targetKey,roll},status);
  const confirm=(targetKey,status=200)=>post({action:'resolve',pendingId,targetKey,decision:'confirm'},status);
  const actor=async k=>(await view()).participants.find(p=>p.key===k);
  assert.equal((await view()).pending[0].highestDefense,4);
  await stage(soft,{beforeDefense:6,mode:'digital'},409);
  const first=await stage(hard,{mode:'physical',beforeDefense:5,situational:1,faces:[5,1]});
  assert.equal(first.damage,1);
  const command={action:'resolve',pendingId,targetKey:hard,decision:'confirm',requestId:'progressive-first-confirm'};
  assert.deepEqual((await post(command)).remainingTargets,[soft,equal]);
  await post(command);
  assert.equal((await actor(hard)).hp.current,49);
  assert.equal((await actor(soft)).hp.current,50);
  assert.equal((await actor(key)).roundActions,1);
  const pending=(await view()).pending[0];
  assert.deepEqual(pending.originalTargets,move.targets);
  assert.equal(pending.counted,true);
  assert.equal(pending.highestDefense,1);
  assert.equal(pending.damageLadder.roll.pool,2);
  await confirm(hard,404);
  await post(move,409);
  await post({action:'next'},409);
  await stage(soft,{mode:'digital'},409);
  await stage(soft,{mode:'physical',faces:[1,2]},400);
  const second=await stage(soft,{mode:'physical',beforeDefense:99,situational:0,faces:[6,6,2]});
  assert.deepEqual(second.damageRoll.faces,[5,1,6,6,2]);
  assert.equal(second.details.additionalDice,3);
  assert.equal(second.damage,3);
  await confirm(soft);
  const reuse=await stage(equal,{mode:'physical',faces:[]});
  assert.deepEqual(reuse.damageRoll,second.damageRoll);
  assert.equal(reuse.details.additionalDice,0);
  await confirm(equal);
  assert.equal((await view()).pending.length,0);
  assert.equal((await actor(key)).roundActions,1);
  for(const mode of ['average','maximum','lucky','standard']){
    await post({action:'next'});
    await post({action:'settings',combatRules:{damageMode:mode}});
    pendingId=(await post({...move,targets:[hard,soft]})).pendingId;
    const initial=await stage(hard,{mode:'successes',successes:1,beforeDefense:5});
    await confirm(hard);
    if(mode==='standard')await stage(soft,{mode:'successes',successes:4},400);
    const result=await stage(soft,{mode:'successes',successes:mode==='standard'?2:0});
    assert.equal(result.damageRoll.successes,{average:2,maximum:4,lucky:1,standard:3}[mode]);
    if(mode==='lucky'){
      assert.equal(initial.damage,0);
      assert.equal(result.damage,2);
      assert.equal(result.details.additionalDice,0);
    }
    await confirm(soft);
    assert.equal((await actor(key)).roundActions,1);
  }
  await post({action:'next'});
  pendingId=(await post(move)).pendingId;
  const reply=await post({action:'submit',kind:'evade',key:hard,reactionTo:pendingId,roll:{mode:'successes',successes:2}});
  await stage(hard,{mode:'digital',beforeDefense:6},409);
  await post({action:'resolve',pendingId:reply.pendingId,decision:'confirm'});
  assert.equal((await view()).pending[0].highestDefense,1);
  await stage(hard,{mode:'digital',beforeDefense:6},409);
  const dodge=await post({action:'resolve',pendingId,targetKey:hard,decision:'confirm',applyCondition:true,condition:'poison'});
  assert.equal(dodge.applied[hard].blocked,'evade');
  assert.equal((await actor(hard)).conditions.length,0);
  const digital=await stage(soft,{mode:'digital',beforeDefense:6});
  assert.deepEqual((await stage(equal,{mode:'digital'})).damageRoll.faces,digital.damageRoll.faces);
  const hp=(await actor(equal)).hp.current;
  await confirm(soft);
  await post({action:'resolve',pendingId,decision:'cancel'});
  assert.equal((await actor(equal)).hp.current,hp);
  assert.equal((await actor(key)).roundActions,1);
  await post({action:'next'});
  await post({action:'condition_edit',key:hard,condition:'confusion'});
  pendingId=(await post(move)).pendingId;
  const preview=(await view()).pending[0];
  assert.equal(preview.fieldByTarget[hard].missed,true);
  assert.equal(preview.fieldByTarget[soft].missed,false);
  assert.equal(preview.highestDefense,1);
  await stage(hard,{mode:'digital',beforeDefense:6},409);
  await confirm(hard,409);
  const lastReply=await post({action:'submit',kind:'noDefense',key:equal,reactionTo:pendingId});
  await stage(equal,{mode:'digital',beforeDefense:6},409);
  await post({action:'resolve',pendingId,targetKey:soft,decision:'confirm',successes:5},409);
  await stage(soft,{mode:'successes',beforeDefense:5,successes:2});
  await confirm(soft);
  assert.deepEqual((await view()).pending.find(p=>p.id===pendingId).targets,[hard,equal]);
  await post({action:'resolve',pendingId:lastReply.pendingId,decision:'confirm'});
  await stage(equal,{mode:'successes',successes:0});
  await confirm(equal);
  await post({action:'resolve',pendingId,targetKey:hard,decision:'fail'});
  assert.equal((await actor(key)).roundActions,1);
  await post({action:'end'});
  assert.equal((await call('1',path,'DELETE')).status,200);
}

// Canonical move scope, projected as the player sees it, then checked again on submit.
{
  const priorProfile=sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile;
  const priorCatalogue=sql.prepare('SELECT record FROM battle_move_catalog WHERE id=880').get().record;
  const profile=JSON.parse(priorProfile);
  profile.derived.targetLimit=2;
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(profile));
  const scope=target=>sql.prepare('UPDATE battle_move_catalog SET record=? WHERE id=880').run(JSON.stringify({...JSON.parse(priorCatalogue),target}));
  scope('Area');
  const id=(await (await call('1','battle','POST',{name:'Catalogued area targets'})).json()).id;
  const path='battle/'+id;
  const post=async(body,actor='1',status=200)=>{
    const res=await call(actor,path,'POST',body);
    const data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async(actor='1')=>(await (await call(actor,path)).json()).battle.state;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  for(const name of ['Ally','Enemy','Other','Hidden','Far','KO']){
    await post({action:'add',kind:'pokemon',custom:true,name,team:name==='Ally'?'blue':'red',visible:name!=='Hidden'});
  }
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const {Ally,Enemy,Other,Hidden,Far,KO}=Object.fromEntries((await view()).participants.map(p=>[p.name,p.key]));
  await post({action:'participant',key:Far,manualOutOfRange:true});
  await post({action:'participant',key:KO,hpDelta:-6});
  const projected=async()=>(await view('2')).participants.find(p=>p.key==='p:80').pokemon.moves.find(m=>m.id===8002);
  assert.equal((await projected()).targetMode,'area');
  assert.deepEqual((await projected()).targetCandidates,[Ally,Enemy,Other]);
  const move={action:'submit',kind:'move',moveId:8002,key:'p:80',roll:{mode:'successes',successes:2}};
  await post({...move,targets:[Ally,Enemy]},'2',409);
  await post({...move,targets:[Hidden,Other]},'2',404);
  await post({...move,targets:[Far,Enemy]},'2',409);
  const area=await post(move,'2');
  assert.deepEqual((await view('2')).pending[0].targets,[Enemy,Other]);
  await post({action:'roll_damage',pendingId:area.pendingId,targetKey:Enemy,roll:{mode:'digital'}});
  const own=(await view('2')).pending[0];
  assert.equal(own.damageLadder,undefined);
  assert.equal(own.fieldByTarget,undefined);
  await post({action:'resolve',pendingId:area.pendingId,decision:'cancel'});
  await post({action:'participant',key:Other,manualOutOfRange:true});
  const mixed=await post(move,'2');
  assert.deepEqual((await view('2')).pending[0].targets,[Enemy,Ally]);
  await post({action:'resolve',pendingId:mixed.pendingId,decision:'cancel'});
  scope('Tutti i nemici a portata');
  assert.deepEqual((await projected()).targetCandidates,[Enemy]);
  await post({...move,targets:[Enemy,Ally]},'2',409);
  scope('Un nemico');
  await post({...move,targets:[Enemy,Ally]},'2',409);
  await post({...move,targets:[Far],manualRangeGrant:Far},'2',403);
  const single=await post({...move,targets:[Enemy]},'2');
  await post({action:'participant',key:Enemy,manualOutOfRange:true});
  await post({action:'roll_damage',pendingId:single.pendingId,targetKey:Enemy},'1',409);
  await post({action:'resolve',pendingId:single.pendingId,decision:'cancel'});
  await post({action:'participant',key:Enemy,manualOutOfRange:false});
  await post({action:'participant',key:Other,manualOutOfRange:false});
  scope('Un nemico casuale');
  await post({...move,tableTarget:Other},'2',403);
  const random=await post({...move,tableTarget:Enemy});
  await post({action:'resolve',pendingId:random.pendingId,decision:'cancel'});
  const lastRandom=await post({...move,tableTarget:Other});
  assert.deepEqual((await view()).pending[0].targets,[Enemy]);
  await post({action:'resolve',pendingId:lastRandom.pendingId,decision:'cancel'});
  await post({action:'end'});
  assert.equal((await call('1',path,'DELETE')).status,200);
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(priorProfile);
  sql.prepare('UPDATE battle_move_catalog SET record=? WHERE id=880').run(priorCatalogue);
}

// The same authoritative item contributes only once per move and per recipient.
{
  const prior=sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile;
  const book=sql.prepare('SELECT record FROM battle_move_catalog WHERE id=880').get().record;
  const setProfile=sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80");
  const setBook=sql.prepare("UPDATE battle_move_catalog SET record=? WHERE id=880");
  const card=JSON.parse(prior);
  card.derived.targetLimit=2;
  setProfile.run(JSON.stringify({...card,heldItemId:9901,heldInventoryId:997,heldItemName:'Modulo prova'}));
  sql.prepare("INSERT INTO held_catalog VALUES ('master',9901,?)").run(JSON.stringify({
    kind:'held',name:'Modulo prova',heldEffects:[
      {kind:'chosenStat',amount:2,excludeStats:['dex']},{kind:'accuracyDice',amount:2},
      {kind:'damageDice',moveType:'water',amount:2},{kind:'chanceDiceBonus',amount:2,existingChanceOnly:true},
      {kind:'addedConditionChance',condition:'flinch',chanceDice:1,moveCategories:['special']}
    ]
  }));
  setBook.run(JSON.stringify({...JSON.parse(book),target:'Tutti i nemici a portata',mechanics_json:JSON.stringify({
    version:1,mechanics:[{kind:'catalogMove',category:'Speciale',moveType:'Acqua',accuracy:'Destrezza + Canalizzazione',
      damage:'Speciale + 2',power:'2',properties:'',penalty:0,reaction:''},{kind:'closeoutDice',mode:'firstAction'}]
  })}));
  const id=(await (await call('1','battle','POST',{name:'Equipment'})).json()).id;
  const path='battle/'+id,key='p:80';
  const post=async(body,actor='1',expected=200)=>{
    const res=await call(actor,path,'POST',body),data=await res.json();
    assert.equal(res.status,expected,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async(actor='1')=>(await (await call(actor,path)).json()).battle.state;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  for(const name of ['One','Two'])
    await post({action:'add',kind:'pokemon',custom:true,name,team:'red',hpMax:50,types:'normal',defense:3,specialDefense:3});
  await selectOwnedBattleAbilities(id);
  await post({action:'settings',environmentsV6:['forest','plain','forest','grass'],nightV6:true,combatRules:{actionLimit:5,damageMode:'maximum',autoRoll:false}});
  await post({action:'start'});
  const environment=(await view('2')).environment;
  assert.deepEqual(environment.allowedV6,['plain','forest']);
  assert.equal(environment.v6Night,true);
  assert.equal(environment.legacyTerrainV6,undefined);
  assert.deepEqual((await view()).environment.legacyTerrainV6,['grass']);
  const actors=(await view()).participants;
  const targets=actors.filter(p=>p.key!==key).map(p=>p.key);
  const move={action:'submit',kind:'move',moveId:8002,key,targets,roll:{mode:'successes',successes:2}};
  const choice={action:'ability_choice',key,ability:'held-stat',choice:'ins'};
  assert.equal(actors.find(p=>p.key===key).abilityChoices['held-stat'].options.ins,'Intuito');
  await post(move,'2',409);
  await post(choice,'2',403);
  await post({...choice,choice:'dex'},'1',400);
  await post(choice);
  const mon=(await view()).participants.find(p=>p.key===key).pokemon;
  assert.equal(mon.stats.ins,4);
  assert.equal(mon.moves.find(m=>m.id===8002).previewAccuracyPool,6);
  const {pendingId}=await post(move,'2');
  const pending=(await view()).pending[0];
  assert.equal(pending.roll.pool,6);
  assert.equal(pending.damageBase,8);
  assert.equal(pending.conditionalDamageDice.strumento,2);
  assert.equal((await view('2')).heldChoices,undefined);
  for(const targetKey of targets){
    const hit=await post({action:'roll_damage',pendingId,targetKey});
    assert.equal(hit.details.poolModifiers.strumento,2);
    assert.equal(hit.damageRoll.pool,8);
    const command={action:'resolve',decision:'confirm',pendingId,targetKey,requestId:'equipment-'+targets.indexOf(targetKey)};
    const {addedEffects}=await post(command);
    assert.deepEqual((await post(command)).addedEffects,addedEffects);
    assert.deepEqual(addedEffects.map(g=>[g.group,g.opportunity.length]),[['held_flinch',3]]);
  }
  // PHP blocks a same-round re-submit of a normal move (move_already_used, maxRepeats=1).
  await post(move,'2',409);
  await post({action:'next'});
  const terrainRecord=JSON.parse(sql.prepare('SELECT record FROM battle_move_catalog WHERE id=880').get().record);
  const terrainProfile=JSON.parse(terrainRecord.mechanics_json);
  for(const [presetId,mode,bonus] of [['terrain-fairy','misty',4],['terrain-psychic','misty',0],['terrain-psychic','psychic',2]]){
    await post({action:'field',key:'test-terrain',presetId,rounds:2});
    terrainProfile.mechanics[1]={kind:'closeoutDice',mode};
    setBook.run(JSON.stringify({...terrainRecord,mechanics_json:JSON.stringify(terrainProfile)}));
    const action=await post(move,'2');
    assert.equal((await view()).pending[0].damageBase,6+bonus);
    await post({action:'resolve',decision:'cancel',pendingId:action.pendingId});
  }
  const scaled={kind:'damageDiceScaled',source:'userMissingHp',maxMagnitude:5,amountPerUnit:1};
  const scaledBook=rule=>setBook.run(JSON.stringify({...JSON.parse(book),target:'Un nemico',
    mechanics_json:JSON.stringify({version:1,mechanics:[rule]})}));
  const single={...move,targets:[targets[0]],roll:{mode:'successes',successes:3}};
  scaledBook({...scaled,source:'invalid'});
  await post(single,'2',501);
  scaledBook(scaled);
  const queued=await post(single,'2');
  const missing=Math.min(5,mon.hpMax-mon.hpCurrent);
  assert.equal((await view('2')).pending[0].mechanic,undefined);
  assert.equal((await view()).pending[0].fieldByTarget[targets[0]].dice,missing);
  const rolled=await post({action:'roll_damage',pendingId:queued.pendingId,targetKey:targets[0]});
  assert.equal(rolled.details.poolModifiers['Meccanica mossa']??0,missing);
  await post({action:'resolve',decision:'cancel',pendingId:queued.pendingId});
  await post({action:'next'});
  await post({action:'next'});
  const shieldBook=slug=>setBook.run(JSON.stringify({...JSON.parse(book),slug,target:'Chi la usa',
    mechanics_json:JSON.stringify({version:1,mechanics:[{kind:'catalogMove',category:'Supporto',moveType:'Normale',
      accuracy:'Destrezza + Canalizzazione',damage:'—',power:'—',properties:'',penalty:0,reaction:'Reazione 3'}]})}));
  shieldBook('protect');
  const shield={...move,targets:[key],roll:{mode:'successes',successes:4}};
  const firstShield=await post(shield,'2');
  await post({action:'resolve',decision:'confirm',pendingId:firstShield.pendingId});
  const protectedNow=async()=>!!(await view()).participants.find(p=>p.key===key).protected;
  assert.equal(await protectedNow(),true);
  shieldBook('detect');
  await post(shield,'2',409);
  const attack=()=>post({action:'submit',kind:'move',key:targets[0],targets:[key],move:{name:'Azione',category:'Fisica'},roll:{mode:'successes',successes:2}});
  const firstAttack=await attack();
  const stopped=await post({action:'resolve',pendingId:firstAttack.pendingId,decision:'confirm',successes:4,defense:0,applyCondition:true,condition:'burn'});
  assert.equal(stopped.applied[key].shieldReduction,3);
  assert.equal(stopped.applied[key].delta,-1);
  assert.equal((await view()).participants.find(p=>p.key===key).conditions.some(c=>c.id==='burn'),false);
  assert.equal(await protectedNow(),false);
  await post({action:'next'});
  const incoming=await attack();
  const reaction=await post({...shield,reactionTo:incoming.pendingId,deferAccuracy:true},'2');
  const rolledShield=await post({action:'roll_accuracy',pendingId:reaction.pendingId,roll:shield.roll});
  assert.equal(rolledShield.roll.accuracyPenalty,2);
  await post({action:'resolve',pendingId:reaction.pendingId,decision:'confirm'});
  assert.equal(await protectedNow(),false);
  const defended=await post({action:'roll_damage',pendingId:incoming.pendingId,targetKey:key,beforeDefense:2});
  assert.equal(defended.details.shieldReduction,3);
  const reacted=await post({action:'resolve',pendingId:incoming.pendingId,decision:'confirm'});
  assert.equal(reacted.applied[key].delta,0);
  await post({action:'next'});
  await post({action:'next'});
  const resetShield=await post(shield,'2');
  assert.equal(resetShield.roll.accuracyPenalty,0);
  await post({action:'resolve',pendingId:resetShield.pendingId,decision:'cancel'});
  await post({action:'next'});
  await post({action:'next'});
  const shieldRecord=JSON.parse(sql.prepare('SELECT record FROM battle_move_catalog WHERE id=880').get().record);
  const shieldProfile=JSON.parse(shieldRecord.mechanics_json);
  shieldProfile.mechanics.push({kind:'shieldProfile',scope:'resolvedRecipients',reduction:3,negateAdded:true});
  setBook.run(JSON.stringify({...shieldRecord,slug:'wide-guard',mechanics_json:JSON.stringify(shieldProfile)}));
  const guard=await post(shield,'2');
  await post({action:'resolve',pendingId:guard.pendingId,decision:'confirm'});
  assert.equal(await protectedNow(),true);
  await post({action:'settings',combatRules:{damageMode:'lucky'}});
  const luckyAttack=await attack();
  const guarded=await post({action:'roll_damage',pendingId:luckyAttack.pendingId,targetKey:key,beforeDefense:2,luckyPower:3,
    roll:{mode:'successes',successes:1}});
  assert.equal(guarded.details.shieldReduction,3);
  assert.equal(guarded.damage,Math.max(0,4-guarded.details.defense-3));
  await post({action:'resolve',pendingId:luckyAttack.pendingId,decision:'confirm'});
  assert.equal(await protectedNow(),true);
  await post({action:'next'});
  assert.equal(await protectedNow(),false);
  await post({action:'next'});
  const contactBook=contact=>setBook.run(JSON.stringify({...shieldRecord,slug:'baneful-bunker',
    mechanics_json:JSON.stringify({version:1,mechanics:[...shieldProfile.mechanics,{kind:'shieldContact',...contact}]})}));
  contactBook({dice:100});
  await post(shield,'2',501);
  contactBook({condition:'poison'});
  const bunker=await post(shield,'2');
  await post({action:'resolve',pendingId:bunker.pendingId,decision:'confirm'});
  const contactAttack=await attack();
  await post({action:'roll_damage',pendingId:contactAttack.pendingId,targetKey:key,beforeDefense:2,luckyPower:0,
    roll:{mode:'successes',successes:1}});
  const contactResolve={action:'resolve',pendingId:contactAttack.pendingId,decision:'confirm',requestId:'contact-once'};
  const attackerConditions=async()=>(await view()).participants.find(p=>p.key===targets[0]).conditions.map(c=>c.id).sort();
  const priorConditions=await attackerConditions();
  assert.ok(!priorConditions.includes('poison'));
  const counter=await post(contactResolve);
  assert.equal(counter.addedEffects[0].group,'shieldContact');
  assert.deepEqual((await post(contactResolve)).addedEffects,counter.addedEffects);
  assert.equal(await protectedNow(),false);
  assert.deepEqual(await attackerConditions(),[...priorConditions,'poison'].sort());
  await post({action:'end'});
  assert.equal((await call('1',path,'DELETE')).status,200);
  setProfile.run(prior);
  setBook.run(book);
  sql.exec("DELETE FROM held_catalog WHERE campaign='master' AND item=9901");
}

{
  const {nextRomeMidnight}=await import('./battle-form-catalog.ts');
  for(const [from,to] of [['2026-03-29T00:00Z','2026-03-29T22:00Z'],['2026-10-25T00:00Z','2026-10-25T23:00Z']])
    assert.equal(nextRomeMidnight(Date.parse(from)/1000),Date.parse(to)/1000);
}
for(const base of ['','darmanitan-galarian']){
  const target=(base||'darmanitan')+'-zen';
  sql.exec(`SAVEPOINT zen;
    INSERT INTO species(id,dex) VALUES(90555,'#555'),(90556,'#555');
    INSERT INTO battle_form_keys VALUES(90555,'${base}'),(90556,'${target}');
    INSERT INTO pokemon_templates VALUES
      (90555,'{"stats":{"str":1,"vit":4,"dex":2,"spe":1,"ins":4},"hpBase":4}'),
      (90556,'{"stats":{"str":4,"vit":1,"dex":2,"spe":4,"ins":1},"types":"Fire / Psychic","hpBase":7,"attrLimits":{"strMax":4}}');
    UPDATE profiles SET profile=json_set(profile,'$.speciesId',90555,'$.dexNumber','#555',
      '$.stats',json('{"str":1,"vit":4,"dex":2,"spe":1,"ins":4}'),
      '$.abilities',json('[{"id":555,"name":"Stato Zen","slug":"zen-mode"}]'))
      WHERE campaign='master' AND pokemon=80;`);
  const id=(await (await call('1','battle','POST',{name:'Zen'})).json()).id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,'battle/'+id,'POST',body);
    assert.equal(res.status,status,await res.text());
  };
  const read=()=>JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE campaign='master' AND id=?").get(id).state_json);
  const key='p:80',hp=()=>read().participants[key].hpCurrent;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const saved=()=>JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile).battleProfile?.battlePersistentForm;
  await post({action:'participant',key,hpDelta:8});
  assert.ok(hp()*2>read().participants[key].hpMax);
  await post({action:'next'});
  assert.equal(saved(),undefined);
  await post({action:'participant',key,hpDelta:1-hp()});
  await post({action:'next',requestId:'zen-first'});
  const form=saved();
  assert.equal(form.slug,target);
  assert.equal(read().participants[key].types,'Fire / Psychic');
  assert.equal(hp(),1);
  await post({action:'next',requestId:'zen-first'});
  await post({action:'end'});
  assert.deepEqual(saved(),form);
  assert.equal(read().battleForms[80],undefined);
  sql.exec('ROLLBACK TO zen; RELEASE zen');
}

for(const wait of [0,1,2]){
  sql.exec(`SAVEPOINT school;
    INSERT INTO species(id,dex,base) VALUES(90746,'#746',1),(90747,'#746',0);
    INSERT INTO battle_form_keys VALUES(90746,''),(90747,'wishiwashi-school');
    INSERT INTO pokemon_templates VALUES
      (90746,'{"stats":{"str":1,"vit":4,"dex":2,"spe":1,"ins":4},"hpBase":4}'),
      (90747,'{"stats":{"str":4,"vit":1,"dex":2,"spe":4,"ins":1},"hpBase":9,"attrLimits":{"strMax":4}}');
    UPDATE profiles SET profile=json_set(profile,'$.speciesId',90746,'$.dexNumber','#746',
      '$.rank','Rookie','$.stats',json('{"str":1,"vit":4,"dex":2,"spe":1,"ins":4}'),
      '$.abilities',json('[{"id":746,"name":"Banco","slug":"schooling"}]'))
      WHERE campaign='master' AND pokemon=80;`);
  const id=(await (await call('1','battle','POST',{name:'School'})).json()).id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,'battle/'+id,'POST',body);
    assert.equal(res.status,status,await res.text());
  };
  const read=()=>JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE campaign='master' AND id=?").get(id).state_json);
  const key='p:80',hp=()=>read().participants[key].hpCurrent;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const choose={action:'ability_choice',key,ability:'schooling',choice:String(wait)};
  await post({action:'participant',key,hpDelta:1-hp()});
  await post({...choose,choice:'101'},400);
  await post(choose,403,'2');
  await post({...choose,requestId:'school-test'});
  await post({...choose,requestId:'school-test'});
  await post(choose,409);
  if(wait===2){
    await post({action:'participant',key,hpDelta:1});
    await post(choose,409);
    await post({action:'next'});
    await post({action:'next'});
    assert.equal(read().battleForms[80],undefined);
  }else{
    if(wait)await post({action:'next'});
    assert.equal(read().battleForms[80]?.rank,'Advanced');
    assert.equal(hp(),read().participants[key].hpMax);
  }
  await post({action:'end'});
  assert.equal(read().battleForms[80],undefined);
  sql.exec('ROLLBACK TO school; RELEASE school');
}

{
  sql.exec(`SAVEPOINT construct;
    INSERT INTO species(id,dex) VALUES(90718,'#718'),(90719,'#718'),(90720,'#718');
    INSERT INTO battle_form_keys VALUES(90718,'zygarde-10'),(90719,''),(90720,'zygarde-100');
    INSERT INTO pokemon_templates VALUES
      (90718,'{"stats":{"str":1,"vit":4,"dex":2,"spe":1,"ins":4},"hpBase":4}'),
      (90719,'{"stats":{"str":4,"vit":1,"dex":2,"spe":4,"ins":1},"hpBase":7,"attrLimits":{"strMax":4}}');
    INSERT INTO pokemon_templates SELECT 90720,template FROM pokemon_templates WHERE species=90718;
    UPDATE profiles SET profile=json_set(profile,'$.speciesId',90718,'$.dexNumber','#718',
      '$.stats',json('{"str":1,"vit":4,"dex":2,"spe":1,"ins":4}'),
      '$.abilities',json('[{"id":718,"name":"Sciamefusione","slug":"power-construct"}]'))
      WHERE campaign='master' AND pokemon=80;`);
  let id=(await (await call('1','battle','POST',{name:'Construct'})).json()).id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,'battle/'+id,'POST',body);
    assert.equal(res.status,status,await res.text());
  };
  const read=()=>JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE campaign='master' AND id=?").get(id).state_json);
  const key='p:80',hp=()=>read().participants[key].hpCurrent;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const saved=()=>JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile).battleProfile?.battlePersistentForm;
  for(const slug of ['','zygarde-100']){
    await post({action:'participant',key,hpDelta:1-hp(),willDelta:-1});
    await post({action:'next',requestId:'construct-'+slug});
    await post({action:'next',requestId:'construct-'+slug});
    assert.equal(saved().slug,slug);
    const p=read().participants[key];
    assert.equal(hp(),p.hpMax);
    assert.equal(p.willCurrent,p.willMax);
  }
  await post({action:'participant',key,hpDelta:1-hp()});
  await post({action:'next'});
  assert.equal(hp(),1);
  await post({action:'end'});
  assert.equal(saved().slug,'zygarde-100');
  id=(await (await call('1','battle','POST',{name:'Return'})).json()).id;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  assert.equal(read().battleForms[80].slug,'zygarde-100');
  assert.equal(hp(),1);
  await post({action:'end'});
  sql.exec('ROLLBACK TO construct; RELEASE construct');
}

// Ice Face absorbs damage, persists between battles and needs a full cold round.
{
  sql.exec(`SAVEPOINT ice_face;
    INSERT INTO species(id,dex) VALUES(90875,'#875'),(90876,'#875');
    INSERT INTO battle_form_keys VALUES(90875,''),(90876,'eiscue-no-ice');
    INSERT INTO pokemon_templates VALUES
      (90875,'{"stats":{"str":1,"vit":4,"dex":2,"spe":1,"ins":4},"hpBase":4}'),
      (90876,'{"stats":{"str":4,"vit":1,"dex":2,"spe":4,"ins":1},"hpBase":4,"attrLimits":{"strMax":4}}');
    UPDATE profiles SET profile=json_set(profile,'$.speciesId',90875,'$.dexNumber','#875',
      '$.stats',json('{"str":1,"vit":4,"dex":2,"spe":1,"ins":4}'),
      '$.abilities',json('[{"id":875,"name":"Gelofaccia","slug":"ice-face"}]'))
      WHERE campaign='master' AND pokemon=80;`);
  const id=(await (await call('1','battle','POST',{name:'Ice'})).json()).id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,'battle/'+id,'POST',body);
    assert.equal(res.status,status,await res.text());
  };
  const read=()=>JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE campaign='master' AND id=?").get(id).state_json);
  const key='p:80',hp=()=>read().participants[key].hpCurrent;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const max=read().participants[key].hpMax;
  const before=hp(),profile=()=>JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile);
  const hit={action:'participant',key,hpDelta:-1};
  assert.equal(read().participants[key].stanceHp.remaining,2);
  await post({...hit,requestId:'ice-first'});
  await post({...hit,requestId:'ice-first'});
  assert.equal(hp(),before-1);
  await post({...hit,hpDelta:-2});
  const broken=Math.min(before-3,max-5);
  assert.equal(read().participants[key].hpMax,max-5);
  assert.equal(hp(),broken);
  assert.equal(profile().battleProfile.battlePersistentForm.slug,'eiscue-no-ice');
  await post({action:'field',key:'snow',presetId:'neve',rounds:4});
  await post({action:'next'});
  assert.equal(read().battleForms[80].slug,'eiscue-no-ice');
  await post({action:'next'});
  assert.equal(read().battleForms[80].slug,'');
  assert.equal(profile().battleProfile.battlePersistentForm,undefined);
  assert.equal(hp(),broken+2);
  await post({action:'end'});
  assert.equal(hp(),broken);
  sql.exec('ROLLBACK TO ice_face; RELEASE ice_face');
}

// Stance changes use the original sheet and a single shared HP pool.
{
  sql.exec(`SAVEPOINT stance;
    INSERT INTO species(id,dex) VALUES(90681,'#681'),(90682,'#681');
    INSERT INTO battle_form_keys VALUES(90681,''),(90682,'aegislash-blade');
    INSERT INTO pokemon_templates VALUES
      (90681,'{"stats":{"str":1,"vit":4,"dex":2,"spe":1,"ins":4},"hpBase":4}'),
      (90682,'{"stats":{"str":4,"vit":1,"dex":2,"spe":4,"ins":1},"hpBase":4,"attrLimits":{"strMax":4}}');
    UPDATE profiles SET profile=json_set(profile,'$.speciesId',90682,'$.dexNumber','#681',
      '$.stats',json('{"str":5,"vit":1,"dex":2,"spe":4,"ins":1}'),
      '$.abilities',json('[{"id":681,"name":"Accendilotta","slug":"stance-change"}]'))
      WHERE campaign='master' AND pokemon=80;`);
  const id=(await (await call('1','battle','POST',{name:'Stance'})).json()).id;
  const post=async(body,status=200,actor='1')=>{
    const res=await call(actor,'battle/'+id,'POST',body);
    assert.equal(res.status,status,await res.text());
  };
  const read=()=>JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE campaign='master' AND id=?").get(id).state_json);
  const key='p:80',hp=()=>read().participants[key].hpCurrent;
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const before=hp(),stance={action:'ability_choice',ability:'stance-change',key,choice:'shield'};
  const menu=async()=>((await (await call('1','battle/'+id)).json()).battle.state.participants
    .find(p=>p.key===key).abilityChoices['stance-change']);
  assert.deepEqual(Object.keys((await menu()).options).sort(),['blade','shield']);
  await post(stance,403,'2');
  await post({...stance,choice:'other'},409);
  await post({...stance,requestId:'shield-001'});
  await post({...stance,requestId:'shield-001'});
  assert.equal(hp(),before+3);
  assert.equal(read().battleForms[80].offsets.str,-3);
  assert.equal(await menu(),undefined);
  await post(stance,409);
  await post({action:'participant',key,hpDelta:-4});
  await post({action:'next'});
  await post({...stance,choice:'blade'});
  assert.equal(read().battleForms[80].offsets.str,-1);
  assert.equal(hp(),before-1);
  await post({action:'end'});
  assert.equal(hp(),before-1);
  assert.equal(read().battleForms[80],undefined);
  sql.exec('ROLLBACK TO stance; RELEASE stance');
}

// Hunger Switch is encounter-local and retries cannot toggle twice.
{
  sql.exec(`SAVEPOINT hunger_switch;
    INSERT INTO species(id,dex) VALUES(90877,'#877'),(90878,'#877');
    INSERT INTO battle_form_keys VALUES(90877,''),(90878,'morpeko-hangry');
    INSERT INTO pokemon_templates VALUES(90877,'{}'),(90878,'{"formName":"Hangry"}');
    UPDATE profiles SET profile=json_set(profile,'$.speciesId',90877,'$.species','Morpeko',
      '$.abilities',json('[{"id":877,"name":"Pancialterna","slug":"hunger-switch"}]'))
      WHERE campaign='master' AND pokemon=80;`);
  const id=(await (await call('1','battle','POST',{name:'Hunger'})).json()).id;
  const post=async body=>{
    const res=await call('1','battle/'+id,'POST',body);
    assert.equal(res.status,200,await res.text());
  };
  const form=()=>JSON.parse(sql.prepare("SELECT state_json FROM battle_encounters WHERE campaign='master' AND id=?").get(id).state_json).battleForms[80];
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  await post({action:'next',requestId:'hunger-first'});
  await post({action:'next',requestId:'hunger-first'});
  assert.equal(form()?.slug,'morpeko-hangry');
  await post({action:'next',requestId:'hunger-second'});
  assert.equal(form()?.slug,'');
  await post({action:'end'});
  assert.equal(form(),undefined);
  sql.exec('ROLLBACK TO hunger_switch; RELEASE hunger_switch');
}

// Commander chooses only living allies, redirects damage and releases its scene lock.
for(const count of [1,2]){
  sql.exec('SAVEPOINT commander_test');
  const team=structuredClone(metadataRoster);
  const profile=id=>JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=?").get(id).profile);
  for(let id=80;id<=80+count;id++){
    const card={...profile(80),dbId:id,dexNumber:id===80?'#978':'#977',name:'Member '+id,
      abilities:[{id:id*100+1,name:id===80?'Torre di Comando':'Acquaiuto',slug:id===80?'commander':'torrent'}]};
    if(id!==80){
      team.pokemon.push({mega:false,values:{dbId:id,hpCurrent:7,hpMax:8,willCurrent:3,willMax:4,isReserve:false}});
      sql.prepare("INSERT INTO holders(campaign,trainer,pokemon,name,blocked) VALUES ('master',2,?,'Ally',NULL)").run(id);
      sql.prepare("INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) VALUES ('master',?,0,0,'{}','')").run(id);
    }
    sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=?").run(JSON.stringify(card),id);
  }
  sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(team));
  const id=(await (await call('1','battle','POST',{name:'Commander'})).json()).id;
  const path='battle/'+id;
  const post=async(body,actor='1',status=200)=>{
    const res=await call(actor,path,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const members=async(actor='1')=>(await (await call(actor,path)).json()).battle.state.participants;
  for(let pokemonId=80;pokemonId<=80+count;pokemonId++)await post({action:'add',kind:'pokemon',trainerId:2,pokemonId,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Enemy',team:'red',hpMax:10,initiative:12});
  await selectOwnedBattleAbilities(id);
  await post({action:'start'});
  const key='p:80',choice={action:'ability_choice',key,ability:'commander',choice:'p:81',requestId:'select-commander'};
  if(count===2){
    assert.deepEqual(Object.keys((await members()).find(p=>p.key===key).abilityChoices.commander.options).sort(),['p:81','p:82']);
    assert.equal((await members('2')).find(p=>p.key===key).abilityChoices.commander,undefined);
    await post(choice,'2',403);
    await post({...choice,choice:key},'1',409);
    await post(choice);
    await post(choice);
    assert.equal(profile(82).battleProfile?.commanderScene,undefined);
  }
  assert.equal(profile(81).battleProfile.commanderScene,id);
  await post({action:'participant',key:'p:81',active:false},'1',409);
  const enemy=(await members()).find(p=>!p.key.startsWith('p:'));
  const attack=await post({action:'submit',kind:'move',key:enemy.key,targets:[key],move:{name:'Azione',category:'Fisica'},roll:{mode:'successes',successes:2}});
  const hit=await post({action:'resolve',pendingId:attack.pendingId,decision:'confirm',successes:2,defense:0});
  assert.equal(hit.applied[key].delta,0);
  assert.equal(hit.applied[key].redirected.delta,-2);
  assert.equal((await members()).find(p=>p.key==='p:81').hp.current,5);
  await post({action:'end'});
  assert.equal(profile(81).battleProfile?.commanderScene,undefined);
  sql.exec('ROLLBACK TO commander_test; RELEASE commander_test');
}

// Closeout is resolved from the catalogued version, once per command and once per area sacrifice.
{
  sql.exec('SAVEPOINT hit_profiles');
  const key='p:80';
  sql.prepare("UPDATE roster SET state=? WHERE campaign='master' AND trainer=2").run(JSON.stringify(metadataRoster));
  const card=JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile);
  card.derived.targetLimit=2;
  card.moves.find(m=>m.id===8002).effects='Descrizione della mossa';
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(card));
  const catalog=(mode,area=false)=>sql.prepare('UPDATE battle_move_catalog SET record=? WHERE id=880').run(JSON.stringify({
    id:880,slug:area?'explosion':'growth',target:area?'Area':'Chi la usa',
    mechanics_json:JSON.stringify({version:1,mechanics:[{kind:'catalogMove',category:area?'Speciale':'Supporto',
      moveType:'Normale',accuracy:'Destrezza + Canalizzazione',damage:area?'Speciale + 2':'—',power:area?'2':'—',
      properties:'',penalty:0,reaction:''},{kind:'closeoutHit',mode}]})
  }));
  catalog('growth');
  const id=(await (await call('1','battle','POST',{name:'Closeout'})).json()).id;
  const path='battle/'+id;
  const post=async(body,actor='1',status=200)=>{
    const res=await call(actor,path,'POST',body),data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async()=>(await (await call('1',path)).json()).battle.state;
  const self=async()=>(await view()).participants.find(p=>p.key===key);
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  for(const name of ['First','Second'])await post({action:'add',kind:'pokemon',custom:true,name,team:'red',hpMax:50,types:'normal'});
  await selectOwnedBattleAbilities(id);
  await post({action:'settings',combatRules:{actionLimit:5,damageMode:'maximum',autoRoll:false}});
  await post({action:'start'});
  const move={action:'submit',kind:'move',moveId:8002,key,targets:[],roll:{mode:'successes',successes:4}};
  const resolve={action:'resolve',decision:'confirm'};
  sql.exec('SAVEPOINT random_boost');
  catalog('randomBoost');
  const dexBefore=(await self()).pokemon.stats.dex;
  for(const [ri,index] of [1,0].entries()){
    if(ri>0)await post({action:'next'});
    const request={...resolve,pendingId:(await post(move,'2')).pendingId,requestId:'random-boost-'+index};
    const pick=mock.method(crypto,'getRandomValues',array=>array instanceof Uint32Array&&array.length===1?array.fill(index):sample(array));
    try{
      const boost=await post(request);
      assert.equal(boost.addedEffects[0].effects[0].trait,index?'Destrezza':'Forza');
      assert.deepEqual((await post(request)).addedEffects,boost.addedEffects);
      assert.equal((await self()).pokemon.stats.dex,dexBefore+index);
    }finally{pick.mock.restore();}
  }
  sql.exec('ROLLBACK TO random_boost; RELEASE random_boost');
  catalog('bide');
  await post({action:'next'});
  await post(move,'2',501);
  catalog('lockOn');
  await post({action:'next'});
  await post({...resolve,pendingId:(await post(move,'2')).pendingId});
  catalog('growth');
  await post({action:'next'});
  const command={...resolve,pendingId:(await post(move,'2')).pendingId,requestId:'growth-confirm'};
  assert.equal((await view()).pending[0].roll.automatic,2);
  catalog('halfHpAll');
  await post(command,'1',409);
  catalog('growth');
  const growth=await post(command);
  assert.deepEqual(growth.addedEffects[0].effects.map(e=>e.amount),[1,1]);
  assert.deepEqual((await post(command)).addedEffects,growth.addedEffects);
  catalog('lifeDew');
  await post({action:'next'});
  const dew=await post(move,'2');
  assert.equal((await view()).pending[0].roll.automatic,0);
  await post({...resolve,pendingId:dew.pendingId,decision:'cancel'});
  assert.equal((await self()).will.current,3);
  const spend={...resolve,pendingId:(await post(move,'2')).pendingId,requestId:'life-dew-confirm'};
  await post(spend);
  await post(spend);
  assert.equal((await self()).will.current,2);
  catalog('sacrifice',true);
  await post({action:'next'});
  const targets=(await view()).participants.filter(p=>p.key!==key).map(p=>p.key);
  const {pendingId}=await post({...move,targets},'2');
  catalog('present',true);
  await post({action:'roll_damage',pendingId,targetKey:targets[0]},'1',409);
  catalog('sacrifice',true);
  for(const [index,targetKey] of targets.entries()){
    await post({action:'roll_damage',pendingId,targetKey});
    const hit={...resolve,pendingId,targetKey,requestId:'sacrifice-hit-'+index};
    await post(hit);
    await post(hit);
    // The owner enters the sacrifice round at 8/8: the lifeDew confirmed in the previous round
    // heals +1 at this round boundary (finishCloseoutRound → Goccia Vitale). The area sacrifice
    // is paid once, on the last target resolve, draining the full current HP to 0.
    assert.equal((await self()).hp.current,index===0?8:0);
  }
  sql.exec('ROLLBACK TO hit_profiles; RELEASE hit_profiles');
}

// Canonical groups use one roll per recipient, with one self effect across the entire attack.
{
  const {opportunity,addedGroups}=await import('./battle-added-effects.ts');
  assert.equal(opportunity(1,['serene-grace'],[],true).length,3);
  assert.deepEqual(opportunity(2,[],['wonder-skin'],true),[]);
  assert.equal(addedGroups(null,'ember')[0].effects[0].condition,'burn');
  const priorProfile=sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile;
  const priorCatalogue=sql.prepare('SELECT record FROM battle_move_catalog WHERE id=880').get().record;
  const profile=JSON.parse(priorProfile);
  profile.derived.targetLimit=2;
  profile.derived.evasion=3;
  profile.moves.find(m=>m.id===8002).effects='Descrizione della mossa';
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(profile));
  const group=(id,recipient,chanceDice,effects)=>({id,recipient,chanceDice,rollScope:recipient==='user'?'per_action':'per_recipient',effects});
  const groups=[
    group('g1','user',0,[{kind:'stat',stat:'spe',amount:2},{kind:'accuracy_dice',amount:1},{kind:'accuracy_successes',amount:1}]),
    group('g2','resolved_target',0,[{kind:'condition',condition:'paralysis'},{kind:'stat',stat:'specialDefense',amount:-1}]),
    group('g3','resolved_target',2,[{kind:'stat',stat:'dex',amount:-1},{kind:'condition',condition:'confusion'}])
  ];
  const book={...JSON.parse(priorCatalogue),target:'Tutti i nemici a portata',effects_json:JSON.stringify({version:1,groups})};
  const save=data=>sql.prepare('UPDATE battle_move_catalog SET record=? WHERE id=880').run(JSON.stringify(data));
  save(book);
  const id=(await (await call('1','battle','POST',{name:'Effect groups'})).json()).id;
  const path='battle/'+id;
  const post=async(body,actor='1',status=200)=>{
    const res=await call(actor,path,'POST',body);
    const data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async(actor='1')=>(await (await call(actor,path)).json()).battle.state;
  const key='p:80';
  const actor=async k=>(await view()).participants.find(p=>p.key===k);
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  for(const name of ['First','Second']){
    await post({action:'add',kind:'pokemon',custom:true,name,team:'red',hpMax:50,types:'normal',defense:3,specialDefense:3,abilities:name==='Second'?['shield-dust']:[]});
  }
  await selectOwnedBattleAbilities(id);
  await post({action:'settings',combatRules:{actionLimit:5,damageMode:'maximum',autoRoll:false}});
  await post({action:'start'});
  const {First,Second}=Object.fromEntries((await view()).participants.map(p=>[p.name,p.key]));
  const move={action:'submit',kind:'move',moveId:8002,key,targets:[First,Second],roll:{mode:'successes',successes:2}};
  save({...book,effects_json:{version:1,groups:[groups[0],groups[0]]}});
  await post(move,'2',501);
  save(book);
  const {pendingId}=await post(move,'2');
  await post({action:'roll_damage',pendingId,targetKey:First});
  const command={action:'resolve',pendingId,targetKey:First,decision:'confirm',requestId:'effect-confirm-first'};
  save({...book,power:'9'});
  await post(command,'1',409);
  assert.equal((await actor(First)).hp.current,50);
  save(book);
  const first=await post(command);
  assert.deepEqual((await post(command)).addedEffects,first.addedEffects);
  assert.equal(first.addedEffects.length,3);
  const chance=first.addedEffects[2];
  assert.equal(chance.opportunity.length,2);
  assert.equal(chance.effects[0].amount,chance.opportunity.includes(6)?-1:0);
  assert.equal(chance.effects[1].applied,chance.opportunity.includes(6));
  assert.ok((await actor(First)).conditions.some(c=>c.id==='paralysis'));
  const player=(await view('2')).pending[0];
  assert.equal(player.profileResolved,undefined);
  assert.equal(player.effectProfile,undefined);
  assert.equal(player.damageBase,6);
  await post({action:'roll_damage',pendingId,targetKey:Second});
  const second=await post({action:'resolve',pendingId,targetKey:Second,decision:'confirm'});
  assert.deepEqual(second.addedEffects.map(g=>g.group),['g2','g3']);
  assert.deepEqual(second.addedEffects[1].opportunity,[]);
  assert.equal(second.addedEffects[1].effects[1].applied,false);
  const mon=(await actor(key)).pokemon;
  assert.equal(mon.stats.spe,6);
  assert.equal(mon.moves.find(m=>m.id===8002).previewAccuracyPool,5);
  assert.equal(JSON.parse(sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile).stats.spe,4);
  save({...book,target:'Un nemico'});
  // check_move_usage blocks re-submitting the same moveId within a round; cross the
  // round boundary so this single-target variant is a fresh action.
  await post({action:'next'});
  const next=await post({...move,targets:[First],roll:{mode:'successes',successes:1}},'2');
  const pending=(await view()).pending[0];
  assert.equal(pending.roll.effectiveSuccesses,2);
  assert.equal(pending.damageBase,8);
  assert.equal(pending.highestDefense,2);
  await post({action:'roll_damage',pendingId:next.pendingId,targetKey:First});
  assert.equal((await post({action:'resolve',pendingId:next.pendingId,decision:'confirm',skipAdditionalEffects:true})).addedEffects,undefined);
  // Only the owner sees an incoming request. Concealed actors never disclose the move or source.
  const attack={action:'submit',kind:'move',label:'Private name',key:Second,targets:[key],
    move:{name:'Hidden attack',type:'normal',category:'physical'},roll:{mode:'successes',successes:2},fatePrompt:false};
  await post({action:'participant',key:Second,visible:false});
  const incoming=(await post(attack)).pendingId;
  const reply={action:'submit',kind:'evade',key,reactionTo:incoming};
  assert.deepEqual((await view('2')).reactable,[{id:incoming,targetKey:key,attacker:'Soggetto non identificato',label:'Azione in arrivo',accuracy:2,options:['evade','specialClash']}]);
  await post({...reply,roll:{mode:'successes',successes:4}},'2',400);
  const manual=await post({...reply,roll:{mode:'successes',successes:2,pool:99,automatic:20,difficulty:1}},'2');
  assert.equal(manual.roll.pool,3);
  assert.equal(manual.roll.difficulty,2);
  assert.equal(manual.roll.automatic,0);
  assert.deepEqual((await view('2')).reactable,[]);
  await post({action:'resolve',pendingId:manual.pendingId,decision:'confirm'});
  await post({action:'roll_damage',pendingId:incoming,targetKey:key,beforeDefense:5},'1',409);
  await post({action:'resolve',pendingId:incoming,decision:'cancel'});
  // Schivata ha un limite di 1 per round (battle_routes.php:269-271) e una sola reazione
  // per turno (:266-268): il round boundary azzerà il budget reazioni del turno precedente.
  await post({action:'next'});
  await post({action:'settings',combatRules:{autoRoll:true,actionLimit:5}});
  const automatic=(await post(attack)).pendingId;
  await post({action:'roll_damage',pendingId:automatic,targetKey:key,beforeDefense:5},'1',409);
  const choose={...reply,reactionTo:automatic,requestId:'auto-defense-001',roll:{mode:'successes',successes:100},fatePrompt:false};
  const result=await post(choose,'2');
  assert.equal(result.roll.mode,'digital');
  assert.equal(result.roll.faces.length,3);
  assert.deepEqual((await post(choose,'2')).roll,result.roll);
  // Round nuovo: conta solo la choose auto-confermata (evade manual era nel round precedente).
  assert.equal((await actor(key)).roundActions,1);
  assert.equal((await view()).pending.length,1);
  assert.equal((await view()).pending[0].responsesByTarget[key].passed,result.roll.passed);
  await post({...choose,requestId:'auto-defense-002'},'2',409);
  await post({action:'resolve',pendingId:automatic,decision:'cancel'});
  const free=(await post(attack)).pendingId;
  await post({action:'submit',kind:'noDefense',key,reactionTo:free},'2');
  assert.equal((await actor(key)).roundActions,1);
  assert.equal((await view()).pending[0].responsesByTarget[key].kind,'noDefense');
  await post({action:'resolve',pendingId:free,decision:'cancel'});
  const fixed=(await post({...attack,move:{...attack.move,properties:'Infallibile'}})).pendingId;
  assert.deepEqual((await view('2')).reactable[0].options,['specialClash']);
  await post({...reply,reactionTo:fixed},'2',409);
  await post({action:'resolve',pendingId:fixed,decision:'cancel'});
  // Seconda reazione counted: anche qui serve un round nuovo (evade_limit + already_reacted).
  await post({action:'next'});
  // Force a one-success miss in the fixture. The auto step must wait for the owner.
  await post({action:'participant',key,willDelta:1});
  const decisive=(await post({...attack,roll:{mode:'successes',successes:1}})).pendingId;
  const evasionSamples=mock.method(crypto,'getRandomValues',array=>array instanceof Uint8Array&&array.length===6?array.fill(0):sample(array));
  const choice=await post({...reply,reactionTo:decisive},'2');
  evasionSamples.mock.restore();
  assert.equal((await view('2')).pending.find(p=>p.id===choice.pendingId)?.askFate,true);
  await post({action:'roll_damage',pendingId:decisive,targetKey:key,beforeDefense:5},'1',409);
  const spend={action:'push_fate',pendingId:choice.pendingId,requestId:'auto-evade-fate-01'};
  const before=(await actor(key)).will.current;
  await post(spend,'2');
  await post(spend,'2');
  assert.equal((await actor(key)).will.current,before-1);
  // Round nuovo: conta solo la choice auto-confermata dopo push_fate.
  assert.equal((await actor(key)).roundActions,1);
  assert.equal((await view()).pending[0].responsesByTarget[key].passed,true);
  await post({action:'resolve',pendingId:decisive,decision:'cancel'});
  // roundActions non si accumula più tra i round (1 azione in questo round): il tetto a 1
  // innesca lo stesso guard di esaurimento budget (reservedActions >= actionLimit).
  await post({action:'settings',combatRules:{actionLimit:1}});
  const exhausted=(await post(attack)).pendingId;
  assert.deepEqual((await view('2')).reactable,[]);
  await post({...reply,reactionTo:exhausted},'2',409);
  await post({action:'resolve',pendingId:exhausted,decision:'cancel'});
  await post({action:'end'});
  assert.equal((await call('1',path,'DELETE')).status,200);
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(priorProfile);
  sql.prepare('UPDATE battle_move_catalog SET record=? WHERE id=880').run(priorCatalogue);
}

// Canonical counter-moves, reaction precedence and a single atomic round boundary.
{
  const prior=sql.prepare("SELECT profile FROM profiles WHERE campaign='master' AND pokemon=80").get().profile;
  const card=JSON.parse(prior);
  Object.assign(card.derived,{physicalClash:4,specialClash:5,evasion:3});
  card.moves.push({id:8010,moveId:881,name:'Colpo fisico',category:'Fisica',type:'Normale',isLearned:true,isPrepared:true});
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(JSON.stringify(card));
  sql.prepare('INSERT INTO battle_move_catalog VALUES (?,?)').run(881,JSON.stringify({id:881,power:'2',target:'Area'}));
  const id=(await (await call('1','battle','POST',{name:'Clash and reaction windows'})).json()).id;
  const path='battle/'+id;
  const post=async(body,actor='1',status=200)=>{
    const res=await call(actor,path,'POST',body);
    const data=await res.json();
    assert.equal(res.status,status,body.action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const view=async(actor='1')=>(await (await call(actor,path)).json()).battle.state;
  const key='p:80';
  const actor=async k=>(await view()).participants.find(p=>p.key===k);
  await post({action:'add',kind:'pokemon',trainerId:2,pokemonId:80,team:'blue'});
  await post({action:'add',kind:'pokemon',custom:true,name:'Fire',types:'Fuoco',team:'red',hpMax:18});
  await selectOwnedBattleAbilities(id);
  await post({action:'settings',combatRules:{autoPass:false,autoRoll:false,actionLimit:5}});
  await post({action:'start'});
  const enemy=(await view()).participants.find(p=>p.name==='Fire').key;
  const attack={action:'submit',kind:'move',key:enemy,targets:[key],move:{name:'Strike',type:'Normale',category:'Fisica'},roll:{mode:'successes',successes:2}};
  const resolve=(pendingId,decision='confirm',status=200)=>post({action:'resolve',pendingId,decision},'1',status);
  const area=(await post({...attack,move:{...attack.move,targetMode:'area'}})).pendingId;
  assert.deepEqual((await view('2')).reactable[0].options,['evade','clash']);
  const counter={action:'submit',kind:'specialClash',key,moveId:8002,roll:{mode:'successes',successes:2,pool:99,automatic:30}};
  await post({...counter,reactionTo:area},'2',409);
  await post({...counter,kind:'clash',reactionTo:area},'2',409);
  const physical=await post({...counter,kind:'clash',moveId:8010,reactionTo:area,roll:{mode:'successes',successes:1}},'2');
  assert.equal(physical.roll.pool,4);
  await resolve(physical.pendingId);
  assert.equal((await view()).pending[0].responsesByTarget[key].passed,false);
  await resolve(area,'cancel');
  // Il clash fisico ha già consumato la reazione del turno (battle_routes.php:266-268):
  // un advance_turn apre un turno nuovo così la specialClash resta legale.
  await post({action:'advance_turn'});
  const first=(await post(attack)).pendingId;
  assert.deepEqual((await view('2')).reactable[0].options,['evade','clash','specialClash']);
  await post({...counter,reactionTo:first,moveId:9999},'2',409);
  await post({...counter,reactionTo:first,roll:{mode:'successes',successes:6}},'2',400);
  const special=await post({...counter,reactionTo:first},'2');
  assert.equal(special.roll.pool,5);
  assert.equal(special.roll.difficulty,2);
  assert.equal(special.roll.automatic,0);
  await post({...counter,reactionTo:first},'2',409);
  await resolve(first,'confirm',409);
  await resolve(special.pendingId);
  await post({action:'roll_damage',pendingId:first,targetKey:key,beforeDefense:5},'1',409);
  const hp=(await actor(key)).hp.current;
  const command={action:'resolve',pendingId:first,decision:'confirm',requestId:'clash-confirm-impact'};
  const impact=(await post(command)).applied[key];
  assert.equal(impact.blocked,'clash');
  assert.equal(impact.delta,-1);
  assert.equal(impact.attackerClash.delta,-2);
  await post(command);
  assert.equal((await actor(enemy)).hp.current,16);
  assert.equal((await actor(key)).hp.current,hp-1);
  // La specialClash ha consumato la reazione del turno per il proprietario: la catena
  // di reazioni (kind react) va aperta su un turno nuovo (battle_routes.php:266-268).
  await post({action:'advance_turn'});
  const react=(key,label,reactionTo)=>post({action:'submit',kind:'react',key,label,reactionTo});
  const root=(await react(enemy,'Reazione 1')).pendingId;
  const early=(await react(key,'Reazione 2',root)).pendingId;
  const fast=(await react(enemy,'Reazione 4',root)).pendingId;
  const late=(await react(key,'Reazione tardiva 2',early)).pendingId;
  await resolve(early,'confirm',409);
  await resolve(late,'confirm',409);
  await resolve(fast);
  await resolve(early);
  await resolve(late,'confirm',409);
  await resolve(root);
  await resolve(late);
  assert.equal((await view()).pending.length,0);
  const cancelRoot=(await react(enemy,'Reazione 1')).pendingId;
  const child=(await react(key,'Reazione 2',cancelRoot)).pendingId;
  await react(enemy,'Reazione tardiva 1',child);
  await resolve(child);
  await resolve(cancelRoot,'cancel');
  assert.equal((await view()).pending.length,0);
  await post({action:'next'});
  await post({action:'settings',combatRules:{autoPass:true,autoRoll:true,actionLimit:1}});
  await post({action:'condition_edit',key:enemy,condition:'poison'});
  const round=(await view()).round;
  const incoming=(await post(attack)).pendingId;
  const choose={...counter,reactionTo:incoming,fatePrompt:false,requestId:'clash-automatic-test'};
  const automatic=await post(choose,'2');
  assert.equal(automatic.roll.mode,'digital');
  assert.equal(automatic.roll.faces.length,5);
  assert.equal((await view()).pending.length,1);
  assert.equal((await view()).round,round);
  await resolve(incoming,'cancel');
  const end={action:'finish_actions',key:enemy,round,requestId:'round-boundary-clash'};
  await post(end);
  await post(end);
  assert.equal((await view()).round,round+1);
  assert.equal((await actor(enemy)).hp.current,12);
  assert.equal((await actor(key)).roundActions,0);
  assert.equal((await actor(enemy)).finishedRound,false);
  const events=(await (await call('1',path)).json()).battle.events;
  assert.equal(events.filter(e=>e.kind==='tick'&&e.key===enemy&&e.round===round).length,1);
  await post({action:'participant',key:enemy,hpDelta:-99});
  await post({action:'finish_actions',key,round:round+1},'2');
  assert.equal((await view()).round,round+1);
  await post({action:'end'});
  assert.equal((await call('1',path,'DELETE')).status,200);
  sql.prepare("UPDATE profiles SET profile=? WHERE campaign='master' AND pokemon=80").run(prior);
}

sql.exec("UPDATE accounts SET active=0 WHERE id='1'");
assert.equal((await call('2','media/asset/2')).status,403);
console.log('Cloudflare Worker + SQLite OK');
