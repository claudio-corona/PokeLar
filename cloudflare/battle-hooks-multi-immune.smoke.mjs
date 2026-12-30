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

const tokM='a'.repeat(64);
sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES ('c1','Campagna 1','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@x.test','sub-m','Master','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":701,"name":"Pikachu","species":"Pikachu","hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5,"types":"Electric","stats":{"str":2,"dex":3,"vit":2,"spe":3,"ins":2},"def":1,"spd":1}}]}');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Test Hooks','active',1,'{"round":1,"turnSequence":1,"activeTeam":"alpha","combatRules":{"autoRoll":false},"abilitySelections":{"701":"static"},"pending":{},"effects":{},"conditions":{},"combatEffects":{},"pursuitMarks":{},"heldUsed":{},"participants":{"p:701":{"key":"p:701","team":"alpha","kind":"pokemon","sourceId":701,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":701,"active":true,"visible":true,"publicName":"Pikachu","name":"Pikachu","initiative":5,"types":"Electric","hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5,"defense":1,"specialDefense":1,"abilities":[]},"npc:ground":{"key":"npc:ground","team":"beta","kind":"pokemon","sourceId":901,"isPlayer":false,"isPokemon":true,"trainerId":null,"pokemonId":null,"active":true,"visible":true,"publicName":"Diglett","name":"Diglett","initiative":3,"types":"Ground","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":3,"defense":1,"specialDefense":1,"abilities":[]},"npc:water":{"key":"npc:water","team":"beta","kind":"pokemon","sourceId":902,"isPlayer":false,"isPokemon":true,"trainerId":null,"pokemonId":null,"active":true,"visible":true,"publicName":"Squirtle","name":"Squirtle","initiative":2,"types":"Water","hpCurrent":10,"hpMax":10,"willCurrent":3,"willMax":3,"defense":1,"specialDefense":1,"abilities":[]}}}');
  INSERT INTO battle_memberships(campaign,battle,trainer) VALUES ('c1',1,10);
