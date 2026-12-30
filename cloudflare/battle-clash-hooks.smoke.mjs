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
const baseRoster=()=>JSON.stringify({
  modules:[],
  trainer:{hpCurrent:10,hpMax:10,willCurrent:5,willMax:5},
  pokemon:[{values:{dbId:701,name:'Blaziken',species:'Blaziken',hpCurrent:10,hpMax:10,willCurrent:5,willMax:5,types:'Fire/Fighting',stats:{str:3,dex:3,vit:3,spe:3,ins:2},def:1,spd:1}}],
});
const betaRoster=()=>JSON.stringify({
  modules:[],
  trainer:{hpCurrent:10,hpMax:10,willCurrent:5,willMax:5},
  pokemon:[
    {values:{dbId:702,name:'Venusaur',species:'Venusaur',hpCurrent:10,hpMax:10,willCurrent:3,willMax:3,types:'Grass',stats:{str:2,dex:2,vit:3,spe:3,ins:2},def:1,spd:1}},
    {values:{dbId:703,name:'Diglett',species:'Diglett',hpCurrent:10,hpMax:10,willCurrent:3,willMax:3,types:'Ground',stats:{str:2,dex:3,vit:2,spe:2,ins:2},def:1,spd:1}},
    {values:{dbId:704,name:'Vaporeon',species:'Vaporeon',hpCurrent:6,hpMax:10,willCurrent:3,willMax:3,types:'Water',stats:{str:2,dex:2,vit:3,spe:3,ins:2},def:1,spd:1}},
  ],
});
const card=(id,name,types)=>JSON.stringify({
  dbId:id,name,species:name,types,
  derived:{physicalClash:4,specialClash:4,evasion:3},
  moves:[{id:8010,moveId:881,name:'Azione',category:'Fisica',type:'Normale',isLearned:true,isPrepared:true}],
});
const makeState=()=>({
  round:1,
  turnSequence:1,
  activeTeam:'alpha',
  combatRules:{autoRoll:false},
  abilitySelections:{'701':'blaze','702':'overgrow','703':'sand-veil','704':'water-absorb'},
  pending:{},
  effects:{},
  conditions:{},
  combatEffects:{},
  pursuitMarks:{},
  heldUsed:{},
  participants:{
    'p:701':{
      key:'p:701',team:'alpha',kind:'pokemon',sourceId:701,isPlayer:true,isPokemon:true,trainerId:10,pokemonId:701,
      active:true,visible:true,publicName:'Blaziken',name:'Blaziken',initiative:5,types:'Fire/Fighting',
      hpCurrent:10,hpMax:10,willCurrent:5,willMax:5,defense:1,specialDefense:1,abilities:['blaze'],
    },
    'npc:grass':{
      key:'npc:grass',team:'beta',kind:'pokemon',sourceId:702,isPlayer:false,isPokemon:true,trainerId:11,pokemonId:702,
      active:true,visible:true,publicName:'Venusaur',name:'Venusaur',initiative:3,types:'Grass',
      hpCurrent:10,hpMax:10,willCurrent:3,willMax:3,defense:1,specialDefense:1,abilities:[],
    },
    'npc:ground':{
      key:'npc:ground',team:'beta',kind:'pokemon',sourceId:703,isPlayer:false,isPokemon:true,trainerId:11,pokemonId:703,
      active:true,visible:true,publicName:'Diglett',name:'Diglett',initiative:2,types:'Ground',
      hpCurrent:10,hpMax:10,willCurrent:3,willMax:3,defense:1,specialDefense:1,abilities:[],
    },
    'npc:absorb':{
      key:'npc:absorb',team:'beta',kind:'pokemon',sourceId:704,isPlayer:false,isPokemon:true,trainerId:11,pokemonId:704,
      active:true,visible:true,publicName:'Vaporeon',name:'Vaporeon',initiative:2,types:'Water',
      hpCurrent:6,hpMax:10,willCurrent:3,willMax:3,defense:1,specialDefense:1,abilities:['water-absorb'],
    },
  },
});

sql.exec(`
  INSERT INTO campaigns VALUES ('c1','Camp Clash','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@example.com','sm','Master','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'May','PG',NULL,NULL,1),
    ('c1',11,'Rival','PNG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1');
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'${baseRoster()}'),
    ('c1',11,1,'${betaRoster()}');
  INSERT INTO holders(campaign,pokemon,trainer,name) VALUES ('c1',702,11,'Venusaur'),('c1',703,11,'Diglett'),('c1',704,11,'Vaporeon');
  INSERT INTO profiles(campaign,pokemon,porygon,profile) VALUES
    ('c1',702,0,'${card(702,'Venusaur','Grass')}'),
    ('c1',703,0,'${card(703,'Diglett','Ground')}'),
    ('c1',704,0,'${card(704,'Vaporeon','Water')}');
  INSERT INTO battle_move_catalog VALUES (881,'{"id":881,"power":"2","target":"Un nemico"}');
  INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json) VALUES
    (1,'c1','Clash Hooks','active',1,'${JSON.stringify(makeState())}');
  INSERT INTO battle_memberships(campaign,battle,trainer) VALUES ('c1',1,10),('c1',1,11);
`);
sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)')
  .run(await hash(tokM),'am','1',Math.floor(Date.now()/1000)+3600);

