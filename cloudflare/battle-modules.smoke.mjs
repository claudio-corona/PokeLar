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
  async batch(items){
    sql.exec('SAVEPOINT d1_batch');
    try{
      const out=[];
      for(const item of items)out.push(await item.all());
      sql.exec('RELEASE d1_batch');
      return out;
    }catch(err){
      sql.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');
      throw err;
    }
  },
};

const tokM='5'.repeat(64);
const tokP2='6'.repeat(64);
const tokP3='7'.repeat(64);

const rosterP2=(modules)=>JSON.stringify({
  modules,
  trainer:{hpCurrent:10,hpMax:10,willCurrent:5,willMax:5},
  pokemon:[{values:{dbId:701,name:'Pikachu',species:'Pikachu',hpCurrent:10,hpMax:10,willCurrent:4,willMax:4,types:'Electric',stats:{str:2,dex:3,vit:2,spe:3,ins:3},def:1,spd:1}}],
});
const rosterP3=()=>JSON.stringify({
  modules:[{id:201,moduleId:'MED',name:'MED',level:1,enabled:true,equippedSlot:1}],
  trainer:{hpCurrent:10,hpMax:10,willCurrent:5,willMax:5},
  pokemon:[{values:{dbId:702,name:'Eevee',species:'Eevee',hpCurrent:10,hpMax:10,willCurrent:4,willMax:4,types:'Normal',stats:{str:2,dex:2,vit:2,spe:2,ins:2},def:1,spd:1}}],
});

const baseModules=[
  {id:101,moduleId:'MED',name:'MED',level:2,enabled:true,equippedSlot:1},
  {id:102,moduleId:'SCAN',name:'SCAN',level:1,enabled:true,equippedSlot:2},
  {id:103,moduleId:'RADAR',name:'RADAR',level:1,enabled:true,equippedSlot:3},
  {id:104,moduleId:'MAP',name:'MAP',level:1,enabled:true,equippedSlot:null},
  {id:105,moduleId:'ROCKET',name:'NERO',level:1,enabled:false,equippedSlot:1},
];

const battleState={
  round:1,
  activeKey:'t:2',
  turnSequence:0,
  official:false,
  sceneEnded:false,
  allowNormal:true,
  description:'',
  notes:'',
  registerDex:true,
  location:'',
  outcome:'',
  moduleRules:{DEX:'approval',MED:'approval',SCAN:'check',RADAR:'action',MAP:'free'},
  combatRules:{actionLimit:5,autoPass:false,autoRoll:false,damageMode:'standard'},
  participants:{
    't:2':{key:'t:2',kind:'trainer',team:'alpha',trainerId:2,pokemonId:null,isPlayer:true,isPokemon:false,active:true,visible:true,name:'Alice',publicName:'Alice',hpCurrent:10,hpMax:10,willCurrent:5,willMax:5},
    'p:701':{key:'p:701',kind:'pokemon',team:'alpha',trainerId:2,pokemonId:701,isPlayer:true,isPokemon:true,active:true,visible:true,name:'Pikachu',publicName:'Pikachu',hpCurrent:10,hpMax:10,willCurrent:4,willMax:4,types:'Electric'},
    't:3':{key:'t:3',kind:'trainer',team:'beta',trainerId:3,pokemonId:null,isPlayer:true,isPokemon:false,active:true,visible:true,name:'Bob',publicName:'Bob',hpCurrent:10,hpMax:10,willCurrent:5,willMax:5},
    'p:702':{key:'p:702',kind:'pokemon',team:'beta',trainerId:3,pokemonId:702,isPlayer:true,isPokemon:true,active:true,visible:true,name:'Eevee',publicName:'Eevee',hpCurrent:10,hpMax:10,willCurrent:4,willMax:4,types:'Normal'},
  },
  effects:{},pending:{},conditions:{},awards:{},roundActions:{},will:{},obedience:{},
  combatEffects:{},battleForms:{},abilitySelections:{'701':{ability:{id:1,slug:'static',name:'Statico',isActive:true},selectedBy:'master'},'702':{ability:{id:2,slug:'run-away',name:'Fugafacile',isActive:true},selectedBy:'master'}},
  megaUsed:{},heldUsed:{},pursuitMarks:{},switcherRound:{},maneuverUses:{},ambush:null,
};

