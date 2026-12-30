import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {activitiesRouter} from './activities-router.ts';
import {hash} from './auth.ts';
import {createApi} from './http.ts';

const dir=path.dirname(fileURLToPath(import.meta.url));
const sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for(const file of fs.readdirSync(path.join(dir,'migrations')).filter(f=>f.endsWith('.sql')).sort()){
  sql.exec(fs.readFileSync(path.join(dir,'migrations',file),'utf8'));
}

const stmt=query=>({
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
      for(const item of list)out.push(await item.run());
      sql.exec('COMMIT');
      return out;
    }catch(error){
      sql.exec('ROLLBACK');
      throw error;
    }
  },
};

const tokM='a'.repeat(64);
const tokP='b'.repeat(64);
const tokH='c'.repeat(64);
const tokM2='d'.repeat(64);

sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES
    ('c1','Campagna 1','active','1'),
    ('c2','Campagna 2','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@x.test','sub-m','Master','standard','1',1),
    ('ap','p@x.test','sub-p','Player','standard','1',1),
    ('ah','h@x.test','sub-h','Helper','standard','1',1),
    ('am2','m2@x.test','sub-m2','Master2','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1),
    ('c1',11,'Blue','PG',NULL,NULL,1),
    ('c2',20,'Green','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1'),
    ('c1','ap','trainer','10','1'),
    ('c1','ah','trainer','11','1'),
    ('c2','am2','master',NULL,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5},"pokemon":[{"values":{"dbId":701,"name":"Pikachu","hpCurrent":12,"hpMax":12,"willCurrent":2,"willMax":4}}]}'),
    ('c1',11,1,'{"modules":[],"trainer":{"hpCurrent":0,"hpMax":10,"willCurrent":3,"willMax":5},"pokemon":[{"values":{"dbId":702,"name":"Eevee","hpCurrent":10,"hpMax":10,"willCurrent":0,"willMax":3}}]}');
`);

const exp=Math.floor(Date.now()/1000)+3600;
for(const [tok,acc] of [[tokM,'am'],[tokP,'ap'],[tokH,'ah'],[tokM2,'am2']]){
  sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)')
    .run(await hash(tok),acc,'1',exp);
}

const api=createApi();
api.route('/',activitiesRouter);
const events=[];
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async(_u,init)=>{events.push(JSON.parse(init.body));return new Response('ok');}})}};
const ctx={waitUntil(p){return p;}};

const call=async(tok,campaign,body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api/activities/skill/roll',{
      method:'POST',
      headers:{
        authorization:'Bearer '+tok,
        'x-pokelar-campaign':campaign,
        'x-pokelar-context-revision':'1:1:1',
        'content-type':'application/json',
      },
      body:JSON.stringify(body),
    }),env,ctx);
  }catch(error){
    if(error instanceof Response)res=error;
    else throw error;
  }
  return {status:res.status,json:await res.json()};
};

// 1. Role & input validation
assert.equal((await call(tokM,'c1',{requestId:'skill-roll-req-0001',pool:4,kind:'test',pokemonId:null,pushFate:true})).status,403);
assert.equal((await call(tokP,'c1',{requestId:'short',pool:4,kind:'test',pokemonId:null,pushFate:true})).status,400);
assert.equal((await call(tokP,'c1',{requestId:'skill-roll-req-0002',pool:0,kind:'test',pokemonId:null,pushFate:true})).status,400);
assert.equal((await call(tokP,'c1',{requestId:'skill-roll-req-0003',pool:4,kind:'damage',pokemonId:null,pushFate:true})).status,400);
assert.equal((await call(tokP,'c1',{requestId:'skill-roll-req-0004',pool:4,kind:'chance',pokemonId:null,pushFate:true})).status,400);
assert.equal((await call(tokP,'c1',{requestId:'skill-roll-req-0005',pool:4,kind:'test',pokemonId:null,pushFate:false})).status,400);

// 2. Trainer Pushing Fate roll succeeds, debits 1 WP, logs dice_rolls
const body1={requestId:'skill-roll-req-0100',pool:5,kind:'test',pokemonId:null,pushFate:true};
const r1=await call(tokP,'c1',body1);
assert.equal(r1.status,200,JSON.stringify(r1.json));
assert.equal(r1.json.ok,true);
assert.ok(r1.json.id>0);
assert.equal(r1.json.roll.dice.length,5);
assert.equal(r1.json.roll.automatic,1);
assert.equal(r1.json.roll.willFate,true);
assert.equal(r1.json.roll.successes,r1.json.roll.rawSuccesses+1);
assert.equal(r1.json.roll.will.before,3);
assert.equal(r1.json.roll.will.after,2);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state).trainer.willCurrent,2);
assert.equal(sql.prepare("SELECT COUNT(*) c FROM dice_rolls WHERE campaign_id='c1' AND trainer_id=10").get().c,1);

// 3. Idempotent replay returns exact same response with zero extra debit; changed payload -> 409
const r1Replay=await call(tokP,'c1',body1);
assert.deepEqual(r1Replay.json,r1.json);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state).trainer.willCurrent,2);
assert.equal((await call(tokP,'c1',{...body1,pool:6})).status,409);

// 4. Foreign Pokémon rejected (403); trainer with 0 HP rejected (409)
assert.equal((await call(tokP,'c1',{requestId:'skill-roll-req-0101',pool:3,kind:'test',pokemonId:702,pushFate:true})).status,403);
assert.equal((await call(tokH,'c1',{requestId:'skill-roll-req-0102',pool:3,kind:'test',pokemonId:null,pushFate:true})).status,409);
assert.equal((await call(tokH,'c1',{requestId:'skill-roll-req-0103',pool:3,kind:'test',pokemonId:702,pushFate:true})).status,409);

// 5. Pokémon Pushing Fate roll with active battle WP synchronization
sql.exec(`
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Lotta Test','active',1,'{"round":1,"participants":{"p1":{"key":"p1","trainerId":10,"pokemonId":701,"hpCurrent":12,"willCurrent":2}}}');
  INSERT INTO battle_memberships(campaign,battle,trainer) VALUES ('c1',1,10);
`);
const r2=await call(tokP,'c1',{requestId:'skill-roll-req-0200',pool:4,kind:'test',pokemonId:701,pushFate:true});
assert.equal(r2.status,200,JSON.stringify(r2.json));
assert.equal(r2.json.roll.will.pokemonId,701);
assert.equal(r2.json.roll.will.before,2);
assert.equal(r2.json.roll.will.after,1);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state).pokemon[0].values.willCurrent,1);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state).trainer.willCurrent,2);
const bAfter=sql.prepare('SELECT revision,state_json FROM battle_encounters WHERE id=1').get();
assert.equal(bAfter.revision,2);
assert.equal(JSON.parse(bAfter.state_json).participants.p1.willCurrent,1);

// 6. Cross-campaign isolation
assert.equal((await call(tokM2,'c1',body1)).status,403);
assert.equal((await call(tokP,'c2',body1)).status,403);

console.log('skill-roll.smoke: OK');
