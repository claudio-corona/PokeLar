import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import worker from './worker.ts';
import {hash} from './auth.ts';

// Campaign cleanup parity with the campaign scope of
// public/api/campaign_cleanup.php: confirmation/mode/domain validation with the
// exact Italian messages, reset transitions, the PHP retention guards reproduced
// as static NOT EXISTS, deleted counts and campaign isolation. Real worker entry
// point; the PHP trainer_pokemon progression step has no D1 column yet (3.01).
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
const env={DB,MEDIA:{get:key=>({body:key,size:key.length})},ROOMS:{idFromName:v=>v,get:id=>({fetch:async()=>{}})}};

sql.exec("INSERT INTO campaigns VALUES ('master','Demo','active','1')");
sql.exec("INSERT INTO campaigns VALUES ('other','Other','active','1')");
for(const id of ['1','2','3','4']){
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
}
sql.exec("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master','1','master',NULL,'1')");
sql.exec("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master','2','trainer','2','1')");
sql.exec("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('other','3','master',NULL,'1')");
// Account 4 is a revoked master: active_members drops him like PHP's dispatcher.
sql.exec("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master','4','master',NULL,'1')");
sql.exec("UPDATE members SET revoked=1 WHERE campaign='master' AND account='4'");
for(const id of [2,7,8])sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(id,'PG'+id);
sql.prepare("INSERT INTO trainers VALUES ('other',7,'PG7','PG',NULL,NULL,1)").run();
for(const pokemon of [101,102,103,104,105])
  sql.prepare('INSERT INTO admin_pokemon VALUES (?,?,?)').run('master',pokemon,JSON.stringify({dbId:pokemon}));
sql.prepare('INSERT INTO admin_pokemon VALUES (?,?,?)').run('other',201,JSON.stringify({dbId:201}));

// Entity operations: pending, applied, repair-linked cancelled, plus a foreign one.
const entityOp=(campaign,trainerId,requestKey,entityId,status)=>Number(sql.prepare(
  "INSERT INTO scene_entity_operations(campaign,entity_id,trainer_id,requester,context_revision,request_key,interaction_type,entity_revision,location,position_revision,config_json,status) VALUES (?,?,?,?,?,?,'interact',1,1,1,'{}',?)")
  .run(campaign,entityId,trainerId,'1','1',requestKey,status).lastInsertRowid);
const eo1=entityOp('master',7,'eo-rk-1',1,'pending');
const eo2=entityOp('master',7,'eo-rk-2',2,'applied');
const eo3=entityOp('master',7,'eo-rk-3',3,'cancelled');
const eo4=entityOp('other',7,'eo-rk-x',4,'applied');
const op=(id,campaign,kind,status,result)=>sql.prepare(
  "INSERT INTO as_operations(id,campaign,trainer,canonical_day,actor,request_key,payload_hash,kind,status,cost_ut,result_json) VALUES (?,?,7,0,'1',?,'ph',?,?,1,?)")
  .run(id,campaign,'rk-'+id,kind,status,result);
