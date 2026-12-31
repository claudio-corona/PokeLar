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

// ---------------------------------------------------------------------------
// Evolution (spec B.6 + pokemon_evolution.php): synthetic species 2 -> 3 with
// a speed/item requirement, the evolution tool in trainer 2's bag and the
// roster TP mirror. Campaign 'master', isolated pokemon 202.
// ---------------------------------------------------------------------------
sql.prepare("INSERT INTO species VALUES (2,'002','Folletto','Folletto',NULL,2,1)").run();
sql.prepare("INSERT INTO species VALUES (3,'003','Follettaccio','Follettaccio',NULL,2,1)").run();
sql.prepare('INSERT INTO dex_species VALUES (2,?)').run(JSON.stringify({
  name:'Folletto',catalogName:'Folletto',dexNumber:'002',
  baseStats:{str:4,dex:4,spe:4,vit:4,ins:4},
  attrLimits:{str:12,dex:12,spe:12,vit:12,ins:12},
  evolution:{to:[{speciesId:3,conditions:{speed:'fast',item:'Pietrafocaia',itemmode:'bag',consumeitem:true},text:'Veloce con Pietrafocaia'}]},
}));
sql.prepare('INSERT INTO dex_species VALUES (3,?)').run(JSON.stringify({
  name:'Follettaccio',catalogName:'Follettaccio',dexNumber:'003',
  baseStats:{str:6,dex:6,spe:6,vit:6,ins:6},
  attrLimits:{str:14,dex:14,spe:14,vit:14,ins:14},
  baseHp:30,types:['Folletto'],abilities:['Forza Folletto'],
}));
sql.prepare("INSERT INTO admin_pokemon(campaign,pokemon,card) VALUES ('master',202,?)").run(JSON.stringify({
  dbId:202,speciesId:2,name:'Folletto',speciesName:'Folletto',dexNumber:'002',
  trainingPoints:5,stats:{},socialStats:{},skills:{},
  abilities:[{name:'Assorbimento'}],moves:[],types:'Folletto',
}));
sql.prepare("INSERT INTO holders(campaign,trainer,pokemon,name,blocked) VALUES ('master',2,202,'Folletto',NULL)").run();
sql.prepare("INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) VALUES ('master',202,0,0,'{}',NULL)").run();
sql.prepare("INSERT INTO bags(campaign,trainer,token,items) VALUES ('master',2,'1',?)").run(JSON.stringify([
  {itemId:11,name:'Pietrafocaia',section:'Pietre',dbId:301,quantity:1,availableQuantity:1,
   equippedTo:[],units:[],usedCount:0,maxUses:null,consumable:true,isStackable:true,useRevision:0},
]));
{
  const roster=JSON.parse(sql.prepare('SELECT state FROM roster WHERE campaign=\'master\' AND trainer=2').get().state);
  roster.pokemon.push({values:{dbId:202,trainingPoints:5,progression:{}}});
  sql.prepare('UPDATE roster SET state=? WHERE campaign=\'master\' AND trainer=2').run(JSON.stringify(roster));
}
const card202=async()=>JSON.parse(sql.prepare('SELECT card FROM admin_pokemon WHERE campaign=\'master\' AND pokemon=202').get().card);
const evoState=async()=>JSON.parse(sql.prepare('SELECT profile FROM item_progression WHERE campaign=\'master\' AND kind=\'pokemon\' AND subject=202').get().profile);
const evoCandidates=async()=>{
  const r=await call('1','progression/pokemon/202');
  assert.equal(r.status,200);
  return (await json(r)).progression.evolutions;
};

// GET payload: one candidate on 202, none on 101 (species without evolution data).
{
  const evolutions=await evoCandidates();
  assert.equal(evolutions.length,1);
  const cand=evolutions[0];
  assert.equal(cand.id,3);
  assert.equal(cand.name,'Follettaccio');
  assert.equal(cand.ready,false);
  assert.equal(cand.costPaid,false);
  assert.equal(cand.cost,10);
  assert.equal(cand.reason,null);
  assert.equal(cand.requiresMaster,false);
  assert.match(cand.branch,/^[a-f0-9]{64}$/);
  assert.match(cand.previewToken,/^[a-f0-9]{64}$/);
  assert.deepEqual(cand.items,[{id:301,name:'Pietrafocaia',consume:true}]);
  assert.equal(cand.preview.to,'Follettaccio');
  const r101=await call('1','progression/pokemon/101');
  assert.equal(r101.status,200);
  assert.deepEqual((await json(r101)).progression.evolutions,[]);
}

