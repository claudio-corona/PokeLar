import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import {repairCatalog,repairConfigure,repairPreview,repairStart,repairFinish,repairReconcile} from './repair.ts';
import {entityOperations} from './entity-operations.ts';
import api from './worker.ts';

const sql=new DatabaseSync(':memory:');
migrate(sql);

// Minimal faithful D1 shim with atomic batch via SAVEPOINT.
const DB={
  prepare(text){
    const query=sql.prepare(text);
    let params=[];
    return {
      bind(...args){params=args;return this;},
      run(){const r=query.run(...params);return {...r,meta:{changes:Number(r.changes)}};},
      first(col){const row=query.get(...params);return (col?row?.[col]:row)??null;},
      all(){return {results:query.all(...params),meta:{changes:Number(sql.prepare('SELECT changes() n').get().n)}};},
    };
  },
  batch(items){
    sql.exec('SAVEPOINT d1_batch');
    try{
      const out=items.map(item=>item.all());
      sql.exec('RELEASE d1_batch');
      return out;
    }catch(err){
      sql.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');
      throw err;
    }
  },
};

// Seed two campaigns to prove cross-campaign isolation.
sql.exec(`
  INSERT INTO campaigns VALUES ('camp1','Camp 1','active','1'),('camp2','Camp 2','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('acc-m','m@example.com','sub-m','Master','standard','1',1),
    ('acc-t','t@example.com','sub-t','Trainer','standard','1',1),
    ('acc-m2','m2@example.com','sub-m2','Master2','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('camp1',10,'Red','PG',NULL,NULL,1),
    ('camp2',20,'Blue','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('camp1','acc-m','master',NULL,'1'),
    ('camp1','acc-t','trainer','10','1'),
    ('camp2','acc-m2','master',NULL,'1');
  INSERT INTO campaign_clock(campaign,hour,revision,rate,effects) VALUES
    ('camp1',48,1,1,'[]'),
    ('camp2',48,1,1,'[]');
  INSERT INTO batteries(campaign,trainer,charge) VALUES ('camp1',10,80),('camp2',20,80);
  INSERT INTO activity_windows(campaign,day,enabled,revision) VALUES ('camp1',2,1,1),('camp2',2,1,1);
  INSERT INTO activity_budgets(campaign,trainer,day,enabled,budget,spent,revision) VALUES
    ('camp1',10,2,1,8,0,1),
    ('camp2',20,2,1,8,0,1);
  INSERT INTO location_directory(campaign,location,sort_order,master_view,player_view) VALUES
    ('camp1',100,0,'{"id":100,"name":"Officina","is_published":1,"is_secret":0,"discovery_blocked":0}','{"id":100,"name":"Officina"}');
  INSERT INTO scene_master_state(campaign,data) VALUES
    ('camp1','{"revision":1,"mode":"free","locations":[{"id":100,"name":"Officina"}],"pois":[{"id":500,"name":"Generatore","location_id":100,"default_visible":1},{"id":501,"name":"Generatore Componenti","location_id":100,"default_visible":1},{"id":502,"name":"Porta","location_id":100,"default_visible":1}],"links":[],"positions":[{"trainer_id":10,"location_id":100,"revision":1,"pokemon_id":null,"x":1,"y":1,"visibility":"identified"}],"visibility":[],"entities":[]}');
  INSERT INTO scene_positions(campaign,trainer,location,revision,movement_override) VALUES ('camp1',10,100,1,NULL);
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('camp1',10,1,'{"modules":[{"moduleId":"REPAIR","level":2,"enabled":true,"equippedSlot":1}],"trainer":{"willCurrent":5,"willMax":5},"pokemon":[]}');
  INSERT INTO scene_trainer_roll_profiles(campaign,trainer,profile) VALUES
    ('camp1',10,'{"attributes":{"ins":2,"cle":2},"skills":{"crafts":2}}');
  INSERT INTO rules(campaign,settings) VALUES
    ('camp1','{"defenseMode":"separate","ranks":[{},{"name":"Rookie","attributes":2,"social":2,"skills":10,"skillCap":2}]}');
  INSERT INTO bags(campaign,trainer,token,items) VALUES
    ('camp1',10,'tok-1','[{"dbId":300,"itemId":77,"name":"Cella Energia","quantity":2,"availableQuantity":2,"equippedTo":[],"consumable":true,"category":"componente","compatibilityTags":[],"state":"integro","description":"","imageUrl":""}]');
  INSERT INTO scene_entity_models(campaign,entity,record) VALUES
    ('camp1',1,'{"id":1,"category":"machine","revision":1,"config":{"name":"Generatore"},"initialState":{"integrity":"damaged","power":"off","alarm":"off"}}'),
    ('camp1',2,'{"id":2,"category":"machine","revision":1,"config":{"name":"Generatore Componenti"},"initialState":{"integrity":"damaged","power":"off","alarm":"off"}}'),
    ('camp1',3,'{"id":3,"category":"door","revision":1,"config":{"name":"Porta"},"initialState":{"integrity":"intact","access":"locked","opening":"closed","alarm":"off"}}');
  INSERT INTO scene_entity_instances(campaign,entity,record) VALUES
    ('camp1',1,'{"id":1,"model_id":1,"poi_id":500,"category":"machine","revision":1,"config":{"name":"Generatore","interactions":[{"type":"REPAIR","label":"Ripara generatore","mode":"simple","subject":"trainer","level":1,"itemId":null,"quantity":0,"limit":null}]},"initialState":{"integrity":"damaged","power":"off","alarm":"off"},"state":{"integrity":"damaged","power":"off","alarm":"off"}}'),
    ('camp1',2,'{"id":2,"model_id":2,"poi_id":501,"category":"machine","revision":1,"config":{"name":"Generatore Componenti","interactions":[{"type":"REPAIR","label":"Sostituisci cella","mode":"simple","subject":"trainer","level":1,"itemId":77,"quantity":1,"limit":null}]},"initialState":{"integrity":"damaged","power":"off","alarm":"off"},"state":{"integrity":"damaged","power":"off","alarm":"off"}}'),
    ('camp1',3,'{"id":3,"model_id":3,"poi_id":502,"category":"door","revision":1,"config":{"name":"Porta","interactions":[]},"initialState":{"integrity":"intact","access":"locked","opening":"closed","alarm":"off"},"state":{"integrity":"intact","access":"locked","opening":"closed","alarm":"off"}}');
  INSERT INTO module_defs(campaign,code,definition) VALUES
    ('camp1','REPAIR','{"id":"REPAIR","name":"Repair","isEnabled":true}');
  INSERT INTO responses(campaign,module_id,trainer_scope_id,successes,success_label,title,description,telemetry,notes,is_secret,is_active) VALUES
    ('camp1','REPAIR',0,0,'Base','Riparazione eseguita','Sistema stabile','{}','',0,1);
`);