sql.exec(`
  INSERT INTO campaigns VALUES ('c1','Test Moduli','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@example.com','sm','Master','admin','1',1),
    ('ap2','p2@example.com','sp2','Alice','standard','1',1),
    ('ap3','p3@example.com','sp3','Bob','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',2,'Alice','PG','T2','Principiante',1),
    ('c1',3,'Bob','PG','T3','Principiante',1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1'),
    ('c1','ap2','trainer',2,'1'),
    ('c1','ap3','trainer',3,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',2,0,'${rosterP2(baseModules)}'),
    ('c1',3,0,'${rosterP3()}');
  INSERT INTO holders(campaign,pokemon,trainer,name) VALUES ('c1',701,2,'Pikachu'),('c1',702,3,'Eevee');
  INSERT INTO profiles(campaign,pokemon,porygon,profile) VALUES
    ('c1',701,0,'${JSON.stringify({dbId:701,name:'Pikachu',species:'Pikachu',types:'Electric',hpCurrent:10,hpMax:10,willCurrent:4,willMax:4})}'),
    ('c1',702,0,'${JSON.stringify({dbId:702,name:'Eevee',species:'Eevee',types:'Normal',hpCurrent:10,hpMax:10,willCurrent:4,willMax:4})}');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Test Moduli','active',1,'${JSON.stringify(battleState)}');
  INSERT INTO battle_memberships(campaign,battle,trainer) VALUES ('c1',1,2),('c1',1,3);
`);

const exp=Math.floor(Date.now()/1000)+3600;
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)').run(await hash(tokM),'am','1',exp);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)').run(await hash(tokP2),'ap2','1',exp);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)').run(await hash(tokP3),'ap3','1',exp);

const api=createApi();
api.route('/',battleRouter);
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil(p){return p;}};

const call=async(tok,p,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+p,{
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
  const json=await res.json().catch(()=>null);
  return {status:res.status,json};
};

// 1. Validation & equipment guards (never 501)
assert.equal((await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:''})).status,400);
assert.equal((await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'BOGUS'})).status,403);
assert.equal((await call(tokP2,'/battle/1','POST',{action:'submit',key:'p:701',kind:'module',module:'MED'})).status,403);
// MAP is equippedSlot: null -> 403 MODULE_NOT_EQUIPPED
const unslotted=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'MAP'});
assert.equal(unslotted.status,403);
assert.equal(unslotted.json.code,'MODULE_NOT_EQUIPPED');
// ROCKET has enabled: false -> 403 MODULE_NOT_EQUIPPED
assert.equal((await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'ROCKET'})).status,403);
// DEX regression: missing target -> 403 BATTLE_DEX_NOT_AUTHORIZED; unequipped DEX -> 403 DEX_NOT_EQUIPPED
assert.equal((await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'DEX'})).status,403);
const dexNoEquip=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'DEX',targets:['p:702']});
assert.equal(dexNoEquip.status,403);
assert.equal(dexNoEquip.json.code,'DEX_NOT_EQUIPPED');

// 2. approval mode: MED -> 0 actions, grants module on confirm, isolated per trainer
const medSub=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'MED'});
assert.equal(medSub.status,200,JSON.stringify(medSub));
let p2View=await call(tokP2,'/battle/1');
assert.equal(p2View.json.battle.state.participants.find(x=>x.key==='t:2').roundActions,0);
assert.deepEqual(p2View.json.battle.state.moduleGrants,[]);

const medRes=await call(tokM,'/battle/1','POST',{action:'resolve',pendingId:medSub.json.pendingId,decision:'confirm'});
assert.equal(medRes.status,200,JSON.stringify(medRes));
assert.equal(medRes.json.moduleGranted,'MED');

p2View=await call(tokP2,'/battle/1');
const p3View=await call(tokP3,'/battle/1');
const mView=await call(tokM,'/battle/1');
assert.deepEqual(p2View.json.battle.state.moduleGrants,['MED']);
assert.deepEqual(p3View.json.battle.state.moduleGrants,[]);
assert.deepEqual(mView.json.battle.state.trainerModuleGrants,{'2':['MED']});

// 3. check mode: SCAN with roll; fail does NOT grant, confirm DOES grant
const scanFailSub=await call(tokP2,'/battle/1','POST',{
  action:'submit',key:'t:2',kind:'module',module:'SCAN',
  roll:{mode:'digital',pool:3,formula:'Acume + Percezione'},
});
assert.equal(scanFailSub.status,200);
assert.ok(scanFailSub.json.roll);
assert.equal((await call(tokM,'/battle/1','POST',{action:'resolve',pendingId:scanFailSub.json.pendingId,decision:'fail'})).status,200);
assert.deepEqual((await call(tokP2,'/battle/1')).json.battle.state.moduleGrants,['MED']);