// Branch validation and the stale preview token.
{
  const cand=(await evoCandidates())[0];
  const r=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:'not-a-branch',previewToken:cand.previewToken,requestId:'req_evo_branch_00001'});
  assert.equal(r.status,409);
  const b1=await json(r);
  assert.equal(b1.code,'EVOLUTION_BRANCH_INVALID');
  assert.equal(b1.error,'Seleziona un ramo evolutivo.');
  const r2=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:'a'.repeat(64),previewToken:cand.previewToken,requestId:'req_evo_branch_00002'});
  assert.equal(r2.status,409);
  const b2=await json(r2);
  assert.equal(b2.code,'EVOLUTION_BRANCH_UNAVAILABLE');
  assert.equal(b2.error,'Ramo evolutivo non disponibile.');
  const r3=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:cand.branch,previewToken:'f'.repeat(64),requestId:'req_evo_stale_00001'});
  assert.equal(r3.status,409);
  const b3=await json(r3);
  assert.equal(b3.code,'EVOLUTION_STALE');
  assert.equal(b3.error,'La scheda è cambiata. Riapri l\u2019anteprima evolutiva.');
}

// Cost gate (roster TP is 5, the fast branch costs 10) and the master-only gate.
{
  const cand=(await evoCandidates())[0];
  const r=await call('1','progression/pokemon/202','POST',{action:'evolve',branch:cand.branch,previewToken:cand.previewToken,requestId:'req_evo_cost_000001'});
  assert.equal(r.status,409);
  const b1=await json(r);
  assert.equal(b1.code,'EVOLUTION_COST_INVALID');
  assert.equal(b1.error,'Training Points insufficienti o costo non verificato.');
  // PHP :421 checks the cost before the action split: prepare fails the same way.
  const rp0=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:cand.branch,previewToken:cand.previewToken,requestId:'req_evo_cost_000002'});
  assert.equal(rp0.status,409);
  assert.equal((await json(rp0)).code,'EVOLUTION_COST_INVALID');
  const r2=await call('2','progression/pokemon/202','POST',{action:'evolve',branch:cand.branch,previewToken:cand.previewToken,requestId:'req_evo_gate_00001'});
  assert.equal(r2.status,403);
  assert.equal((await json(r2)).code,'MASTER_ONLY');
}

// Master awards 5 TP (roster mirror is the runtime truth); TP 10 now covers the
// 10-TP fast branch. prepare -> pending -> cancel: the request parks the
// branch, a second prepare is refused and the cancel refunds nothing (the
// prepare receipt spent 0 TP).
{
  const ra=await call('1','progression/pokemon/202','POST',{action:'award',points:5,reason:'Collaudo evoluzione',requestId:'req_evo_award_00001'});
  assert.equal(ra.status,200);
  assert.deepEqual(await json(ra),{ok:true,delta:5});
  assert.equal((await card202()).trainingPoints,10);
  const cand=(await evoCandidates())[0];
  const rp=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:cand.branch,previewToken:cand.previewToken,requestId:'req_evo_prep_000001'});
  assert.equal(rp.status,200);
  assert.deepEqual(await json(rp),{ok:true,delta:0});
  const st=await evoState();
  assert.equal(st.readyEvolution,3);
  assert.deepEqual(st.evolutionRequest,{branch:cand.branch,sourceId:2,targetId:3});
  const r2=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:cand.branch,previewToken:cand.previewToken,requestId:'req_evo_prep_000002'});
  assert.equal(r2.status,409);
  const b2=await json(r2);
  assert.equal(b2.code,'EVOLUTION_REQUEST_PENDING');
  assert.equal(b2.error,'Ritira la richiesta in attesa prima di selezionare un altro ramo.');
  const rc=await call('1','progression/pokemon/202','POST',{action:'cancel_evolution',requestId:'req_evo_cancel_0001'});
  assert.equal(rc.status,200);
  assert.deepEqual(await json(rc),{ok:true,delta:0});
  const st2=await evoState();
  assert.equal(st2.readyEvolution,null);
  assert.equal(st2.evolutionRequest,null);
  const h=sql.prepare('SELECT action,points_delta,details FROM pokemon_training_history WHERE campaign=\'master\' AND pokemon=202 ORDER BY id DESC LIMIT 1').get();
  assert.equal(h.action,'cancel_evolution');
  assert.equal(h.points_delta,0);
  const hd=JSON.parse(h.details);
  assert.equal(hd.speciesId,3);
  assert.equal(hd.declined,true);
}

