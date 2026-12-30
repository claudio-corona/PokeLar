import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {activitiesRouter} from './activities-router.ts';
import {createApi} from './http.ts';

const dir=path.dirname(fileURLToPath(import.meta.url));
const sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for(const file of fs.readdirSync(path.join(dir,'migrations')).filter(f=>f.endsWith('.sql')).sort()){
  sql.exec(fs.readFileSync(path.join(dir,'migrations',file),'utf8'));
}

const stmt=query=>({
  query,
  args:[],
  bind(...args){return {...this,args};},
  async first(column){
    const row=sql.prepare(query).get(...this.args);
    return row===undefined?null:column?row[column]:row;
  },
  async all(){return {results:sql.prepare(query).all(...this.args)};},
  async run(){
    const result=sql.prepare(query).run(...this.args);
    return {meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}};
  },
});

const DB={
  prepare:stmt,
  async batch(list){
    sql.exec('BEGIN');
    try{
      const out=[];
      for(const item of list)out.push(/\bRETURNING\b/i.test(item.query)?{...await item.all(),meta:{changes:1}}:await item.run());
      sql.exec('COMMIT');
      return out;
    }catch(error){
      sql.exec('ROLLBACK');
      throw error;
    }
  },
};

const tokT='e'.repeat(64);
const tokM='f'.repeat(64);
const now=Math.floor(Date.now()/1000)+3600;
const profileJson=JSON.stringify({
  dbId:501,name:'Charmander',species:'Charmander',types:'Fire',rank:'Starter',
  stats:{str:2,dex:3,vit:2,spe:2,ins:2},
  socialStats:{tough:1,cool:1,beauty:1,cute:1,clever:1},
  skills:{brawl:1,athletic:1},
});
const trainerProfileJson=JSON.stringify({
  stats:{strength:2,dexterity:3,vitality:2,insight:2},
  socialStats:{tough:1,cool:1,beauty:1,cute:1,clever:1},
  skills:{athletic:1,brawl:1},
});
sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES ('c1','Campagna 1','active','1');
  INSERT INTO campaign_clock(campaign,hour,revision,effects) VALUES ('c1',24,1,'[]');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('at','t@x.test','sub-t','Ash','standard','1',1),
    ('am','m@x.test','sub-m','Master','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Ash','PG',NULL,'Starter',1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','at','trainer',10,'1'),
    ('c1','am','master',NULL,'1');
  INSERT INTO team_settings(campaign,trainer,rank_index) VALUES ('c1',10,1);
  INSERT INTO admin_pokemon(campaign,pokemon,card) VALUES
    ('c1',501,'{"dbId":501,"name":"Charmander","species":"Charmander","rank":"Starter"}'),
    ('c1',502,'{"dbId":502,"name":"Squirtle","species":"Squirtle","rank":"Starter"}');
  INSERT INTO holders(campaign,trainer,pokemon,name) VALUES ('c1',10,501,'Charmander'),('c1',10,502,'Squirtle');
  INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile) VALUES
    ('c1',501,1,0,'${profileJson}'),
    ('c1',502,1,0,'${profileJson.replaceAll('501','502').replaceAll('Charmander','Squirtle')}');
  INSERT INTO scene_trainer_roll_profiles(campaign,trainer,profile) VALUES ('c1',10,'${trainerProfileJson}');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":501,"name":"Charmander","species":"Charmander","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"isReserve":false,"trainingPoints":0}},{"values":{"dbId":502,"name":"Squirtle","species":"Squirtle","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"isReserve":false,"trainingPoints":0}}]}');
  INSERT INTO location_directory(campaign,location,sort_order,master_view,player_view) VALUES
    ('c1',1,1,'{"id":1,"name":"Bosco"}','{"id":1,"name":"Bosco"}');
  INSERT INTO scene_positions(campaign,trainer,location,revision) VALUES ('c1',10,1,1);
  INSERT INTO scene_master_state(campaign,data) VALUES
    ('c1','{"positions":[{"location_id":"1","pokemon_id":501,"pokemon_mode":"follow"},{"location_id":"1","pokemon_id":502,"pokemon_mode":"follow"}]}');
  INSERT INTO activity_windows(campaign,day,enabled,revision) VALUES ('c1',1,1,1);
  INSERT INTO activity_budgets(campaign,trainer,day,enabled,budget,spent,revision) VALUES ('c1',10,1,1,8,0,1);
`);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)').run(await hash(tokT),'at','1',now);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)').run(await hash(tokM),'am','1',now);

const api=createApi();
api.route('/',activitiesRouter);
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil(p){return p;}};

const call=async(route,tok,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+route,{
      method,
      headers:{
        authorization:'Bearer '+tok,
        'x-pokelar-campaign':'c1',
        'x-pokelar-context-revision':'1:1:1',
        ...(body!==undefined?{'content-type':'application/json'}:{}),
      },
      ...(body!==undefined?{body:JSON.stringify(body)}:{}),
    }),env,ctx);
  }catch(error){
    if(error instanceof Response)res=error;
    else throw error;
  }
  return {status:res.status,json:await res.json()};
};

// 1. Catalog endpoints + role gates
const catDeny=await call('/activities/training',tokM);
assert.equal(catDeny.status,403);
const catT=await call('/activities/training',tokT);
assert.equal(catT.status,200,JSON.stringify(catT.json));
assert.equal(catT.json.day,1);
const catM=await call('/admin/activities/training',tokM);
assert.equal(catM.status,200,JSON.stringify(catM.json));

// 2. Request batch (tests fixed as_training_entries placeholder count) + replay
const rkBatch=crypto.randomUUID();
const reqCmd={pokemonIds:[501,502],description:'Allenamento mattutino',day:1,windowRevision:'1',budgetRevision:'1'};
const reqRes=await call('/activities/training/request',tokT,'POST',{requestKey:rkBatch,command:reqCmd});
assert.equal(reqRes.status,200,JSON.stringify(reqRes.json));
assert.equal(reqRes.json.entries.length,2);
const reqReplay=await call('/activities/training/request',tokT,'POST',{requestKey:rkBatch,command:reqCmd});
assert.equal(reqReplay.status,200,JSON.stringify(reqReplay.json));
assert.equal(reqReplay.json.id,reqRes.json.id);

const e501=reqRes.json.entries.find(e=>e.pokemonId===501);
const e502=reqRes.json.entries.find(e=>e.pokemonId===502);

// 3. Master approves both entries
const approval={
  activity:'Sprint nel bosco',difficulty:1,
  pokemonTest:{attribute:'dex',skill:'athletic',modifier:0},
  trainerTest:{attribute:'dex',skill:'athletic',modifier:0},
};
const dec1=await call('/admin/activities/training/decide',tokM,'POST',{entryId:e501.id,revision:e501.revision,approval});
assert.equal(dec1.status,200,JSON.stringify(dec1.json));
assert.equal(dec1.json.status,'approved');
const dec2=await call('/admin/activities/training/decide',tokM,'POST',{entryId:e502.id,revision:e502.revision,approval});
assert.equal(dec2.status,200,JSON.stringify(dec2.json));

// 4. Start session #1 (tests fixed as_operations kind, bind count, as_session_steps placeholders)
const startCmd1={day:1,windowRevision:'1',budgetRevision:'1',entryId:e501.id,entryRevision:dec1.json.revision};
const start1=await call('/activities/training/start',tokT,'POST',{requestKey:crypto.randomUUID(),command:startCmd1});
assert.equal(start1.status,200,JSON.stringify(start1.json));
assert.equal(start1.json.status,'started');
assert.equal(start1.json.revision,0);
assert.ok(start1.json.id);

// Verify UT debit (2 UT) and lock created
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=10 AND day=1").get().spent,2);
assert.equal(sql.prepare("SELECT COUNT(*) c FROM pokemon_training_locks WHERE campaign='c1' AND pokemon=501").get().c,1);

// 5. Roll phase 1 (pokemon) -> phase 2 (trainer) -> complete (tests UUID sessionId fix & batteries bind fix)
const roll1=await call('/activities/training/roll',tokT,'POST',{
  sessionId:start1.json.id,
  requestKey:crypto.randomUUID(),
  command:{revision:0,windowRevision:'1',phase:'pokemon',attempt:1,mode:'successes',evidence:2},
});
assert.equal(roll1.status,200,JSON.stringify(roll1.json));
assert.equal(roll1.json.result.phase,'trainer');

const roll2=await call('/activities/training/roll',tokT,'POST',{
  sessionId:start1.json.id,
  requestKey:crypto.randomUUID(),
  command:{revision:1,windowRevision:'1',phase:'trainer',attempt:1,mode:'successes',evidence:2},
});
assert.equal(roll2.status,200,JSON.stringify(roll2.json));
assert.equal(roll2.json.status,'succeeded');
assert.equal(roll2.json.result.phase,'complete');
assert.ok(roll2.json.result.earned>0);

// Verify TP persisted, lock released, and pokemon_training_history row created
const mon501=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state)
  .pokemon.find(m=>m.values.dbId===501).values;
assert.equal(mon501.trainingPoints,roll2.json.result.earned);
assert.equal(sql.prepare("SELECT COUNT(*) c FROM pokemon_training_locks WHERE campaign='c1' AND pokemon=501").get().c,0);
const hist=sql.prepare("SELECT action,points_delta,points_after FROM pokemon_training_history WHERE campaign='c1' AND pokemon=501").get();
assert.equal(hist.action,'train_roll');
assert.equal(hist.points_delta,roll2.json.result.earned);
assert.equal(hist.points_after,roll2.json.result.earned);

// 6. Start session #2 with updated budgetRevision ('2'), suspend via window revision bump, resume via reconcile, then force_close after holder loss
const start2=await call('/activities/training/start',tokT,'POST',{
  requestKey:crypto.randomUUID(),
  command:{day:1,windowRevision:'1',budgetRevision:'2',entryId:e502.id,entryRevision:dec2.json.revision},
});
assert.equal(start2.status,200,JSON.stringify(start2.json));
sql.prepare("UPDATE activity_windows SET revision=revision+1 WHERE campaign='c1' AND day=1").run();
const res2=await call('/admin/activities/training/reconcile',tokM,'POST',{
  sessionId:start2.json.id,
  requestKey:crypto.randomUUID(),
  command:{action:'resume',reason:'window_or_day',note:'Finestra aggiornata',revision:0},
});
assert.equal(res2.status,200,JSON.stringify(res2.json));
assert.equal(res2.json.status,'started');
assert.equal(res2.json.revision,1);
// Transfer/remove holder -> domain_impossible force_close succeeds and releases lock
sql.exec("PRAGMA foreign_keys=OFF");
sql.prepare("DELETE FROM holders WHERE campaign='c1' AND pokemon=502").run();
sql.exec("PRAGMA foreign_keys=ON");
const rec2=await call('/admin/activities/training/reconcile',tokM,'POST',{
  sessionId:start2.json.id,
  requestKey:crypto.randomUUID(),
  command:{action:'force_close',reason:'domain_impossible',note:'Interrotto dal Master',revision:1},
});
assert.equal(rec2.status,200,JSON.stringify(rec2.json));
assert.equal(rec2.json.status,'failed');
assert.equal(sql.prepare("SELECT COUNT(*) c FROM pokemon_training_locks WHERE campaign='c1' AND pokemon=502").get().c,0);

console.log('training.smoke: OK');
