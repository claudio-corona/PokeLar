import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import worker from './worker.ts';
import {hash} from './auth.ts';

// POST /api/progression/* parity with the main PHP progression service
// (public/api/progression.php:806-1156): pipeline order, permission gates,
// receipts and CAS, through the real worker entry point (auth + membership
// middleware included). Synthetic isolated fixtures, campaign 'master'.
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
for(const id of ['1','2']){
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master',?,?,?,'1')").run(id,id==='1'?'master':'trainer',id==='1'?null:id);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
}
sql.prepare("INSERT INTO trainers VALUES ('master',2,'PG2','PG',NULL,'Starter',1)").run();
sql.prepare("INSERT INTO item_progression(campaign,kind,subject,profile) VALUES ('master','trainer',2,?)").run('{"rank":0,"attributes":{"str":3}}');
sql.prepare("INSERT INTO admin_pokemon(campaign,pokemon,card) VALUES ('master',101,?)").run(JSON.stringify({
  dbId:101,speciesId:1,name:'Testacea',trainingPoints:0,happiness:3,loyalty:3,
  moves:[],stats:{atk:2},socialStats:{},skills:{},
}));
sql.prepare("INSERT INTO holders(campaign,trainer,pokemon,name,blocked) VALUES ('master',2,101,'Testacea',NULL)").run();
sql.prepare("INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) VALUES ('master',101,0,0,'{}',NULL)").run();
sql.prepare("INSERT INTO roster(campaign,trainer,revision,state) VALUES ('master',2,0,?)")
  .run(JSON.stringify({pokemon:[{values:{dbId:101,trainingPoints:0,progression:{}}}]}));