op('op1','master','pokemon_training','started',null);
op('op2','master','pokemon_training','failed','{"x":1}');
op('op3','master','repair','started',null);
op('op4','other','pokemon_training','started',null);
op('op5','other','pokemon_training','failed','{"x":1}');
sql.exec("INSERT INTO as_participants VALUES ('master','op1',0,7,'principal',1,NULL)");
sql.exec("INSERT INTO as_participants VALUES ('master','op2',0,7,'principal',1,7)");
sql.exec("INSERT INTO as_participants VALUES ('other','op5',0,7,'principal',1,NULL)");
sql.exec("INSERT INTO as_session_control VALUES ('master','op1',0,0,1,1,0,NULL)");
sql.exec("INSERT INTO as_session_control VALUES ('other','op5',0,0,1,1,0,NULL)");
sql.exec(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json) VALUES ('master','op1',0,0,'1','rk-ss1','ph-ss1','succeeded','{"s":1}')`);
sql.exec(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json) VALUES ('other','op5',0,0,'1','rk-ssx','ph-ssx','succeeded','{"s":1}')`);
sql.prepare('INSERT INTO as_repair_links VALUES (?,?,?,?)').run('master','op3',0,eo3);
sql.prepare('INSERT INTO as_repair_links VALUES (?,?,?,?)').run('other','op5',0,eo4);
sql.exec("INSERT INTO as_training_batches VALUES ('b1','master',7,'1','1',0,'rk-b1','ph-b1','Battuta')");
sql.exec("INSERT INTO as_training_batches VALUES ('bx','other',7,'1','1',0,'rk-bx','ph-bx','X')");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('e1','master','b1',101,0,'requested',0,NULL,NULL,NULL)");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('e2','master','b1',102,0,'approved',0,'{\"a\":1}',NULL,NULL)");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('e3','master','b1',103,0,'declined',0,NULL,NULL,NULL)");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('e4','master','b1',104,0,'started',0,'{\"a\":1}',0,'op1')");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('e5','master','b1',105,0,'started',0,'{\"a\":1}',0,'op2')");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('ex1','other','bx',201,0,'declined',0,NULL,NULL,NULL)");
sql.exec("INSERT INTO pokemon_training_history(campaign,pokemon,request_id,actor,action,points_delta,points_after,details) VALUES ('master',101,'req-1','1','train',1,5,NULL)");
sql.exec("INSERT INTO pokemon_training_history(campaign,pokemon,request_id,actor,action,points_delta,points_after,details) VALUES ('master',102,'req-2',NULL,'approve',2,7,NULL)");
sql.exec("INSERT INTO pokemon_training_history(campaign,pokemon,request_id,actor,action,points_delta,points_after,details) VALUES ('other',201,'req-x','1','train',1,5,NULL)");
const battle=(campaign,name,status)=>{
  sql.prepare("INSERT INTO battle_encounters(campaign,name,status,revision,state_json) VALUES (?,?,?,1,'{}')").run(campaign,name,status);
  return Number(sql.prepare('SELECT id FROM battle_encounters WHERE campaign=? AND name=?').get(campaign,name).id);
};
const bEnd=battle('master','Finita','ended');
const bRef=battle('master','Referenziata','ended');
const bLive=battle('master','Attiva','active');
const bOther=battle('other','X','ended');
sql.prepare('INSERT INTO battle_memberships VALUES (?,?,?)').run('master',bRef,7);
sql.prepare("INSERT INTO battle_events(campaign,battle,round_number,data_json) VALUES (?,?,1,'{}')").run('master',bRef);
sql.prepare("INSERT INTO battle_request_receipts(campaign,battle,request_id,actor_account,revision,response_json,fingerprint) VALUES (?,?,?,?,1,'{}','fp')").run('master',bRef,'rq-1','1');
// A second campaign isolates the activities scenarios: the entities reset above
// already fails master's repair-linked operation, exactly like PHP would, so the
// activities history/reset run here instead of on master.
sql.exec("INSERT INTO campaigns VALUES ('act','Act','active','1')");
sql.exec("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('act','1','master',NULL,'1')");
sql.prepare("INSERT INTO trainers VALUES ('act',7,'PG7A','PG',NULL,NULL,1)").run();
for(const pokemon of [301,302,303,304,305])
  sql.prepare('INSERT INTO admin_pokemon VALUES (?,?,?)').run('act',pokemon,JSON.stringify({dbId:pokemon}));