const api=createApi();
api.route('/',battleRouter);
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async()=>new Response('ok')})}};
const ctx={waitUntil(p){return p;}};

const call=async(reqPath,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+reqPath,{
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

const resetBattle=()=>{
  sql.prepare('UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE id=1').run(JSON.stringify(makeState()));
  sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='c1' AND trainer=10").run(baseRoster());
  sql.prepare("UPDATE roster SET state=?,revision=revision+1 WHERE campaign='c1' AND trainer=11").run(betaRoster());
  // Rewinding the battle also rewinds its action ledger: the move-usage check reads
  // battle_events per round, so stale events from the previous scenario would block
  // the new scenario exactly as they would in PHP.
  sql.prepare('DELETE FROM battle_events WHERE battle=1').run();
};

// 1. Single-target Clash with Master hooks (Fire vs Grass deals 2 dmg; counter Azione deals 1 dmg; hooks apply!)
{
  const sub=await call('/battle/1','POST',{
    action:'submit',key:'p:701',kind:'move',label:'Fuococarica',targets:['npc:grass'],
    move:{name:'Fuococarica',type:'fire',category:'physical'},
    hooks:[
      {kind:'pursuit',target:'target'},
      {kind:'drain',ratio:0.5},
      {kind:'recoil',value:1},
      {kind:'stat-stage',target:'self',stat:'atk',value:1},
      {kind:'apply-condition',target:'target',condition:'burn'},
    ],
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(sub.status,200,JSON.stringify(sub.json));
  const react=await call('/battle/1','POST',{
    action:'submit',key:'npc:grass',kind:'clash',reactionTo:sub.json.pendingId,moveId:8010,
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(react.status,200,JSON.stringify(react.json));
  assert.equal((await call('/battle/1','POST',{action:'resolve',id:react.json.pendingId,decision:'confirm'})).status,200);
  const res=await call('/battle/1','POST',{action:'resolve',id:sub.json.pendingId,decision:'hit'});
  assert.equal(res.status,200,JSON.stringify(res.json));
  assert.equal(res.json.applied['npc:grass'].blocked,'clash');
  const st=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  // Venusaur took 2 clash damage + 1 immediate burn tick = 7 HP; Blaziken took 1 counter + 1 drain heal - 1 recoil = 9 HP
  assert.equal(st.participants['npc:grass'].hpCurrent,7);
  assert.equal(st.participants['p:701'].hpCurrent,9);
  assert.equal(st.pursuitMarks['npc:grass'],true);
  assert.equal(st.combatEffects['p:701'].statStages.atk,1);
  assert.ok(st.conditions['npc:grass']?.burn);
}

// 2. Clash against IMMUNE target (Electric vs Ground) with hooks -> 200, target takes 0, hooks skipped!
resetBattle();
{
  const sub=await call('/battle/1','POST',{
    action:'submit',key:'p:701',kind:'move',label:'Tuonopugno',targets:['npc:ground'],
    move:{name:'Tuonopugno',type:'electric',category:'physical'},
    hooks:[
      {kind:'pursuit',target:'target'},
      {kind:'recoil',value:2},
      {kind:'stat-stage',target:'self',stat:'atk',value:1},
    ],
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(sub.status,200);
  const react=await call('/battle/1','POST',{
    action:'submit',key:'npc:ground',kind:'clash',reactionTo:sub.json.pendingId,moveId:8010,
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(react.status,200,JSON.stringify(react.json));
  assert.equal((await call('/battle/1','POST',{action:'resolve',id:react.json.pendingId,decision:'confirm'})).status,200);
  const res=await call('/battle/1','POST',{action:'resolve',id:sub.json.pendingId,decision:'hit'});
  assert.equal(res.status,200,JSON.stringify(res.json));
  const st=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  assert.equal(st.participants['npc:ground'].hpCurrent,10);
  assert.equal(st.participants['p:701'].hpCurrent,9); // 1 counter damage only, NO recoil 2
  assert.equal(st.pursuitMarks['npc:ground'],undefined);
  assert.equal(st.combatEffects['p:701']?.statStages?.atk,undefined);
}

// 3. Clash against Water Absorb target -> heals target (+1), NO drain/recoil/pursuit/stat-stage on attacker
resetBattle();
{
  const sub=await call('/battle/1','POST',{
    action:'submit',key:'p:701',kind:'move',label:'Idropulsar',targets:['npc:absorb'],
    move:{name:'Idropulsar',type:'water',category:'special'},
    hooks:[{kind:'pursuit',target:'target'},{kind:'drain',ratio:0.5},{kind:'recoil',value:2},{kind:'stat-stage',target:'self',stat:'spa',value:1}],
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(sub.status,200);
  const react=await call('/battle/1','POST',{
    action:'submit',key:'npc:absorb',kind:'clash',reactionTo:sub.json.pendingId,moveId:8010,
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(react.status,200,JSON.stringify(react.json));
  assert.equal((await call('/battle/1','POST',{action:'resolve',id:react.json.pendingId,decision:'confirm'})).status,200);
  const res=await call('/battle/1','POST',{action:'resolve',id:sub.json.pendingId,decision:'hit'});
  assert.equal(res.status,200,JSON.stringify(res.json));
  const st=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  assert.equal(st.participants['npc:absorb'].hpCurrent,7); // healed by Water Absorb
  assert.equal(st.participants['p:701'].hpCurrent,9); // 1 counter damage only
  assert.equal(st.pursuitMarks['npc:absorb'],undefined);
  assert.equal(st.combatEffects['p:701']?.statStages?.spa,undefined);
}

// 4. Multi-target move where first target clashes and second takes normal hit -> per-target hooks on both, once-per-move once
resetBattle();
{
  const sub=await call('/battle/1','POST',{
    action:'submit',key:'p:701',kind:'move',label:'Ondacalda',targets:['npc:grass','npc:ground'],
    move:{name:'Ondacalda',type:'fire',category:'special'},
    hooks:[{kind:'pursuit',target:'target'},{kind:'recoil',value:1},{kind:'stat-stage',target:'self',stat:'spa',value:1}],
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(sub.status,200);
  const react=await call('/battle/1','POST',{
    action:'submit',key:'npc:grass',kind:'clash',reactionTo:sub.json.pendingId,moveId:8010,
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(react.status,200,JSON.stringify(react.json));
  assert.equal((await call('/battle/1','POST',{action:'resolve',id:react.json.pendingId,decision:'confirm'})).status,200);
  const res1=await call('/battle/1','POST',{action:'resolve',id:sub.json.pendingId,decision:'hit',targetKey:'npc:grass'});
  assert.equal(res1.status,200,JSON.stringify(res1.json));
  const dmg2=await call('/battle/1','POST',{
    action:'roll_damage',id:sub.json.pendingId,targetKey:'npc:ground',beforeDefense:4,defense:1,category:'special',
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(dmg2.status,200,JSON.stringify(dmg2.json));
  const res2=await call('/battle/1','POST',{action:'resolve',id:sub.json.pendingId,decision:'hit',targetKey:'npc:ground'});
  assert.equal(res2.status,200,JSON.stringify(res2.json));
  const st=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  assert.equal(st.pursuitMarks['npc:grass'],true);
  assert.equal(st.pursuitMarks['npc:ground'],true);
  assert.equal(st.combatEffects['p:701'].statStages.spa,1); // once per move, NOT +2!
  assert.equal(st.participants['p:701'].hpCurrent,8); // 1 counter + 1 recoil once
}

// 5. Infatuated attacker in Clash with hooks -> target/self hooks skipped, recoil applies from clash damage
resetBattle();
{
  const cur=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  cur.conditions['p:701']={attraction:{id:'attraction',source:'Venusaur',sourceKey:'npc:grass'}};
  sql.prepare('UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE id=1').run(JSON.stringify(cur));
  const sub=await call('/battle/1','POST',{
    action:'submit',key:'p:701',kind:'move',label:'Fuococarica',targets:['npc:grass'],
    move:{name:'Fuococarica',type:'fire',category:'physical'},
    hooks:[{kind:'pursuit',target:'target'},{kind:'recoil',value:1},{kind:'stat-stage',target:'self',stat:'atk',value:1}],
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(sub.status,200);
  const react=await call('/battle/1','POST',{
    action:'submit',key:'npc:grass',kind:'clash',reactionTo:sub.json.pendingId,moveId:8010,
    roll:{mode:'successes',pool:4,difficulty:1,successes:3,automatic:0},
  });
  assert.equal(react.status,200,JSON.stringify(react.json));
  assert.equal((await call('/battle/1','POST',{action:'resolve',id:react.json.pendingId,decision:'confirm'})).status,200);
  const res=await call('/battle/1','POST',{action:'resolve',id:sub.json.pendingId,decision:'hit'});
  assert.equal(res.status,200,JSON.stringify(res.json));
  const st=JSON.parse(sql.prepare('SELECT state_json FROM battle_encounters WHERE id=1').get().state_json);
  assert.equal(st.pursuitMarks['npc:grass'],undefined);
  assert.equal(st.combatEffects['p:701']?.statStages?.atk,undefined);
  assert.equal(st.participants['p:701'].hpCurrent,8); // 1 counter + 1 recoil
}

console.log('battle-clash-hooks.smoke: OK');