const master={campaignId:'camp1',role:'master',trainerId:null,name:'Master',status:'active',revision:'1:1:1'};
const trainer={campaignId:'camp1',role:'trainer',trainerId:'10',name:'Red',status:'active',revision:'1:1:1'};
const master2={campaignId:'camp2',role:'master',trainerId:null,name:'Master2',status:'active',revision:'1:1:1'};

const expectHttp=async(promise,status,messageFragment)=>{
  let caught=null;
  try{await promise;}catch(err){caught=err;}
  assert.ok(caught instanceof Response,`Expected Response ${status}, got ${caught}`);
  assert.equal(caught.status,status,`Expected status ${status}, got ${caught.status}`);
  if(messageFragment){
    const text=await caught.text();
    assert.ok(text.includes(messageFragment),`Expected body to include "${messageFragment}", got ${text}`);
  }
};

// 1. Role isolation
await expectHttp(repairCatalog(DB,trainer,'acc-t',true),403,'Accesso non disponibile.');
await expectHttp(repairCatalog(DB,master,'acc-m',false),403,'Accesso non disponibile.');

// 2. Master configures machines + guards
await expectHttp(repairConfigure(DB,master,'acc-m',{entityId:3,costUT:2,enabled:true,expectedRevision:null}),409,'Riparazione non configurata');
await expectHttp(repairConfigure(DB,master,'acc-m',{entityId:1,costUT:0,enabled:true,expectedRevision:null}),400,'Costo non valido.');
const cfg1=await repairConfigure(DB,master,'acc-m',{entityId:1,costUT:2,enabled:true,expectedRevision:null});
assert.equal(cfg1.revision,'1');
await expectHttp(repairConfigure(DB,master,'acc-m',{entityId:1,costUT:3,enabled:true,expectedRevision:null}),409,'Configurazione modificata.');
const cfg1b=await repairConfigure(DB,master,'acc-m',{entityId:1,costUT:3,enabled:true,expectedRevision:'1'});
assert.equal(cfg1b.revision,'2');
const cfg2=await repairConfigure(DB,master,'acc-m',{entityId:2,costUT:2,enabled:true,expectedRevision:null});
assert.equal(cfg2.revision,'1');