const eoAct=entityOp('act',7,'eo-rk-a',5,'cancelled');
op('ao1','act','pokemon_training','started',null);
op('ao2','act','pokemon_training','failed','{"x":1}');
op('ao3','act','repair','started',null);
sql.exec("INSERT INTO as_participants VALUES ('act','ao1',0,7,'principal',1,NULL)");
sql.exec("INSERT INTO as_participants VALUES ('act','ao2',0,7,'principal',1,7)");
sql.exec("INSERT INTO as_session_control VALUES ('act','ao1',0,0,1,1,0,NULL)");
sql.exec(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json) VALUES ('act','ao1',0,0,'1','rk-ssa','ph-ssa','succeeded','{"s":1}')`);
sql.prepare('INSERT INTO as_repair_links VALUES (?,?,?,?)').run('act','ao3',0,eoAct);
sql.exec("INSERT INTO as_training_batches VALUES ('ab1','act',7,'1','1',0,'rk-ab1','ph-ab1','Battuta A')");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('ae1','act','ab1',301,0,'requested',0,NULL,NULL,NULL)");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('ae2','act','ab1',302,0,'approved',0,'{\"a\":1}',NULL,NULL)");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('ae3','act','ab1',303,0,'declined',0,NULL,NULL,NULL)");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('ae4','act','ab1',304,0,'started',0,'{\"a\":1}',0,'ao1')");
sql.exec("INSERT INTO as_training_entries(id,campaign,batch,pokemon,canonical_day,status,revision,approval_json,charged_day,operation) VALUES ('ae5','act','ab1',305,0,'started',0,'{\"a\":1}',0,'ao2')");
sql.exec("INSERT INTO pokemon_training_history(campaign,pokemon,request_id,actor,action,points_delta,points_after,details) VALUES ('act',301,'req-a','1','train',1,5,NULL)");

const call=(id,path='admin/campaign/cleanup',method='POST',body,revision='1:1:1',campaign='master')=>worker.fetch(new Request('https://example.test/api/'+path,{method,
  headers:{Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':campaign,'X-Pokelar-Context-Revision':revision},
  body:typeof body==='string'?body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});
const json=async response=>response.json();
const cleanup=(domain,mode,extra)=>call('1','admin/campaign/cleanup','POST',{domain,mode,confirmation:'PULISCI master',...extra});
const count=(table,where='',...params)=>sql.prepare(`SELECT count(*) n FROM ${table} ${where?'WHERE '+where:''}`).get(...params).n;
const hasEntity=(id,campaign='master')=>!!sql.prepare('SELECT 1 FROM scene_entity_operations WHERE campaign=? AND id=?').get(campaign,id);
const hasBattle=(id,campaign='master')=>!!sql.prepare('SELECT 1 FROM battle_encounters WHERE campaign=? AND id=?').get(campaign,id);
const hasEntry=(id,campaign='master')=>!!sql.prepare('SELECT 1 FROM as_training_entries WHERE campaign=? AND id=?').get(campaign,id);
const opRow=(id,campaign='master')=>sql.prepare('SELECT * FROM as_operations WHERE campaign=? AND id=?').get(campaign,id);
const done='Pulizia completata. Conservati configurazioni, risorse, limiti giornalieri e record ancora referenziati.';

// Permissions: anonymous, trainer, foreign campaign and revoked master are refused.
assert.equal((await call('')).status,401);
const trainer=await call('2');
assert.equal(trainer.status,403);
assert.equal((await json(trainer)).code,'MASTER_REQUIRED');
const foreign=await call('3');
assert.equal(foreign.status,403);
assert.equal((await json(foreign)).code,'CAMPAIGN_NOT_AVAILABLE');
const revoked=await call('4');
assert.equal(revoked.status,403);
assert.equal((await json(revoked)).code,'CAMPAIGN_NOT_AVAILABLE');
const stale=await call('1','admin/campaign/cleanup','POST',{domain:'battles',mode:'history',confirmation:'PULISCI master'},'9:9:9');
assert.equal(stale.status,409);
assert.equal((await json(stale)).code,'CONTEXT_STALE');
// POST only: any other method falls through to the not-migrated catch-all.
const wrongMethod=await call('1','admin/campaign/cleanup','GET');
assert.equal(wrongMethod.status,501);
assert.equal((await json(wrongMethod)).code,'NOT_MIGRATED');

// pokelar_read_json_body parity: empty body reads as [], invalid JSON or a
// scalar answers 400; arrays reach the keys check like PHP's array_keys diff.
for(const raw of ['{bad','5','null','"x"']){
  const bad=await call('1','admin/campaign/cleanup','POST',raw);
  assert.equal(bad.status,400,raw);
  const data=await json(bad);
  assert.equal(data.code,'INVALID_JSON');
  assert.equal(data.error,'Payload JSON non valido.');
}
const confirmationError='Conferma di pulizia non valida.';
for(const body of [undefined,'[]','[1,2]',
  {domain:'battles',mode:'wipe',confirmation:'PULISCI master'},
  {domain:'battles',mode:'history',confirmation:'PULISCI other'},
  {domain:'battles',mode:'history',confirmation:'PULISCI master',extra:1}]){
  const bad=await call('1','admin/campaign/cleanup','POST',body);
  assert.equal(bad.status,400,String(body));
  const data=await json(bad);
  assert.equal(data.code,'CLEANUP_CONFIRMATION_INVALID');
  assert.equal(data.error,confirmationError);
}
const badDomain=await json(await call('1','admin/campaign/cleanup','POST',{domain:'zones',mode:'history',confirmation:'PULISCI master'}));
assert.equal(badDomain.code,'CLEANUP_DOMAIN_INVALID');
assert.equal(badDomain.error,'Ambito non valido.');
// A missing domain behaves like the PHP empty string.
assert.equal((await json(await call('1','admin/campaign/cleanup','POST',{mode:'history',confirmation:'PULISCI master'}))).error,'Ambito non valido.');

// locations has no D1 table: history answers with an empty deleted map.
const locations=await json(await cleanup('locations','history'));
assert.equal(locations.ok,true);
assert.deepEqual(locations.deleted,{});
assert.equal(locations.message,done);

// entities history: only unreferenced non-pending operations go.
const entitiesHistory=await json(await cleanup('entities','history'));
assert.deepEqual(entitiesHistory.deleted,{scene_entity_operations:1});
assert.equal(hasEntity(eo1),true);
assert.equal(hasEntity(eo2),false);
assert.equal(hasEntity(eo3),true);
assert.equal(hasEntity(eo4,'other'),true);

// entities reset: pending cancelled then deleted; the repair-linked operation is
// failed with the maintenanceReset receipt and its participant loses the slot.
const entitiesReset=await json(await cleanup('entities','reset'));
assert.deepEqual(entitiesReset.deleted,{scene_entity_operations:1});
assert.equal(hasEntity(eo1),false);
assert.equal(hasEntity(eo3),true);
assert.equal(opRow('op3').status,'failed');
assert.equal(opRow('op3').result_json,'{"maintenanceReset":true}');
assert.equal(opRow('op1').status,'started');
assert.equal(opRow('op1').result_json,null);
assert.equal(sql.prepare("SELECT open_trainer FROM as_participants WHERE campaign='master' AND operation='op2'").get().open_trainer,null);
assert.equal(count('as_repair_links',"campaign='master'"),1);

// battles history: ended unreferenced only; referenced and active stay.
const battlesHistory=await json(await cleanup('battles','history'));
assert.deepEqual(battlesHistory.deleted,{battle_encounters:1});
assert.equal(hasBattle(bEnd),false);
assert.equal(hasBattle(bRef),true);
assert.equal(hasBattle(bLive),true);
assert.equal(hasBattle(bOther,'other'),true);

// battles reset: active ends with a revision bump, then goes; bRef keeps children.
const battlesReset=await json(await cleanup('battles','reset'));
assert.deepEqual(battlesReset.deleted,{battle_encounters:1});
assert.equal(hasBattle(bLive),false);
assert.equal(hasBattle(bRef),true);
assert.equal(sql.prepare('SELECT revision FROM battle_encounters WHERE campaign=? AND id=?').get('master',bRef).revision,1);
assert.equal(count('battle_memberships','battle=?',bRef),1);
assert.equal(count('battle_events','battle=?',bRef),1);
assert.equal(count('battle_request_receipts','battle=?',bRef),1);

// activities history (campaign act): declined entries and entries whose operation
// is no longer started go, the training history follows the campaign and is never
// reported in deleted. Master's own activities fixture stays untouched.
const cleanupAct=(domain,mode)=>call('1','admin/campaign/cleanup','POST',{domain,mode,confirmation:'PULISCI act'},'1:1:1','act');
const activitiesHistory=await json(await cleanupAct('activities','history'));
assert.deepEqual(activitiesHistory.deleted,{as_training_entries:2,as_training_batches:0,as_repair_links:0,as_session_control:0,as_session_steps:0,as_participants:1,as_operations:1});
assert.equal(hasEntry('ae3','act'),false);
assert.equal(hasEntry('ae5','act'),false);
assert.equal(hasEntry('ae1','act'),true);
assert.equal(hasEntry('ae2','act'),true);
assert.equal(hasEntry('ae4','act'),true);
assert.equal(count('pokemon_training_history',"campaign='act'"),0);
assert.equal(count('pokemon_training_history',"campaign='master'"),2);
assert.equal(count('pokemon_training_history',"campaign='other'"),1);
assert.equal(opRow('ao2','act'),undefined);
assert.equal(opRow('ao1','act').status,'started');
assert.equal(sql.prepare("SELECT operation FROM as_participants WHERE campaign='act' AND operation='ao1'").get().operation,'ao1');
assert.equal(count('as_repair_links',"campaign='act'"),1);

// activities reset: every started operation fails with the maintenance receipt,
// requested/approved entries are declined, and the whole domain empties out.
const activitiesReset=await json(await cleanupAct('activities','reset'));
assert.deepEqual(activitiesReset.deleted,{as_training_entries:3,as_training_batches:1,as_repair_links:1,as_session_control:1,as_session_steps:1,as_participants:1,as_operations:2});
for(const table of ['as_training_entries','as_training_batches','as_repair_links','as_session_control','as_session_steps','as_participants','as_operations'])
  assert.equal(count(table,"campaign='act'"),0,table);

// Repetition is a no-op, like the PHP contract on an already-clean campaign.
const repeat=await json(await cleanupAct('activities','reset'));
assert.deepEqual(repeat.deleted,{as_training_entries:0,as_training_batches:0,as_repair_links:0,as_session_control:0,as_session_steps:0,as_participants:0,as_operations:0});

// No side effects outside the cleaned domains: master's activities fixture stays,
// 'other' is fully intact, no audit rows and no revision bumps.
assert.equal(hasEntry('e1'),true);
assert.equal(hasEntry('e3'),true);
assert.equal(hasEntry('e5'),true);
assert.equal(count('as_operations',"campaign='master'"),3);
assert.equal(opRow('op1').status,'started');
assert.equal(opRow('op3').status,'failed');
assert.equal(count('as_repair_links',"campaign='master'"),1);
assert.equal(hasEntity(eo3),true);
assert.equal(hasEntry('ex1','other'),true);
assert.equal(hasEntity(eo4,'other'),true);
assert.equal(hasBattle(bOther,'other'),true);
assert.equal(count('as_operations',"campaign='other'"),2);
assert.equal(count('audit'),0);
assert.equal(sql.prepare("SELECT revision FROM campaigns WHERE id='master'").get().revision,'1');
assert.equal(sql.prepare("SELECT revision FROM members WHERE campaign='master' AND account='1'").get().revision,'1');