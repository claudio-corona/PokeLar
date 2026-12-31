import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {battleRouter} from './battle-router.ts';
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

const tokM='c'.repeat(64);
sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES ('c1','Campagna 1','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@x.test','sub-m','Master','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":901,"name":"Pikachu","species":"Pikachu","hpCurrent":10,"hpMax":10,"willCurrent":1,"willMax":5,"types":"Electric","stats":{"str":2,"dex":4,"vit":2,"spe":3,"ins":2},"skills":{},"def":1,"spd":1,"abilities":["static"]}},{"values":{"dbId":902,"name":"Slowpoke","species":"Slowpoke","hpCurrent":10,"hpMax":10,"willCurrent":2,"willMax":5,"types":"Water","stats":{"str":2,"dex":1,"vit":3,"spe":2,"ins":2},"skills":{},"def":1,"spd":1,"abilities":["oblivious"]}},{"values":{"dbId":903,"name":"Eevee","species":"Eevee","hpCurrent":10,"hpMax":10,"willCurrent":1,"willMax":5,"types":"Normal","stats":{"str":2,"dex":3,"vit":2,"spe":2,"ins":2},"skills":{},"def":1,"spd":1,"abilities":["run-away"]}}]}');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Test Conditions & Held Will','active',1,'{"round":1,"turnSequence":1,"activeTeam":"alpha","activeKey":"p:901","combatRules":{"autoRoll":false},"abilitySelections":{"901":"static","902":"oblivious","903":"run-away"},"pending":{},"effects":{},"conditions":{},"combatEffects":{},"pursuitMarks":{},"heldUsed":{},"participants":{"p:901":{"key":"p:901","team":"alpha","kind":"pokemon","sourceId":901,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":901,"active":true,"visible":true,"publicName":"Pikachu","name":"Pikachu","initiative":5,"types":"Electric","hpCurrent":10,"hpMax":10,"willCurrent":1,"willMax":5,"defense":1,"specialDefense":1,"abilities":["static"]},"p:902":{"key":"p:902","team":"beta","kind":"pokemon","sourceId":902,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":902,"active":true,"visible":true,"publicName":"Slowpoke","name":"Slowpoke","initiative":2,"types":"Water","hpCurrent":10,"hpMax":10,"willCurrent":2,"willMax":5,"defense":1,"specialDefense":1,"abilities":["oblivious"]},"p:903":{"key":"p:903","team":"alpha","kind":"pokemon","sourceId":903,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":903,"active":true,"visible":true,"publicName":"Eevee","name":"Eevee","initiative":4,"types":"Normal","hpCurrent":10,"hpMax":10,"willCurrent":1,"willMax":5,"defense":1,"specialDefense":1,"abilities":["run-away"]}}}');
  INSERT INTO battle_memberships(campaign,battle,trainer) VALUES ('c1',1,10);
`);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)')
  .run(await hash(tokM),'am','1',Math.floor(Date.now()/1000)+3600);

const api=createApi();
api.route('/',battleRouter);
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil(p){return p;}};

const call=async(route,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+route,{
      method,
      headers:{
        authorization:'Bearer '+tokM,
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

const readState=()=>JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
const readMon=id=>JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state)
  .pokemon.find(m=>m.values.dbId===id).values;

// 1. condition_edit: attraction validation & sourceKey
const attrMissing=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'attraction'});
assert.equal(attrMissing.status,400);
assert.equal(attrMissing.json.code,'INVALID_ATTRACTION_TARGET');

const attrSelf=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'attraction',loved:'p:901'});
assert.equal(attrSelf.status,400);
assert.equal(attrSelf.json.code,'INVALID_ATTRACTION_TARGET');

const attrBlocked=await call('/battle/1','POST',{action:'condition_edit',key:'p:902',condition:'attraction',loved:'p:901'});
assert.equal(attrBlocked.status,409);
assert.equal(attrBlocked.json.code,'CONDITION_BLOCKED');

const attrOk=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'attraction',loved:'p:902'});
assert.equal(attrOk.status,200,JSON.stringify(attrOk.json));
assert.equal(readState().conditions['p:901'].attraction.sourceKey,'p:902');

// 2. condition_edit: flinch sets flinchRound and rejects duplicate in same round even after remove
const flinchOk=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'flinch'});
assert.equal(flinchOk.status,200,JSON.stringify(flinchOk.json));
assert.equal(readState().combatEffects['p:901'].flinchRound,1);

const flinchRm=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'flinch',remove:true});
assert.equal(flinchRm.status,200,JSON.stringify(flinchRm.json));

const flinchDup=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'flinch'});
assert.equal(flinchDup.status,409);
assert.equal(flinchDup.json.code,'FLINCH_ALREADY_USED');

// 3. condition_edit: disable requires a learned move
const disableRes=await call('/battle/1','POST',{action:'condition_edit',key:'p:901',condition:'disable'});
assert.equal(disableRes.status,400);
assert.equal(disableRes.json.code,'INVALID_DISABLED_MOVE');

// 4. Held item willDelta-only applies +2 WP
const heldWillSub=await call('/battle/1','POST',{action:'submit',key:'p:901',kind:'held',willDelta:2});
assert.equal(heldWillSub.status,200,JSON.stringify(heldWillSub.json));
const heldWillRes=await call('/battle/1','POST',{action:'resolve',id:heldWillSub.json.pendingId,decision:'apply'});
assert.equal(heldWillRes.status,200,JSON.stringify(heldWillRes.json));
assert.equal(readMon(901).willCurrent,3);

// 5. Held item healing+will at full HP still applies +1 WP
const heldMixSub=await call('/battle/1','POST',{action:'submit',key:'p:903',kind:'held',hpDelta:5,willDelta:1});
assert.equal(heldMixSub.status,200,JSON.stringify(heldMixSub.json));
const heldMixRes=await call('/battle/1','POST',{action:'resolve',id:heldMixSub.json.pendingId,decision:'apply'});
assert.equal(heldMixRes.status,200,JSON.stringify(heldMixRes.json));
assert.equal(readMon(903).hpCurrent,10);
assert.equal(readMon(903).willCurrent,2);

// 6. Held item healing-only at full HP records blocked=true
const heldBlkSub=await call('/battle/1','POST',{action:'submit',key:'p:902',kind:'held',hpDelta:5});
assert.equal(heldBlkSub.status,200,JSON.stringify(heldBlkSub.json));
const heldBlkRes=await call('/battle/1','POST',{action:'resolve',id:heldBlkSub.json.pendingId,decision:'apply'});
assert.equal(heldBlkRes.status,200,JSON.stringify(heldBlkRes.json));
assert.equal(readMon(902).hpCurrent,10);
assert.equal(readMon(902).willCurrent,2);
assert.equal(heldBlkRes.json.applied?.['p:902']?.blocked,true);

console.log('battle-conditions-held-will.smoke: OK');