const call=(id,path,method='GET',body)=>worker.fetch(new Request('https://example.test/api/'+path,{method,
  headers:{Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':'1:1:1'},
  body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});
const json=async response=>response.json();
const cardOf=async()=>JSON.parse(sql.prepare('SELECT card FROM admin_pokemon WHERE campaign=\'master\' AND pokemon=101').get().card);
const profileOf=async kind=>JSON.parse(sql.prepare('SELECT profile FROM item_progression WHERE campaign=\'master\' AND kind=? AND subject=?').get(kind,kind==='trainer'?2:101).profile);
const auditCount=async action=>sql.prepare('SELECT COUNT(*) n FROM audit WHERE campaign=\'master\' AND action=?').get(action).n;
const historyCount=async()=>sql.prepare('SELECT COUNT(*) n FROM pokemon_training_history WHERE campaign=\'master\' AND pokemon=101').get().n;

// Anonymous is rejected by the membership middleware.
assert.equal((await call('','progression/me')).status,401);

// (1) train_* cutover: hard 409 (D.3).
{
  const r=await call('2','progression/me','POST',{action:'train_start',requestId:'req_train_start_0001'});
  assert.equal(r.status,409);
  const b=await json(r);
  assert.equal(b.code,'TRAINING_CUTOVER');
  assert.equal(b.error,'Usa Allenamento nelle Attività Secondarie.');
}

// (4) Campaign allowlist: unknown action -> 503 CAM_ROUTE_NOT_READY.
{
  const r=await call('2','progression/me','POST',{action:'hack_the_game',requestId:'req_unknown_action_01'});
  assert.equal(r.status,503);
  const b=await json(r);
  assert.equal(b.code,'CAM_ROUTE_NOT_READY');
  assert.equal(b.error,'Accesso o contesto campagna non disponibile.');
}

// (8) requestId validation (after the route gate, so use a trainer-allowed action).
{
  const r=await call('2','progression/me','POST',{action:'allocate',allocation:{},requestId:'short'});
  assert.equal(r.status,409);
  assert.equal((await json(r)).error,'Richiesta priva di identificativo.');
}

// (7) Master-only action as a plain trainer.
{
  const r=await call('2','progression/me','POST',{action:'award',points:5,requestId:'req_award_as_trainer1'});
  assert.equal(r.status,403);
  const b=await json(r);
  assert.equal(b.code,'MASTER_ONLY');
  assert.equal(b.error,'Operazione riservata al Master.');
}

// Trainer promote (master -> /progression/trainer/2): profile INSERT/UPDATE +
// trainers.rank mirror + audit; no TP spend on the trainer branch.
{
  const r=await call('1','progression/trainer/2','POST',{action:'trainer_promote',fromRank:'Starter',requestId:'req_promote_trainer_01'});
  assert.equal(r.status,200);
  assert.deepEqual(await json(r),{ok:true,delta:0});
  const profile=await profileOf('trainer');
  assert.equal(profile.rank,1);
  assert.deepEqual(profile.pending,{attributes:2,social:2,skills:5});
  assert.equal(profile.requests.length,1);
  assert.equal(sql.prepare('SELECT rank FROM trainers WHERE campaign=\'master\' AND id=2').get().rank,'Rookie');
  assert.equal(await auditCount('progression_trainer_promote'),1);
}

// (9) Receipt replay: same body -> alreadySaved; different body -> RECEIPT_NOT_AVAILABLE.
{
  const r=await call('1','progression/trainer/2','POST',{action:'trainer_promote',fromRank:'Starter',requestId:'req_promote_trainer_01'});
  assert.equal(r.status,200);
  assert.deepEqual(await json(r),{ok:true,alreadySaved:true});
  const r2=await call('1','progression/trainer/2','POST',{action:'trainer_promote',fromRank:'Starter',requestId:'req_promote_trainer_01',extra:1});
  assert.equal(r2.status,409);
  const b=await json(r2);
  assert.equal(b.code,'RECEIPT_NOT_AVAILABLE');
  assert.equal(b.error,'Accesso o contesto campagna non disponibile.');
}

// Retrain is trainer-rejected at the route gate (progression.php:873).
{
  const r=await call('2','progression/me','POST',{action:'retrain',allocation:{},requestId:'req_retrain_trainer1'});
  assert.equal(r.status,409);
  assert.equal((await json(r)).error,'Operazione allenatore non valida.');
}

// limits is a master action (progression.php:871); allowlist = profile attributes
// (itemAttributeKeys minus 'spe': str/dex/vit/ins).
{
  const r=await call('1','progression/trainer/2','POST',{action:'limits',limits:{str:7},requestId:'req_limits_trainer_1'});
  const body=await json(r);
  assert.equal(r.status,200,JSON.stringify(body));
  assert.deepEqual(body,{ok:true,delta:0});
  assert.deepEqual((await profileOf('trainer')).limits,{str:7});
  const bad=await call('1','progression/trainer/2','POST',{action:'limits',limits:{hp:7},requestId:'req_limits_trainer_2'});
  assert.equal(bad.status,409);
  assert.equal((await json(bad)).error,'Attributi non validi.');
  // The master gate fires before the route gate for non-masters.
  const forbidden=await call('2','progression/me','POST',{action:'limits',limits:{str:7},requestId:'req_limits_trainer_3'});
  assert.equal(forbidden.status,403);
  assert.equal((await json(forbidden)).error,'Operazione riservata al Master.');
}

// Pokemon route gate: limits is rejected on pokemon.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'limits',limits:{str:7},requestId:'req_limits_poke_1'});
  const body=await json(r);
  assert.equal(r.status,409,JSON.stringify(body));
  assert.equal(body.error,'Operazione Pokémon non valida.');
}

// Pokemon rank_up before any TP: spend fails (roster TP mirror = 0).
{
  const r=await call('2','progression/pokemon/101','POST',{action:'rank_up',fromRank:'Starter',requestId:'req_rankup_poke_1'});
  assert.equal(r.status,409);
  const b=await json(r);
  assert.equal(b.code,'TP_INSUFFICIENT');
  assert.equal(b.error,'Training Points insufficienti.');
}

// Master award: TP spend closure is unused; delta lands in card + roster mirror
// + history receipt + audit.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'award',points:5,reason:'Premio',requestId:'req_award_poke_0001'});
  assert.equal(r.status,200);
  assert.deepEqual(await json(r),{ok:true,delta:5});
  const card=await cardOf();
  assert.equal(card.trainingPoints,5);
  assert.ok(typeof card.progressionVersion==='string'&&card.progressionVersion.length>0);
  const roster=JSON.parse(sql.prepare('SELECT state,revision FROM roster WHERE campaign=\'master\' AND trainer=2').get().state);
  assert.equal(roster.pokemon[0].values.trainingPoints,5);
  assert.equal(sql.prepare('SELECT revision FROM roster WHERE campaign=\'master\' AND trainer=2').get().revision,1);
  assert.equal(await historyCount(),1);
  const history=sql.prepare('SELECT * FROM pokemon_training_history WHERE campaign=\'master\' AND pokemon=101').get();
  assert.equal(history.action,'award');
  assert.equal(history.points_delta,5);
  assert.equal(history.points_after,5);
  assert.equal(history.actor,'1');
  assert.equal(JSON.parse(history.details).reason,'Premio');
  assert.equal(JSON.parse(history.details).camRequest.actor,'1');
  assert.equal(await auditCount('progression_award'),1);
}

// Award receipt replay.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'award',points:5,reason:'Premio',requestId:'req_award_poke_0001'});
  assert.equal(r.status,200);
  assert.deepEqual(await json(r),{ok:true,alreadySaved:true});
  assert.equal(await historyCount(),1);
}

// Bonds: card happiness/loyalty + happiness baseline, no TP movement.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'bonds',happiness:4,loyalty:4,requestId:'req_bonds_poke_0001'});
  assert.equal(r.status,200);
  assert.deepEqual(await json(r),{ok:true,delta:0});
  const card=await cardOf();
  assert.equal(card.happiness,4);
  assert.equal(card.loyalty,4);
  assert.equal(sql.prepare('SELECT score FROM pokemon_happiness_baseline WHERE campaign=\'master\' AND pokemon=101').get().score,4);
  const card2=await cardOf();
  assert.equal(card2.trainingPoints,5);
  const bad=await call('1','progression/pokemon/101','POST',{action:'bonds',happiness:9,loyalty:4,requestId:'req_bonds_poke_0002'});
  assert.equal(bad.status,409);
  assert.equal((await json(bad)).error,'Felicità e Lealtà devono essere comprese tra 0 e 5.');
}

