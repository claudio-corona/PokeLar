import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {battleStatusDamageSuppressed} from './battle-condition-immunity.ts';
import {conditionRecord} from './battle-condition-state.ts';
import {battleRouter} from './battle-router.ts';
import {createApi} from './http.ts';

// 1. Unit checks for conditionRecord & battleStatusDamageSuppressed
const plain=conditionRecord('poison',{origin:'Test',elapsed:1});
assert.equal('corroded' in plain,false);
assert.equal('bypassedImmunity' in plain,false);
const corroded=conditionRecord('poison',{origin:'Corrosion',corroded:true,elapsed:0});
assert.equal(corroded.corroded,true);
assert.equal('bypassedImmunity' in corroded,false);
const bypassed=conditionRecord('paralysis',{origin:'Master',bypassedImmunity:true});
assert.equal(bypassed.bypassedImmunity,true);
assert.equal('corroded' in bypassed,false);
assert.throws(()=>conditionRecord('poison',{corroded:'yes'}),err=>err instanceof Response&&err.status===409);
assert.throws(()=>conditionRecord('poison',{bypassedImmunity:1}),err=>err instanceof Response&&err.status===409);

assert.equal(battleStatusDamageSuppressed({abilities:['immunity']},'poison',false),true);
assert.equal(battleStatusDamageSuppressed({abilities:['immunity']},'poison',true),false);
assert.equal(battleStatusDamageSuppressed({abilities:['immunita']},'toxic',true),false);
assert.equal(battleStatusDamageSuppressed({abilities:['magic-guard']},'poison',true),true);
assert.equal(battleStatusDamageSuppressed({abilities:['poison-heal']},'poison',true),true);
assert.equal(battleStatusDamageSuppressed({abilities:['water-bubble']},'burn',true),true);

// 2. End-to-end Worker + SQLite test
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

const tokM='d'.repeat(64);
sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES ('c1','Campagna 1','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@x.test','sub-m','Master','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":1001,"name":"Steelix","species":"Steelix","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"statusCondition":"Veleno","types":"Steel","stats":{"str":3,"dex":2,"vit":4,"spe":2,"ins":2},"skills":{},"def":2,"spd":1,"abilities":["rock-head"]}},{"values":{"dbId":1002,"name":"Snorlax","species":"Snorlax","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"statusCondition":"Veleno","types":"Normal","stats":{"str":3,"dex":1,"vit":4,"spe":2,"ins":2},"skills":{},"def":1,"spd":2,"abilities":["immunity"]}},{"values":{"dbId":1003,"name":"Raichu","species":"Raichu","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"statusCondition":"Paralisi, Bruciatura","types":"Electric","stats":{"str":2,"dex":4,"vit":2,"spe":3,"ins":2},"skills":{"athletics":1},"def":1,"spd":1,"abilities":["static"]}}]}');
  INSERT INTO battle_condition_state(campaign,pokemon,revision,record) VALUES
    ('c1',1001,1,'{"poison":{"origin":"Corrosion","corroded":true,"appliedRound":1,"elapsed":0}}'),
    ('c1',1002,1,'{"poison":{"origin":"Master","bypassedImmunity":true,"appliedRound":1,"elapsed":0}}'),
    ('c1',1003,1,'{"paralysis":{"origin":"Master","bypassedImmunity":true,"appliedRound":1},"burn":{"origin":"Test","appliedRound":1}}');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Test Condition Bypass','active',1,'{"round":1,"turnSequence":1,"activeTeam":"alpha","activeKey":"p:1003","combatRules":{"autoRoll":false},"abilitySelections":{"1001":"rock-head","1002":"immunity","1003":"static"},"pending":{},"effects":{},"conditions":{"p:1001":{"poison":{"id":"poison","origin":"Corrosion","corroded":true,"elapsed":0,"appliedRound":1,"successes":0,"iceHp":null,"expiresRound":null,"poisonHealRounds":0}},"p:1002":{"poison":{"id":"poison","origin":"Master","bypassedImmunity":true,"elapsed":0,"appliedRound":1,"successes":0,"iceHp":null,"expiresRound":null,"poisonHealRounds":0}},"p:1003":{"paralysis":{"id":"paralysis","origin":"Master","bypassedImmunity":true,"elapsed":0,"appliedRound":1,"successes":0,"iceHp":null,"expiresRound":null,"poisonHealRounds":0},"burn":{"id":"burn","origin":"Test","elapsed":0,"appliedRound":1,"successes":0,"iceHp":null,"expiresRound":null,"poisonHealRounds":0}}},"combatEffects":{},"pursuitMarks":{},"heldUsed":{},"participants":{"p:1001":{"key":"p:1001","team":"alpha","kind":"pokemon","sourceId":1001,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":1001,"active":true,"visible":true,"publicName":"Steelix","name":"Steelix","initiative":2,"types":"Steel","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"defense":2,"specialDefense":1,"abilities":["rock-head"]},"p:1002":{"key":"p:1002","team":"alpha","kind":"pokemon","sourceId":1002,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":1002,"active":true,"visible":true,"publicName":"Snorlax","name":"Snorlax","initiative":1,"types":"Normal","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"defense":1,"specialDefense":2,"abilities":["immunity"]},"p:1003":{"key":"p:1003","team":"beta","kind":"pokemon","sourceId":1003,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":1003,"active":true,"visible":true,"publicName":"Raichu","name":"Raichu","initiative":5,"types":"Electric","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":5,"defense":1,"specialDefense":1,"abilities":["static"]}}}');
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

const readMon=id=>JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state)
  .pokemon.find(m=>m.values.dbId===id).values;

// Electric-type with bypassedImmunity paralysis still suffers -2 dex on burn recovery (4-2+1 = 3)
const rec=await call('/battle/1','POST',{
  action:'condition_check',key:'p:1003',condition:'burn',roll:{mode:'successes',successes:0},
});
assert.equal(rec.status,200,JSON.stringify(rec.json));
assert.equal(rec.json.roll.pool,3);

// Round end applies poison damage to both Steelix (corroded) and Snorlax (bypassedImmunity over immunity)
const nextRes=await call('/battle/1','POST',{action:'next'});
assert.equal(nextRes.status,200,JSON.stringify(nextRes.json));
assert.equal(readMon(1001).hpCurrent,8);
assert.equal(readMon(1002).hpCurrent,8);

// Bypass flags remain persisted in battle_condition_state after elapsed updates
const s1001=JSON.parse(sql.prepare('SELECT record FROM battle_condition_state WHERE campaign=\'c1\' AND pokemon=1001').get().record);
const s1002=JSON.parse(sql.prepare('SELECT record FROM battle_condition_state WHERE campaign=\'c1\' AND pokemon=1002').get().record);
assert.equal(s1001.poison.corroded,true);
assert.equal(s1001.poison.elapsed,1);
assert.equal(s1002.poison.bypassedImmunity,true);
assert.equal(s1002.poison.elapsed,1);

console.log('battle-condition-bypass.smoke: OK');