const scanOkSub=await call(tokP2,'/battle/1','POST',{
  action:'submit',key:'t:2',kind:'module',module:'SCAN',
  roll:{mode:'digital',pool:3,formula:'Acume + Percezione'},
});
assert.equal(scanOkSub.status,200);
assert.equal((await call(tokM,'/battle/1','POST',{action:'resolve',pendingId:scanOkSub.json.pendingId,decision:'confirm'})).status,200);
assert.deepEqual((await call(tokP2,'/battle/1')).json.battle.state.moduleGrants,['MED','SCAN']);

// 4. action mode: RADAR reserves 1 action & charges 1 on confirm without sticky moduleGrants
const radarSub=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'RADAR'});
assert.equal(radarSub.status,200);
assert.equal((await call(tokP2,'/battle/1')).json.battle.state.participants.find(x=>x.key==='t:2').roundActions,1);
const radarRes=await call(tokM,'/battle/1','POST',{action:'resolve',pendingId:radarSub.json.pendingId,decision:'confirm'});
assert.equal(radarRes.status,200);
assert.equal(radarRes.json.moduleGranted,null);
p2View=await call(tokP2,'/battle/1');
assert.equal(p2View.json.battle.state.participants.find(x=>x.key==='t:2').roundActions,1);
assert.deepEqual(p2View.json.battle.state.moduleGrants,['MED','SCAN']);

// Switching MED rule from approval -> action clears its sticky grant
assert.equal((await call(tokM,'/battle/1','POST',{action:'module_rules',module:'MED',rule:'action'})).status,200);
assert.deepEqual((await call(tokP2,'/battle/1')).json.battle.state.moduleGrants,['SCAN']);

// 5. free mode + powered off check: equip MAP in slot 1 & check powered off rejects
sql.prepare('UPDATE roster SET state=? WHERE campaign=? AND trainer=?').run(rosterP2([
  {id:104,moduleId:'MAP',name:'MAP',level:1,enabled:true,equippedSlot:1},
  {id:102,moduleId:'SCAN',name:'SCAN',level:1,enabled:true,equippedSlot:2},
  {id:105,moduleId:'ROCKET',name:'NERO',level:1,enabled:true,equippedSlot:3},
]),'c1',2);
const mapSub=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'MAP'});
assert.equal(mapSub.status,200);
assert.equal((await call(tokM,'/battle/1','POST',{action:'resolve',pendingId:mapSub.json.pendingId,decision:'confirm'})).status,200);
assert.deepEqual((await call(tokP2,'/battle/1')).json.battle.state.moduleGrants,['SCAN','MAP']);

// NERO alias -> ROCKET canonical rule, grant & blocked cancellation
assert.equal((await call(tokM,'/battle/1','POST',{action:'module_rules',module:'NERO',rule:'approval'})).status,200);
const neroSub=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'NERO'});
assert.equal(neroSub.status,200);
assert.equal((await call(tokM,'/battle/1','POST',{action:'resolve',pendingId:neroSub.json.pendingId,decision:'confirm'})).status,200);
assert.deepEqual((await call(tokP2,'/battle/1')).json.battle.state.moduleGrants,['SCAN','MAP','ROCKET']);

const neroPending=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'NERO'});
assert.equal(neroPending.status,200);
assert.equal((await call(tokM,'/battle/1','POST',{action:'module_rules',module:'ROCKET',rule:'blocked'})).status,200);
p2View=await call(tokP2,'/battle/1');
assert.deepEqual(p2View.json.battle.state.moduleGrants,['SCAN','MAP']);
assert.equal(p2View.json.battle.state.pending.length,0);
assert.equal((await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'NERO'})).status,403);

// 6. module_revoke: master-only + removes target module grant & pending request
assert.equal((await call(tokP2,'/battle/1','POST',{action:'module_revoke',trainerId:2,module:'SCAN'})).status,403);
const scanPending=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'SCAN'});
assert.equal(scanPending.status,200);
assert.equal((await call(tokM,'/battle/1','POST',{action:'module_revoke',trainerId:2,module:'SCAN'})).status,200);
p2View=await call(tokP2,'/battle/1');
assert.deepEqual(p2View.json.battle.state.moduleGrants,['MAP']);
assert.equal(p2View.json.battle.state.pending.length,0);

// 7. Powered off device rejects module submission cleanly
sql.prepare('UPDATE trainers SET powered=0 WHERE campaign=? AND id=?').run('c1',2);
const offRes=await call(tokP2,'/battle/1','POST',{action:'submit',key:'t:2',kind:'module',module:'MAP'});
assert.equal(offRes.status,403);
assert.equal(offRes.json.code,'MODULE_NOT_EQUIPPED');

console.log('battle-modules smoke: ok');