// Pokemon rank_up with TP: spends the next rank cost, promotes profiles.rank_index,
// card.rank and the roster TP mirror; freeMoveRank opens.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'rank_up',fromRank:'Starter',requestId:'req_rankup_poke_02'});
  assert.equal(r.status,200);
  assert.deepEqual(await json(r),{ok:true,delta:-5});
  assert.equal(sql.prepare('SELECT rank_index FROM profiles WHERE campaign=\'master\' AND pokemon=101').get().rank_index,1);
  const card=await cardOf();
  assert.equal(card.rank,'Rookie');
  assert.equal(card.trainingPoints,0);
  const roster=JSON.parse(sql.prepare('SELECT state FROM roster WHERE campaign=\'master\' AND trainer=2').get().state);
  assert.equal(roster.pokemon[0].values.trainingPoints,0);
  assert.equal(roster.pokemon[0].values.progression.freeMoveRank,1);
  const profile=await profileOf('pokemon');
  assert.equal(profile.freeMoveRank,1);
  assert.deepEqual(profile.pending,{attributes:2,social:2,skills:5});
  // The common tail inserts a history row for every pokemon action (award, bonds, rank_up).
  assert.equal(await historyCount(),3);
}

// Retrain on a pokemon with nothing tracked.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'retrain',allocation:{},requestId:'req_retrain_poke_0001'});
  assert.equal(r.status,409);
  assert.equal((await json(r)).error,'Nessun punto di rango tracciato da ridistribuire.');
}

// document_traits validation: value ceiling, then rank dotazione.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'document_traits',sources:{attributes:{atk:{rank:3}}},requestId:'req_doc_poke_0001'});
  assert.equal(r.status,409);
  assert.equal((await json(r)).error,'La ripartizione supera il valore registrato.');
  const r2=await call('1','progression/pokemon/101','POST',{action:'document_traits',sources:{attributes:{atk:{rank:2}}},requestId:'req_doc_poke_0002'});
  assert.equal(r2.status,409);
  assert.equal((await json(r2)).error,'La ripartizione supera la dotazione di rango.');
}

// allocate: invalid distribution shape.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'allocate',allocation:'x',requestId:'req_alloc_poke_0001'});
  assert.equal(r.status,409);
  assert.equal((await json(r)).error,'Distribuzione non valida.');
}

// Mega preview/configure: this species has no verified mega association.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'preview_mega',requestId:'req_preview_mega_01'});
  assert.equal(r.status,409);
  const b=await json(r);
  assert.equal(b.code,'MEGA_PREVIEW_INVALID');
  assert.equal(b.error,'Seleziona una forma Mega.');
  const r2=await call('1','progression/pokemon/101','POST',{action:'preview_mega',speciesId:999999,requestId:'req_preview_mega_02'});
  assert.equal(r2.status,409);
  const b2=await json(r2);
  assert.equal(b2.code,'MEGA_FORM_INVALID');
  assert.equal(b2.error,'Forma Mega priva di associazione verificata.');
  const r3=await call('1','progression/pokemon/101','POST',{action:'configure_mega',requestId:'req_config_mega_01'});
  assert.equal(r3.status,409);
  const b3=await json(r3);
  assert.equal(b3.code,'MEGA_FORM_INVALID');
  assert.equal(b3.error,'Forma Mega priva di associazione verificata.');
}

// equip_mega_device on a trainer without a bag: incompatible device list.
{
  const r=await call('2','progression/me','POST',{action:'equip_mega_device',inventoryId:999,requestId:'req_mega_dev_0001'});
  assert.equal(r.status,409);
  const b=await json(r);
  assert.equal(b.code,'MEGA_DEVICE_INVALID');
  assert.equal(b.error,'Scegli un dispositivo compatibile presente nell\u2019inventario dell\u2019Allenatore.');
}

// learn: unknown catalog move.
{
  const r=await call('1','progression/pokemon/101','POST',{action:'learn',moveId:999,requestId:'req_learn_poke_0001'});
  assert.equal(r.status,409);
  assert.equal((await json(r)).error,'Mossa non disponibile.');
  const r2=await call('1','progression/pokemon/101','POST',{action:'learn',requestId:'req_learn_poke_0002'});
  assert.equal(r2.status,409);
  assert.equal((await json(r2)).error,'Scegli una mossa del catalogo.');
}

// Foreign sheet: a second trainer's pokemon is not reachable.
{
  sql.prepare("INSERT INTO trainers VALUES ('master',3,'PG3','PG',NULL,'Starter',1)").run();
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run('3','3','3','3');
  sql.prepare("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master','3','trainer',3,'1')").run();
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash('3'.repeat(64)),'3');
  const r=await call('3','progression/pokemon/101','POST',{action:'rank_up',fromRank:'Starter',requestId:'req_foreign_poke_01'});
  assert.equal(r.status,403);
  assert.equal((await json(r)).error,'Questa scheda appartiene a un altro allenatore.');
}

console.log('progression: OK');