// 3. Master catalog vs Trainer catalog vs other campaign
const mCat=await repairCatalog(DB,master,'acc-m',true);
assert.equal(mCat.machines.length,2);
assert.equal(mCat.machines.find(m=>m.id===1).costUT,3);
const tCat=await repairCatalog(DB,trainer,'acc-t',false);
assert.equal(tCat.machines.length,2);
assert.equal(tCat.machines.find(m=>m.id===2).action.components[0].id,300);
const m2Cat=await repairCatalog(DB,master2,'acc-m2',true);
assert.equal(m2Cat.machines.length,0);

// 4. Preview guards
const baseCmd={
  day:2,
  windowRevision:'1',
  budgetRevision:'1',
  entityId:1,
  entityRevision:1,
  repairRevision:'2',
  positionRevision:1,
};
const prev=await repairPreview(DB,trainer,{command:baseCmd});
assert.equal(prev.costUT,3);
await expectHttp(repairPreview(DB,trainer,{command:{...baseCmd,day:1}}),409,'Contesto modificato.');
await expectHttp(repairPreview(DB,trainer,{command:{...baseCmd,repairRevision:'1'}}),409,'Riparazione non disponibile.');
await expectHttp(repairPreview(DB,trainer,{command:{...baseCmd,inventoryId:300}}),400,'Componente non richiesto.');

// 5. Start Repair #1 atomically + idempotent replay + conflict + guards
const invEvents=[];
const sceneEvents=[];
const reqKey1='repair-start-key-0001';
const s1=await repairStart(DB,trainer,'acc-t',{requestKey:reqKey1,command:baseCmd},tid=>invEvents.push(tid));
assert.equal(s1.status,'started');
assert.equal(s1.costUT,3);
assert.equal(s1.revision,0);
assert.match(s1.id,/^[1-9]\d*$/);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='camp1' AND trainer=10 AND day=2").get().spent,3);
assert.equal(sql.prepare("SELECT open_trainer FROM as_participants WHERE campaign='camp1' AND operation=?").get(s1.id).open_trainer,10);

// Replay with identical payload -> no double debit
const s1Replay=await repairStart(DB,trainer,'acc-t',{requestKey:reqKey1,command:baseCmd},tid=>invEvents.push(tid));
assert.equal(s1Replay.id,s1.id);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='camp1' AND trainer=10 AND day=2").get().spent,3);

// Replay with different payload -> 409
await expectHttp(repairStart(DB,trainer,'acc-t',{requestKey:reqKey1,command:{...baseCmd,entityId:2}},()=>{}),409,'Richiesta già utilizzata.');

// Trainer busy guard on ordinary entity operation start
await expectHttp(entityOperations(DB,trainer,'acc-t',new Request('https://x/api/entities/operations',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({action:'start',entityId:1,type:'REPAIR',requestKey:'ordinary-entity-key-0001'})
}),false,()=>{},()=>{}),409,'Allenatore impegnato nelle Attività Secondarie.');

// A busy trainer must still reach normal validation for unrelated actions.
await expectHttp(entityOperations(DB,trainer,'acc-t',new Request('https://x/api/entities/operations',{
  method:'POST',body:JSON.stringify({action:'start',entityId:999,type:'DEX',requestKey:'ordinary-entity-key-0002'})
}),false,()=>{},()=>{}),404,'ENTITY_NOT_AVAILABLE');