// Full path: prepare the branch, the tool errors, then the evolution applies
// and the stone is consumed.
{
  // evolve before the request exists: not ready (the cost gate passed above).
  const cand0=(await evoCandidates())[0];
  const r0=await call('1','progression/pokemon/202','POST',{action:'evolve',branch:cand0.branch,previewToken:cand0.previewToken,requestId:'req_evo_ready_0001'});
  assert.equal(r0.status,409);
  const b0=await json(r0);
  assert.equal(b0.code,'EVOLUTION_NOT_READY');
  assert.equal(b0.error,'Prima invia una richiesta per questo ramo.');
  const cand=(await evoCandidates())[0];
  const rp=await call('1','progression/pokemon/202','POST',{action:'prepare_evolution',branch:cand.branch,previewToken:cand.previewToken,requestId:'req_evo_prep_000003'});
  assert.equal(rp.status,200);
  const cand2=(await evoCandidates())[0];
  assert.equal(cand2.ready,true);
  assert.equal(cand2.costPaid,false);
  // evolve without the tool, then with a wrong tool id.
  const r1=await call('1','progression/pokemon/202','POST',{action:'evolve',branch:cand2.branch,previewToken:cand2.previewToken,requestId:'req_evo_item_00001'});
  assert.equal(r1.status,409);
  const b1=await json(r1);
  assert.equal(b1.code,'EVOLUTION_ITEM_REQUIRED');
  assert.equal(b1.error,'Seleziona lo strumento evolutivo indicato.');
  const r1b=await call('1','progression/pokemon/202','POST',{action:'evolve',branch:cand2.branch,previewToken:cand2.previewToken,inventoryId:999,requestId:'req_evo_item_00002'});
  assert.equal(r1b.status,409);
  assert.equal((await json(r1b)).code,'EVOLUTION_ITEM_REQUIRED');
  // The stone is consumed and the card is projected onto species 3.
  const r2=await call('1','progression/pokemon/202','POST',{action:'evolve',branch:cand2.branch,previewToken:cand2.previewToken,inventoryId:301,requestId:'req_evo_evolve_0001'});
  assert.equal(r2.status,200);
  assert.deepEqual(await json(r2),{ok:true,delta:-10});
  const card=await card202();
  assert.equal(card.speciesId,3);
  assert.equal(card.name,'Follettaccio');
  assert.equal(card.trainingPoints,0);
  assert.deepEqual(card.abilities,[{abilityId:null,name:'Forza Folletto',description:'',isActive:true}]);
  const st=await evoState();
  assert.equal(st.readyEvolution,null);
  assert.equal(st.evolutionRequest,null);
  const bagItems=JSON.parse(sql.prepare('SELECT items FROM bags WHERE campaign=\'master\' AND trainer=2').get().items);
  assert.equal(bagItems[0].quantity,0);
  assert.equal(bagItems[0].availableQuantity,0);
  const roster=JSON.parse(sql.prepare('SELECT state FROM roster WHERE campaign=\'master\' AND trainer=2').get().state);
  assert.equal(roster.pokemon[1].values.trainingPoints,0);
  assert.equal(roster.pokemon[1].values.progression.readyEvolution,null);
  const h=sql.prepare('SELECT action,points_delta,points_after,details FROM pokemon_training_history WHERE campaign=\'master\' AND pokemon=202 ORDER BY id DESC LIMIT 1').get();
  assert.equal(h.action,'evolve');
  assert.equal(h.points_delta,-10);
  assert.equal(h.points_after,0);
  const hd=JSON.parse(h.details);
  assert.equal(hd.speciesId,3);
  assert.equal(hd.previousSpeciesId,2);
  assert.equal(hd.branch,cand2.branch);
  assert.equal(hd.inventoryId,301);
  assert.equal(hd.itemConsumed,true);
  assert.equal(hd.conditionsConfirmed,false);
  // After the evolution the new species carries no further candidate.
  assert.deepEqual(await evoCandidates(),[]);
}


