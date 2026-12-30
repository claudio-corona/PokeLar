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

const items=[
  [1,'Revitalizzante',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'oneHp'}]}}],
  [2,'Revitalizzante Max',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'fullHp'}]}}],
  [3,'Revitalizzante + Will',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'oneHp'},{type:'will',amount:1}]}}],
  [4,'Pozione Cosciente',{consumable:true,maxUses:null,useProfile:{effects:[{type:'healing',amount:4,requireConscious:true}]}}],
  [5,'Revitalizzante Invalido',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'halfHp'}]}}],
  [6,'Revitalizzante Doppio',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'oneHp'},{type:'revive',mode:'fullHp'}]}}],
  [7,'Revitalizzante + Cura',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'oneHp'},{type:'healing',amount:2}]}}],
  [8,'Revitalizzante Fuori Lotta',{consumable:true,maxUses:null,useProfile:{effects:[{type:'revive',mode:'oneHp',outsideBattleOnly:true}]}}],
  [9,'Pozione Flag Invalido',{consumable:true,maxUses:null,useProfile:{effects:[{type:'healing',amount:2,requireConscious:'yes'}]}}],
];
for(const [id,name,inv] of items){
  sql.prepare('INSERT INTO scene_loot_catalog(item,name,category,inventory) VALUES (?,?,?,?)')
    .run(id,name,'Strumenti',JSON.stringify(inv));
}

// 1. Unit checks for battleItemPayload
assert.deepEqual(await battleItemPayload(DB,1),{revive:'oneHp'});
assert.deepEqual(await battleItemPayload(DB,2),{revive:'fullHp'});
assert.deepEqual(await battleItemPayload(DB,3),{revive:'oneHp',willDelta:1});
assert.deepEqual(await battleItemPayload(DB,4),{hpDelta:4,requireConscious:true});
for(const badId of [5,6,7,8,9]){
  await assert.rejects(()=>battleItemPayload(DB,badId),err=>err instanceof Response&&err.status===501);
}

// 2. End-to-end Worker + SQLite checks
const tokM='b'.repeat(64);
sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES ('c1','Campagna 1','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@x.test','sub-m','Master','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":801,"name":"Pikachu","species":"Pikachu","hpCurrent":0,"hpMax":10,"hpPercent":0,"potionStabilized":true,"willCurrent":1,"willMax":5,"types":"Electric","stats":{"str":2,"dex":4,"vit":2,"spe":3,"ins":2},"skills":{},"def":1,"spd":1,"abilities":["static"]}},{"values":{"dbId":802,"name":"Bulbasaur","species":"Bulbasaur","hpCurrent":3,"hpMax":10,"hpPercent":30,"potionStabilized":false,"willCurrent":2,"willMax":5,"types":"Grass","stats":{"str":2,"dex":2,"vit":3,"spe":2,"ins":2},"skills":{},"def":1,"spd":1,"abilities":["overgrow"]}}]}');
  INSERT INTO bags(campaign,trainer,token,items) VALUES
    ('c1',10,'bag-v1','[{"dbId":60,"itemId":1,"name":"Revitalizzante","quantity":1,"availableQuantity":1,"equippedTo":[],"units":[],"usedCount":0,"maxUses":null,"isStackable":true,"consumable":true,"section":"BORSA","slotIndex":1,"cellLocation":"DB #1"},{"dbId":61,"itemId":2,"name":"Revitalizzante Max","quantity":1,"availableQuantity":1,"equippedTo":[],"units":[],"usedCount":0,"maxUses":null,"isStackable":true,"consumable":true,"section":"BORSA","slotIndex":2,"cellLocation":"DB #2"},{"dbId":62,"itemId":4,"name":"Pozione Cosciente","quantity":1,"availableQuantity":1,"equippedTo":[],"units":[],"usedCount":0,"maxUses":null,"isStackable":true,"consumable":true,"section":"BORSA","slotIndex":3,"cellLocation":"DB #3"}]');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Test Revive','active',1,'{"round":1,"turnSequence":1,"activeTeam":"alpha","activeKey":"t:10","combatRules":{"autoRoll":false},"abilitySelections":{"801":"static","802":"overgrow"},"pending":{},"effects":{},"conditions":{},"combatEffects":{},"pursuitMarks":{},"heldUsed":{},"participants":{"t:10":{"key":"t:10","team":"alpha","kind":"trainer","sourceId":10,"isPlayer":true,"isPokemon":false,"trainerId":10,"pokemonId":null,"active":true,"visible":true,"publicName":"Red","name":"Red","initiative":6,"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"p:801":{"key":"p:801","team":"alpha","kind":"pokemon","sourceId":801,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":801,"active":true,"visible":true,"publicName":"Pikachu","name":"Pikachu","initiative":5,"types":"Electric","hpCurrent":0,"hpMax":10,"willCurrent":1,"willMax":5,"defense":1,"specialDefense":1,"abilities":["static"]},"p:802":{"key":"p:802","team":"alpha","kind":"pokemon","sourceId":802,"isPlayer":true,"isPokemon":true,"trainerId":10,"pokemonId":802,"active":true,"visible":true,"publicName":"Bulbasaur","name":"Bulbasaur","initiative":3,"types":"Grass","hpCurrent":3,"hpMax":10,"willCurrent":2,"willMax":5,"defense":1,"specialDefense":1,"abilities":["overgrow"]}}}');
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
const readBag=()=>JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='c1' AND trainer=10").get().items);
const setRosterHp=(id,hp)=>{
  const row=JSON.parse(sql.prepare("SELECT state FROM roster WHERE campaign='c1' AND trainer=10").get().state);
  const mon=row.pokemon.find(m=>m.values.dbId===id).values;
  mon.hpCurrent=hp;
  mon.hpPercent=Math.round(100*hp/mon.hpMax);
  sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='c1' AND trainer=10").run(JSON.stringify(row));
};
const setHealBlock=(key,until)=>{
  const cur=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  cur.combatEffects[key]=until===null?{}:{healBlockedUntil:until};
  sql.prepare('UPDATE battle_encounters SET state_json=? WHERE id=1').run(JSON.stringify(cur));
};