// Master GET /admin/entities/operations attaches asRepair metadata
const mOps=await entityOperations(DB,master,'acc-m',new Request('https://x/api/admin/entities/operations'),true,()=>{},()=>{});
const linkedRow=mOps.operations.find(o=>o.id===s1.result.entityOperationId);
assert.ok(linkedRow.asRepair);
assert.equal(linkedRow.asRepair.id,s1.id);
assert.equal(linkedRow.asRepair.revision,0);
assert.equal(linkedRow.asRepair.suspended,false);

// Direct Master resolve bypass blocked
await expectHttp(entityOperations(DB,master,'acc-m',new Request('https://x/api/admin/entities/operations',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({action:'resolve',id:s1.result.entityOperationId,decision:'approve',effects:[]})
}),true,()=>{},()=>{}),409,'Attività Secondarie');

// Cross-campaign finish denied
await expectHttp(repairFinish(DB,master2,'acc-m2',{
  sessionId:s1.id,requestKey:'repair-finish-key-cross',command:{revision:0,outcome:'success'}
},()=>{},()=>{}),404,'Riparazione non disponibile.');

// 6. Finish Repair #1 atomically (marks machine operational!)
const f1Key='repair-finish-key-0001';
const f1Cmd={
  revision:0,
  outcome:'success',
  effects:[{entityId:1,expectedRevision:1,state:{integrity:'intact',power:'on'}}],
};
const f1=await repairFinish(DB,master,'acc-m',{sessionId:s1.id,requestKey:f1Key,command:f1Cmd},tid=>invEvents.push(tid),()=>sceneEvents.push('scene'));
assert.equal(f1.status,'succeeded');
assert.equal(f1.revision,1);
assert.equal(f1.result.phase,'complete');
assert.equal(f1.result.outcome,'success');
assert.equal(sceneEvents.length,1);
assert.equal(sql.prepare("SELECT open_trainer FROM as_participants WHERE campaign='camp1' AND operation=?").get(s1.id).open_trainer,null);
assert.equal(sql.prepare("SELECT status FROM scene_entity_operations WHERE id=?").get(s1.result.entityOperationId).status,'applied');
const e1After=JSON.parse(sql.prepare("SELECT record FROM scene_entity_instances WHERE campaign='camp1' AND entity=1").get().record);
assert.equal(e1After.state.integrity,'intact');
assert.equal(e1After.state.power,'on');

// Replay finish -> exact same receipt
const f1Replay=await repairFinish(DB,master,'acc-m',{sessionId:s1.id,requestKey:f1Key,command:f1Cmd},()=>{},()=>{});
assert.equal(f1Replay.revision,1);
assert.equal(f1Replay.status,'succeeded');
await expectHttp(repairFinish(DB,master,'acc-m',{sessionId:s1.id,requestKey:f1Key,command:{...f1Cmd,outcome:'failure'}},()=>{},()=>{}),409,'Richiesta già utilizzata.');

// Operational machine no longer repairable
await expectHttp(repairPreview(DB,trainer,{command:{...baseCmd,budgetRevision:'2',entityRevision:2}}),409,'Macchinario non riparabile o modificato.');

// 7. Repair #2 with reserved component -> battery zero -> force_close releases reservation!
const cmd2={
  day:2,
  windowRevision:'1',
  budgetRevision:'2',
  entityId:2,
  entityRevision:1,
  repairRevision:'1',
  positionRevision:1,
  inventoryId:300,
};
const s2=await repairStart(DB,trainer,'acc-t',{requestKey:'repair-start-key-0002',command:cmd2},tid=>invEvents.push(tid));
assert.equal(s2.status,'started');
assert.equal(sql.prepare("SELECT quantity FROM reservations WHERE campaign='camp1' AND trainer=10 AND inventory=300").get().quantity,1);