`);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)')
  .run(await hash(tokM),'am','1',Math.floor(Date.now()/1000)+3600);

const api=createApi();
api.route('/',battleRouter);
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil(p){return p;}};

const call=async(path,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+path,{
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

// 1. Immune target (Electric vs Ground) with target + drain + recoil hooks -> 200, no 501, NO pursuit mark, NO recoil
const sub1=await call('/battle/1','POST',{
  action:'submit',key:'p:701',kind:'move',label:'Fulmine',targets:['npc:ground'],
  move:{name:'Fulmine',type:'electric',category:'special'},
  hooks:[{kind:'pursuit',target:'target'},{kind:'drain',ratio:0.5},{kind:'recoil',target:'target',value:2},{kind:'stat-stage',target:'self',stat:'spe',value:1}],
  roll:{mode:'successes',pool:3,difficulty:1,successes:2,automatic:0},
});
assert.equal(sub1.status,200,JSON.stringify(sub1.json));
const res1=await call('/battle/1','POST',{
  action:'resolve',id:sub1.json.pendingId,decision:'hit',successes:4,defense:1,category:'special',
});
assert.equal(res1.status,200,JSON.stringify(res1.json));
const st1=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
assert.equal(st1.pursuitMarks['npc:ground'],undefined);
assert.equal(st1.participants['p:701'].hpCurrent,10);
assert.equal(st1.participants['npc:ground'].hpCurrent,10);

// Repeat this scenario with two susceptible targets to check once-per-move effects.
for(const both of [false,true]){
const initial=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
if(both)initial.participants['npc:ground'].types='Water';
sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=1').run(JSON.stringify(initial));
// The action ledger keeps per-round events; resetting the state resets the scenario,
// so drop the previous events too (a real battle never rewinds like this).
sql.prepare('DELETE FROM battle_events WHERE battle=1').run();
// 2. Multi-target (1 immune Ground + 1 vulnerable Water) with target hook + recoil -> 200 (no 501!)
const sub2=await call('/battle/1','POST',{
  action:'submit',key:'p:701',kind:'move',label:'Onda Shock',targets:['npc:ground','npc:water'],
  move:{name:'Onda Shock',type:'electric',category:'special'},
  hooks:[{kind:'pursuit',target:'target'},{kind:'recoil',target:'target',value:2},{kind:'stat-stage',target:'self',stat:'spe',value:1}],
  roll:{mode:'successes',pool:3,difficulty:1,successes:2,automatic:0},
});
assert.equal(sub2.status,200,JSON.stringify(sub2.json));
const dmgG=await call('/battle/1','POST',{
  action:'roll_damage',id:sub2.json.pendingId,targetKey:'npc:ground',beforeDefense:4,defense:1,category:'special',
  roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
});
assert.equal(dmgG.status,200,JSON.stringify(dmgG.json));
const res2g=await call('/battle/1','POST',{
  action:'resolve',id:sub2.json.pendingId,decision:'hit',targetKey:'npc:ground',
});
assert.equal(res2g.status,200,JSON.stringify(res2g.json));
const st2g=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
assert.equal(st2g.pursuitMarks['npc:ground'],both||undefined);
assert.equal(st2g.participants['p:701'].hpCurrent,10);

const dmgW=await call('/battle/1','POST',{
  action:'roll_damage',id:sub2.json.pendingId,targetKey:'npc:water',beforeDefense:4,defense:1,category:'special',
  roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
});
assert.equal(dmgW.status,200,JSON.stringify(dmgW.json));
const res2=await call('/battle/1','POST',{
  action:'resolve',id:sub2.json.pendingId,decision:'hit',targetKey:'npc:water',
});
assert.equal(res2.status,200,JSON.stringify(res2.json));
const st2=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
assert.equal(st2.pursuitMarks['npc:ground'],both||undefined);
assert.equal(st2.pursuitMarks['npc:water'],true);
assert.equal(st2.participants['p:701'].hpCurrent,8);
assert.ok(st2.participants['npc:water'].hpCurrent<10);

assert.equal(st2.combatEffects['p:701'].statStages.spe,1);
if(!both){
  sql.prepare('UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE id=1').run(JSON.stringify(initial));
  sql.prepare("UPDATE roster SET state=json_set(state,'$.pokemon[0].values.hpCurrent',10),revision=revision+1 WHERE campaign='c1' AND trainer=10").run();
}
}
// 3. Infatuated target with target hook + recoil -> 200 (no 501!), damage halved, target hook skipped, recoil applied
const cur=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
cur.conditions['p:701']={attraction:{id:'attraction',source:'Test',sourceKey:'npc:water'}};
cur.pursuitMarks={};
cur.participants['p:701'].hpCurrent=10;
cur.participants['npc:water'].hpCurrent=10;
sql.prepare('UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE id=1').run(JSON.stringify(cur));
sql.prepare('DELETE FROM battle_events WHERE battle=1').run();
const ros=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state);
ros.pokemon[0].values.hpCurrent=10;
sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='c1' AND trainer=10").run(JSON.stringify(ros));

const sub3=await call('/battle/1','POST',{
  action:'submit',key:'p:701',kind:'move',label:'Fulmine',targets:['npc:water'],
  move:{name:'Fulmine',type:'electric',category:'special'},
  hooks:[{kind:'pursuit',target:'target'},{kind:'recoil',value:1}],
  roll:{mode:'successes',pool:3,difficulty:1,successes:2,automatic:0},
});
assert.equal(sub3.status,200,JSON.stringify(sub3.json));
const res3=await call('/battle/1','POST',{
  action:'resolve',id:sub3.json.pendingId,decision:'hit',successes:5,defense:1,category:'special',
});
assert.equal(res3.status,200,JSON.stringify(res3.json));
const st3=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
assert.equal(st3.pursuitMarks['npc:water'],undefined);
assert.equal(st3.participants['p:701'].hpCurrent,9);
assert.ok(st3.participants['npc:water'].hpCurrent<10);

console.log('battle-hooks-multi-immune.smoke: OK');