// ---------------------------------------------------------------------------
// Legacy stage fallback from pokemon_templates.evolutionLine when
// dex_species.profile omits evolution and battle_species.stage is NULL.
// ---------------------------------------------------------------------------
{
  const {speciesStage,pokemonMoveOptions}=await import('./progression-moves.ts');
  sql.exec(`
    INSERT INTO battle_move_catalog(id,record) VALUES
      (901,json('{"name_it":"Radicamento","name_en":"Ingrain","slug":"radicamento"}')),
      (902,json('{"name_it":"Spora","name_en":"Spore","slug":"spora"}'));
    INSERT INTO species(id,dex,name,catalog,form,base,gen) VALUES
      (755,'#755','Morelull','Morelull',NULL,1,7),
      (756,'#756','Shiinotic','Shiinotic',NULL,1,7),
      (757,'#755','Morelull','Morelull','Mega',0,7),
      (758,'#999','CustomNull','CustomNull',NULL,1,7);
    INSERT INTO battle_form_keys(species,form_key) VALUES (757,'mega');
    INSERT INTO battle_species(species,custom,stage) VALUES
      (755,0,NULL),(756,0,2),(757,0,NULL),(758,1,NULL);
    INSERT INTO dex_species(species,profile) VALUES
      (755,json('{"name":"Morelull","dexNumber":"#755"}')),
      (756,json('{"name":"Shiinotic","dexNumber":"#756"}')),
      (757,json('{"name":"Morelull","formName":"Mega","dexNumber":"#755"}')),
      (758,json('{"name":"CustomNull","evolution":null}'));
    INSERT INTO species_moves(species,entries) VALUES
      (755,'[[901,1],[902,2]]');
    INSERT INTO pokemon_templates(species,template) VALUES
      (755,json('{"name":"Morelull","evolutionLine":"To: Shiinotic, level: 24"}')),
      (756,json('{"name":"Shiinotic","evolutionLine":"To: Test, level: 40"}')),
      (757,json('{"name":"Morelull","formName":"Mega","evolutionLine":"From: Morelull"}')),
      (758,json('{"name":"CustomNull","evolutionLine":"To: ShouldStayNull"}'));
  `);
  // 1. Legacy D1 row derives stage 1 from evolutionLine and prices Over-Ranking.
  assert.equal(await speciesStage(env.DB,755,{name:'Morelull'}),1);
  const opts=await pokemonMoveOptions(env.DB,{
    speciesId:755,rank:0,pendingAttributes:0,freeMoveRank:null,knownMoves:[],moveLimit:5,bond:7
  });
  assert.equal(opts.find(o=>o.name==='Radicamento')?.cost,5);
  assert.equal(opts.find(o=>o.name==='Spora')?.cost,10);
  // 2. Imported battle_species.stage takes precedence over template evolutionLine.
  assert.equal(await speciesStage(env.DB,756,{name:'Shiinotic'}),2);
  // 3. Temporary form stays null even with From:/To: lines.
  assert.equal(await speciesStage(env.DB,757,{name:'Morelull',formName:'Mega'}),null);
  // 4. Explicit evolution:null on dex_species.profile is not overridden by template.
  assert.equal(await speciesStage(env.DB,758,{name:'CustomNull',evolution:null}),null);
}
console.log('progression: OK');