// Revive rejected on conscious target on submit without consuming item
const badRevive=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:60,targets:['p:802']});
assert.equal(badRevive.status,409,JSON.stringify(badRevive.json));
assert.equal(badRevive.json.code,'TARGET_CONSCIOUS');
assert.equal(readBag().length,3);

// requireConscious healing rejected on fainted target without consuming item
const badHeal=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:62,targets:['p:801']});
assert.equal(badHeal.status,409,JSON.stringify(badHeal.json));
assert.equal(badHeal.json.code,'TARGET_FAINTED');
assert.equal(readBag().length,3);

// Revive blocked between submit and resolve if target becomes conscious; item NOT consumed
const staleSub=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:60,targets:['p:801']});
assert.equal(staleSub.status,200,JSON.stringify(staleSub.json));
setRosterHp(801,2);
const staleRes=await call('/battle/1','POST',{action:'resolve',id:staleSub.json.pendingId,decision:'apply'});
assert.equal(staleRes.status,409,JSON.stringify(staleRes.json));
assert.equal(staleRes.json.code,'TARGET_CONSCIOUS');
assert.equal(readBag().length,3);
// Cancel stale pending action and set back to fainted
const cancelRes=await call('/battle/1','POST',{action:'resolve',id:staleSub.json.pendingId,decision:'cancel'});
assert.equal(cancelRes.status,200,JSON.stringify(cancelRes.json));
setRosterHp(801,0);

// Revive (oneHp) while heal-blocked records blocked=true and keeps HP=0
setHealBlock('p:801',1);
const blkSub=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:60,targets:['p:801']});
assert.equal(blkSub.status,200,JSON.stringify(blkSub.json));
const blkRes=await call('/battle/1','POST',{action:'resolve',id:blkSub.json.pendingId,decision:'apply'});
assert.equal(blkRes.status,200,JSON.stringify(blkRes.json));
assert.equal(readMon(801).hpCurrent,0);
assert.equal(readBag().some(i=>i.dbId===60),false);
setHealBlock('p:801',null);

// Put Revitalizzante back for happy-path oneHp check (resets potionStabilized and sets hpPercent)
sql.prepare("UPDATE bags SET items=? WHERE campaign='c1' AND trainer=10").run(JSON.stringify([
  {dbId:60,itemId:1,name:'Revitalizzante',quantity:1,availableQuantity:1,equippedTo:[],units:[],usedCount:0,maxUses:null,isStackable:true,consumable:true,section:'BORSA',slotIndex:1,cellLocation:'DB #1'},
  {dbId:61,itemId:2,name:'Revitalizzante Max',quantity:1,availableQuantity:1,equippedTo:[],units:[],usedCount:0,maxUses:null,isStackable:true,consumable:true,section:'BORSA',slotIndex:2,cellLocation:'DB #2'},
  {dbId:62,itemId:4,name:'Pozione Cosciente',quantity:1,availableQuantity:1,equippedTo:[],units:[],usedCount:0,maxUses:null,isStackable:true,consumable:true,section:'BORSA',slotIndex:3,cellLocation:'DB #3'},
]));
// One counted action per turn per payer (battle_routes.php:284-286): advance the
// turn so the trainer can use the next item.
const adv1=await call('/battle/1','POST',{action:'advance_turn'});
assert.equal(adv1.status,200,JSON.stringify(adv1.json));
const revOneSub=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:60,targets:['p:801']});
assert.equal(revOneSub.status,200,JSON.stringify(revOneSub.json));
const revOneRes=await call('/battle/1','POST',{action:'resolve',id:revOneSub.json.pendingId,decision:'apply'});
assert.equal(revOneRes.status,200,JSON.stringify(revOneRes.json));
assert.equal(readMon(801).hpCurrent,1);
assert.equal(readMon(801).hpPercent,10);
assert.equal(readMon(801).potionStabilized,false);

// Revive (fullHp) brings fainted Pokémon to full hpMax (10) and hpPercent 100
setRosterHp(801,0);
const adv2=await call('/battle/1','POST',{action:'advance_turn'});
assert.equal(adv2.status,200,JSON.stringify(adv2.json));
const revMaxSub=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:61,targets:['p:801']});
assert.equal(revMaxSub.status,200,JSON.stringify(revMaxSub.json));
const revMaxRes=await call('/battle/1','POST',{action:'resolve',id:revMaxSub.json.pendingId,decision:'apply'});
assert.equal(revMaxRes.status,200,JSON.stringify(revMaxRes.json));
assert.equal(readMon(801).hpCurrent,10);
assert.equal(readMon(801).hpPercent,100);

// requireConscious healing on injured conscious Pokémon succeeds
const adv3=await call('/battle/1','POST',{action:'advance_turn'});
assert.equal(adv3.status,200,JSON.stringify(adv3.json));
const okHealSub=await call('/battle/1','POST',{action:'submit',key:'t:10',kind:'item',inventoryId:62,targets:['p:802']});
assert.equal(okHealSub.status,200,JSON.stringify(okHealSub.json));
const okHealRes=await call('/battle/1','POST',{action:'resolve',id:okHealSub.json.pendingId,decision:'apply'});
assert.equal(okHealRes.status,200,JSON.stringify(okHealRes.json));
assert.equal(readMon(802).hpCurrent,7);
assert.deepEqual(readBag(),[]);

console.log('battle-items-revive.smoke: OK');