// Simulate device_zero interruption
sql.prepare("UPDATE batteries SET charge=0 WHERE campaign='camp1' AND trainer=10").run();
sql.prepare("UPDATE as_session_control SET interruption='device_zero' WHERE campaign='camp1' AND operation=?").run(s2.id);
const mCatSusp=await repairCatalog(DB,master,'acc-m',true);
const s2View=mCatSusp.sessions.find(s=>s.id===s2.id);
assert.equal(s2View.suspended,true);
assert.equal(s2View.interruption,'device_zero');

// Finish blocked while suspended
await expectHttp(repairFinish(DB,master,'acc-m',{
  sessionId:s2.id,requestKey:'repair-finish-blocked-0002',command:{revision:0,outcome:'success'}
},()=>{},()=>{}),409,'Riparazione sospesa o modificata.');

// Master force_close reconciles atomically & releases reservation
const closeRequest={
  sessionId:s2.id,
  requestKey:'repair-reconcile-key-0002',
  command:{revision:0,action:'force_close',reason:'device_zero',note:'Batteria scarica durante la riparazione.'}
};
await expectHttp(repairReconcile(DB,{...master,revision:'stale'},'acc-m',closeRequest,()=>{}),409);
assert.equal(sql.prepare("SELECT status FROM scene_entity_operations WHERE id=?").get(s2.result.entityOperationId).status,'pending');
const rec2=await repairReconcile(DB,master,'acc-m',closeRequest,tid=>invEvents.push(tid));
assert.equal(rec2.status,'failed');
assert.equal(rec2.result.forcedClosure,'device_zero');
assert.equal(sql.prepare("SELECT status FROM scene_entity_operations WHERE id=?").get(s2.result.entityOperationId).status,'cancelled');
assert.equal(sql.prepare("SELECT open_trainer FROM as_participants WHERE campaign='camp1' AND operation=?").get(s2.id).open_trainer,null);
assert.equal(sql.prepare("SELECT quantity FROM reservations WHERE campaign='camp1' AND trainer=10 AND inventory=300").get(),undefined);

// 8. Repair #3 -> window revision drift -> Master resume re-authorizes!
sql.prepare("UPDATE batteries SET charge=60 WHERE campaign='camp1' AND trainer=10").run();
const s3=await repairStart(DB,trainer,'acc-t',{
  requestKey:'repair-start-key-0003',
  command:{...cmd2,budgetRevision:'3'},
},tid=>invEvents.push(tid));
assert.equal(s3.status,'started');
sql.prepare("UPDATE activity_windows SET revision=2 WHERE campaign='camp1' AND day=2").run();
const mCatDrift=await repairCatalog(DB,master,'acc-m',true);
assert.equal(mCatDrift.sessions.find(s=>s.id===s3.id).suspended,true);
const rec3=await repairReconcile(DB,master,'acc-m',{
  sessionId:s3.id,
  requestKey:'repair-reconcile-key-0003',
  command:{revision:0,action:'resume',reason:'window_or_day',note:'Finestra riaperta dal Master.'}
},()=>{});
assert.equal(rec3.status,'started');
assert.equal(rec3.revision,1);
assert.equal(sql.prepare("SELECT window_revision FROM as_session_control WHERE campaign='camp1' AND operation=?").get(s3.id).window_revision,2);
const mCatResumed=await repairCatalog(DB,master,'acc-m',true);
assert.equal(mCatResumed.sessions.find(s=>s.id===s3.id).suspended,false);

// 9. Verify Hono route registration via activitiesRouter on createApi()

sql.prepare("INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)")
  .run(await (await import('./auth.ts')).hash('a'.repeat(64)),'acc-m','1',Math.floor(Date.now()/1000)+3600);
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async()=>new Response('ok')})}};
const execCtx={waitUntil(p){return p;}};
const httpRes=await api.fetch(new Request('https://x/api/admin/activities/repair',{
  headers:{authorization:'Bearer '+'a'.repeat(64),'x-pokelar-campaign':'camp1','x-pokelar-context-revision':'1:1:1'}
}),env,execCtx);
assert.equal(httpRes.status,200);
const httpBody=await httpRes.json();
assert.equal(httpBody.ok,true);
assert.equal(httpBody.ready,true);
assert.equal(httpBody.machines.length,2);

console.log('repair.smoke: OK');
