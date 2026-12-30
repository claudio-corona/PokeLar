import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {battleItemPayload} from './battle-items.ts';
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

// Seed catalog items for battleItemPayload checks
const items=[
  [1,'Bacca Will',{consumable:true,maxUses:null,useProfile:{effects:[{type:'will',amount:2}]}}],
  [2,'Tonico Misto',{consumable:true,maxUses:null,useProfile:{effects:[{type:'healing',amount:5},{type:'will',amount:1}]}}],
  [3,'Will Negativo',{consumable:true,maxUses:null,useProfile:{effects:[{type:'will',amount:-1}]}}],
  [4,'Cura Ritardata',{consumable:true,maxUses:null,useProfile:{effects:[{type:'will',amount:1,delayHours:2}]}}],
];
for(const [id,name,inv] of items){
  sql.prepare('INSERT INTO scene_loot_catalog(item,name,category,inventory) VALUES (?,?,?,?)')
    .run(id,name,'Strumenti',JSON.stringify(inv));
}

// 1. Direct unit checks on battleItemPayload
assert.deepEqual(await battleItemPayload(DB,1),{willDelta:2});
assert.deepEqual(await battleItemPayload(DB,2),{hpDelta:5,willDelta:1});
await assert.rejects(()=>battleItemPayload(DB,3),err=>err instanceof Response&&err.status===501);
await assert.rejects(()=>battleItemPayload(DB,4),err=>err instanceof Response&&err.status===501);

// 2. End-to-end Worker test: item with healing+will applies will even at full HP; quick-feet skips paralysis -2 dex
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
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":701,"name":"Jolteon","species":"Jolteon","hpCurrent":10,"hpMax":10,"willCurrent":1,"willMax":5,"types":"Electric","stats":{"str":2,"dex":4,"vit":2,"spe":3,"ins":2},"skills":{"athletics":1},"def":1,"spd":1,"abilities":["quick-feet"]}},{"values":{"dbId":702,"name":"Eevee","species":"Eevee","hpCurrent":10,"hpMax":10,"willCurrent":2,"willMax":5,"types":"Normal","stats":{"str":2,"dex":4,"vit":2,"spe":3,"ins":2},"skills":{"athletics":1},"def":1,"spd":1,"abilities":["run-away"]}}]}');
  INSERT INTO bags(campaign,trainer,token,items) VALUES
    ('c1',10,'bag-v1','[{"dbId":50,"itemId":2,"name":"Tonico Misto","quantity":1,"availableQuantity":1,"equippedTo":[],"units":[],"usedCount":0,"maxUses":null,"isStackable":true,"consumable":true,"section":"BORSA","slotIndex":1,"cellLocation":"DB #1"}]');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Test Items & Quick Feet','active',1,'{"round":1,"turnSequence":1,"activeTeam":"alpha","combatRules":{"autoRoll":false},"abilitySelections":{"701":"quick-feet","702":"run-away"},"pending":{},"effects":{},"conditions":{"p:701":{"paralysis":{"id":"paralysis","origin":"Test"},"burn":{"id":"burn","origin":"Test"}},"p:702":{"paralysis":{"id":"paralysis","origin":"Test"},"burn":{"id":"burn","origin":"Test"}}},"combatEffects":{},"pursuitMarks":{},"heldUsed":{},"participants":{"p:701":{"key":"p:701","team":"alpha","kind":"pokemon","sourceId":701,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":701,"active":true,"visible":true,"publicName":"Jolteon","name":"Jolteon","initiative":5,"types":"Electric","hpCurrent":10,"hpMax":10,"willCurrent":1,"willMax":5,"defense":1,"specialDefense":1,"abilities":["quick-feet"]},"p:702":{"key":"p:702","team":"alpha","kind":"pokemon","sourceId":702,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":702,"active":true,"visible":true,"publicName":"Eevee","name":"Eevee","initiative":3,"types":"Normal","hpCurrent":10,"hpMax":10,"willCurrent":2,"willMax":5,"defense":1,"specialDefense":1,"abilities":["run-away"]}}}');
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

// Healing + Will item on full-HP Pokémon still grants +1 WP and consumes bag item
const subItem=await call('/battle/1','POST',{
  action:'submit',key:'p:701',kind:'item',inventoryId:50,targets:['p:701'],
});
assert.equal(subItem.status,200,JSON.stringify(subItem.json));
const resItem=await call('/battle/1','POST',{
  action:'resolve',id:subItem.json.pendingId,decision:'apply',
});
assert.equal(resItem.status,200,JSON.stringify(resItem.json));
const mon701=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state)
  .pokemon.find(m=>m.values.dbId===701).values;
assert.equal(mon701.hpCurrent,10);
assert.equal(mon701.willCurrent,2);
assert.deepEqual(JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='c1' AND trainer=10").get().items),[]);

// Condition recovery (burn = Destrezza + Atletica) with paralysis + quick-feet -> full pool (4+1=5), NO 501
const setActive=key=>{
  const cur=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  cur.activeKey=key;
  sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=1').run(JSON.stringify(cur));
};
setActive('p:701');
const recQF=await call('/battle/1','POST',{
  action:'condition_check',key:'p:701',condition:'burn',roll:{mode:'successes',successes:0},
});
assert.equal(recQF.status,200,JSON.stringify(recQF.json));
assert.equal(recQF.json.roll.pool,5);

// Without quick-feet -> paralysis applies -2 dex (2+1=3)
setActive('p:702');
const recNormal=await call('/battle/1','POST',{
  action:'condition_check',key:'p:702',condition:'burn',roll:{mode:'successes',successes:0},
});
assert.equal(recNormal.status,200,JSON.stringify(recNormal.json));
assert.equal(recNormal.json.roll.pool,3);

console.log('battle-items-quickfeet.smoke: OK');
