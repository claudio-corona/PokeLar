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
  query,
  args:[],
  bind(...args){return {...this,args};},
  async first(column){
    const row=sql.prepare(query).get(...this.args);
    return row===undefined?null:column?row[column]:row;
  },
  async all(){return {results:sql.prepare(query).all(...this.args),meta:{changes:Number(sql.prepare('SELECT changes() n').get().n)}};},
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
      const out=[];for(const item of items)out.push(await item.all());
      sql.exec('RELEASE d1_batch');
      return out;
    }catch(err){
      sql.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');
      throw err;
    }
  },
};

const tokM='e'.repeat(64);
const tokP='f'.repeat(64);
const tokH='0'.repeat(64);
const tokM2='1'.repeat(64);

sql.exec(`
  INSERT INTO campaigns VALUES ('c1','Camp 1','active','1'),('c2','Camp 2','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@example.com','sm','Master','standard','1',1),
    ('ap','p@example.com','sp','Principal','standard','1',1),
    ('ah','h@example.com','sh','Helper','standard','1',1),
    ('am2','m2@example.com','sm2','Master2','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1),
    ('c1',11,'Green','PG',NULL,NULL,1),
    ('c2',20,'Blue','PG',NULL,NULL,1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1'),
    ('c1','ap','trainer','10','1'),
    ('c1','ah','trainer','11','1'),
    ('c2','am2','master',NULL,'1');
  INSERT INTO campaign_clock(campaign,hour,revision,rate,effects) VALUES
    ('c1',24,1,1,'[]'),
    ('c2',24,1,1,'[]');
  INSERT INTO batteries(campaign,trainer,charge) VALUES ('c1',10,100),('c1',11,100),('c2',20,100);
  INSERT INTO activity_windows(campaign,day,enabled,revision) VALUES ('c1',1,1,1),('c2',1,1,1);
  INSERT INTO activity_budgets(campaign,trainer,day,enabled,budget,spent,revision) VALUES
    ('c1',10,1,1,12,0,1),
    ('c1',11,1,1,10,0,1);
  INSERT INTO location_directory(campaign,location,sort_order,master_view,player_view) VALUES
    ('c1',100,0,'{"id":100,"name":"Bosco Smeraldo","description":"Sentiero ombroso","is_published":1,"is_secret":0,"discovery_blocked":0}','{"id":100,"name":"Bosco Smeraldo"}'),
    ('c1',101,1,'{"id":101,"name":"Laboratori Antichi","description":"Settore sigillato","is_published":1,"is_secret":0,"discovery_blocked":0}','{"id":101,"name":"Laboratori Antichi"}');
  INSERT INTO scene_positions(campaign,trainer,location,revision,movement_override) VALUES
    ('c1',10,100,1,NULL),
    ('c1',11,100,1,NULL);
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[{"moduleId":"SCAN","enabled":true,"equippedSlot":1,"level":1},{"moduleId":"REPAIR","enabled":true,"equippedSlot":2,"level":1}],"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":701,"name":"Leafeon","species":"Leafeon","hpCurrent":10,"isReserve":false}}]}'),
    ('c1',11,1,'{"trainer":{"hpCurrent":10,"hpMax":10,"willCurrent":4,"willMax":4},"pokemon":[]}');
  INSERT INTO scene_trainer_roll_profiles(campaign,trainer,profile) VALUES
    ('c1',10,'{"stats":{"insight":3,"dexterity":2},"skills":{"nature":2,"science":2,"alert":1}}'),
    ('c1',11,'{"stats":{"insight":2},"skills":{"nature":1}}');
  INSERT INTO bags(campaign,trainer,token,items) VALUES
    ('c1',10,'bag-forage-v1','[]'),
    ('c1',11,'bag-forage-h1','[]');
`);

// Seed catalog items referenced by forest_collect (baccarancia/baccapesca/baccaliegia/baccafrangia/baccacastagna/baccapera/baccakaki) + rare stone
const presetItems=[
  [34,'vitalerba','Vitalerba','Erbe'],
  [40,'polvenergia','Polvenergia','Erbe'],
  [41,'radicenergia','Radicenergia','Erbe'],
  [43,'miele','Miele','Alimenti'],
  [54,'polvocura','Polvocura','Erbe'],
  [55,'baccarancia','Baccarancia','Bacche'],
  [56,'baccacedro','Baccacedro','Bacche'],
  [57,'baccaliegia','Baccaliegia','Bacche'],
  [58,'baccacastagna','Baccacastagna','Bacche'],
  [59,'baccapesca','Baccapesca','Bacche'],
  [60,'baccapera','Baccapera','Bacche'],
  [61,'baccafrangia','Baccafrangia','Bacche'],
  [62,'baccakaki','Baccakaki','Bacche'],
  [63,'baccalum','Baccalum','Bacche'],
  [76,'pietrafoglia','Pietrafoglia','Pietre evolutive'],
  [1007,'nucleo-di-cattura-standard','Nucleo di cattura standard','Materiali speciali'],
];
for(const [id,slug,name,category] of presetItems){
  sql.prepare("INSERT INTO scene_loot_catalog(item,name,category,inventory) VALUES (?,?,?,?)")
    .run(id,name,category,JSON.stringify({isStackable:true,consumable:true,maxUses:null}));
  sql.prepare("INSERT INTO activity_materials(campaign,slug,item) VALUES ('c1',?,?)").run(slug,id);
}

const exp=Math.floor(Date.now()/1000)+3600;
for(const [tok,acc] of [[tokM,'am'],[tokP,'ap'],[tokH,'ah'],[tokM2,'am2']]){
  sql.prepare("INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)").run(await hash(tok),acc,'1',exp);
}

const api=createApi();
api.route('/',activitiesRouter);
const events=[];
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async(_u,init)=>{events.push(JSON.parse(init.body));return new Response('ok');}})}};
const ctx={waitUntil(p){return p;}};

const call=async(tok,campaign,reqPath,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+reqPath,{
      method,
      headers:{
        authorization:'Bearer '+tok,
        'x-pokelar-campaign':campaign,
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

// 1. Master provisions missing proposed materials needed by forest_collect (legno, fibre-vegetali, erba-medicinale, linfa-resinosa, polline-energetico, miele-aromatico, seme-comune)
const mCf0=await call(tokM,'c1','/admin/activities/cf');
assert.equal(mCf0.status,200,JSON.stringify(mCf0.json));
const missingSlugs=['legno','fibre-vegetali','resina','ingrediente-alimentare','ingrediente-gourmet'];
const prov=await call(tokM,'c1','/admin/activities/cf/materials','PUT',{createMissing:true,slugs:missingSlugs});
assert.equal(prov.status,200,JSON.stringify(prov.json));
for(const slug of missingSlugs)assert.ok(prov.json.bindings[slug]);

// 2. Master configures location 100 for forest_collect (collection), capacity 8, enabled true
const saveRes1=await call(tokM,'c1','/admin/activities/cf/resources','PUT',{
  locationId:100,
  biome:'forest',
  capacity:8,
  activities:{collection:{profile:'forest_collect',enabledRare:[],excluded:[]}},
  enabled:true,
  restock:false,
  expectedRevision:null,
});
assert.equal(saveRes1.status,200,JSON.stringify(saveRes1.json));

// Stale expectedRevision returns 409
assert.equal((await call(tokM,'c1','/admin/activities/cf/resources','PUT',{
  locationId:100,
  biome:'forest',
  capacity:8,
  activities:{collection:{profile:'forest_collect',enabledRare:[],excluded:[]}},
  enabled:true,
  restock:false,
  expectedRevision:null,
})).status,409);

// 3. Player loads catalogue and previews solo digital foraging (with SCAN module + 2 UT)
const catP=await call(tokP,'c1','/activities/cf');
assert.equal(catP.status,200);
assert.equal(catP.json.foragingLocations.length,1);
assert.equal(catP.json.resources.locationId,100);
assert.equal(catP.json.resources.remaining,8);

const soloCmd={
  day:1,
  windowRevision:'1',
  budgetRevision:'1',
  positionRevision:1,
  mode:'digital',
  module:'SCAN',
  pushFate:false,
  locationId:100,
  activity:'collection',
  resourceRevision:'1',
  ut:2,
  target:null,
};
const prev1=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'foraging',command:soloCmd});
assert.equal(prev1.status,200,JSON.stringify(prev1.json));
// pool = insight(3) + nature(2) + SCAN(2) + timeBonus[2](1) = 8
assert.equal(prev1.json.pool,8);
assert.equal(prev1.json.costUT,2);

// REPAIR module is rejected for forest_collect
assert.equal((await call(tokP,'c1','/activities/cf/preview','POST',{
  kind:'foraging',
  command:{...soloCmd,module:'REPAIR'},
})).status,403);

// Targeted search with ut=1 fails (min_ut=2)
assert.equal((await call(tokP,'c1','/activities/cf/preview','POST',{
  kind:'foraging',
  command:{...soloCmd,ut:1,target:'legno'},
})).status,400);

// 4. Solo digital resolve + idempotent replay + receipt lookup + conflict on same key with different command
const soloKey='forage-solo-key-0001';
const res1=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',
  command:soloCmd,
  token:prev1.json.token,
  requestKey:soloKey,
});
assert.equal(res1.status,200,JSON.stringify(res1.json));
assert.equal(res1.json.costUT,2);
assert.equal(res1.json.result.remainingAfter,6);
assert.equal(res1.json.result.roll.dice.length,8);

const replay1=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',
  command:soloCmd,
  token:prev1.json.token,
  requestKey:soloKey,
});
assert.deepEqual(replay1.json,res1.json);

const fetchedReceipt=await call(tokP,'c1','/activities/cf/receipt/'+soloKey);
assert.equal(fetchedReceipt.status,200);
assert.deepEqual(fetchedReceipt.json,res1.json);

// Different command with same requestKey returns 409
assert.equal((await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',
  command:{...soloCmd,ut:1},
  token:prev1.json.token,
  requestKey:soloKey,
})).status,409);

// 5. Targeted search + pushFate + Manual Master Review with Pokémon support (Leafeon id 701)
const reviewCmd={
  day:1,
  windowRevision:'1',
  budgetRevision:'2',
  positionRevision:1,
  mode:'manual',
  module:null,
  pushFate:true,
  locationId:100,
  activity:'collection',
  resourceRevision:'2',
  ut:2,
  target:'legno',
  support:{pokemonId:701,mode:'die'},
  // pool = insight(3) + nature(2) + timeBonus[2](1) + pokemon(1) = 7 dice
  evidence:[6,5,4,2,1,3,6],
};
const reqRev=await call(tokP,'c1','/activities/cf/request-review','POST',{
  kind:'foraging',
  command:reviewCmd,
  requestKey:'forage-review-key-0001',
});
assert.equal(reqRev.status,200,JSON.stringify(reqRev.json));
assert.equal(reqRev.json.status,'pending');

// Cross-campaign master isolated
assert.equal((await call(tokM2,'c2','/admin/activities/cf/reviews')).json.reviews.length,0);
assert.equal((await call(tokM2,'c2','/admin/activities/cf/decide-review','POST',{
  id:reqRev.json.id,revision:'1',approve:true,note:'Cross',
})).status,404);

// Master approves foraging review
const mRevs=await call(tokM,'c1','/admin/activities/cf/reviews');
const fEntry=mRevs.json.reviews.find(r=>r.id===reqRev.json.id);
assert.ok(fEntry);
assert.equal(fEntry.kind,'foraging');
assert.equal(fEntry.pokemonName,'Leafeon');
assert.equal((await call(tokM,'c1','/admin/activities/cf/decide-review','POST',{
  id:reqRev.json.id,revision:'1',approve:true,note:'Leafeon autorizzato.',
})).status,200);

// Player previews approved review and resolves -> pushFate debits 1 Will, adds +1 automatic success, awards legno!
const pRevs=await call(tokP,'c1','/activities/cf/reviews');
const approvedCmd=pRevs.json.reviews.find(r=>r.id===reqRev.json.id).command;
const prevRev=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'foraging',command:approvedCmd});
assert.equal(prevRev.status,200,JSON.stringify(prevRev.json));
assert.equal(prevRev.json.pool,7);
assert.equal(prevRev.json.targetMinimum,1);

const resRevKey='forage-resolve-rev-0001';
const resRev=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',
  command:approvedCmd,
  token:prevRev.json.token,
  requestKey:resRevKey,
});
assert.equal(resRev.status,200,JSON.stringify(resRev.json));
assert.equal(resRev.json.status,'succeeded');
assert.ok(resRev.json.result.outputs.legno>=1);
assert.equal(resRev.json.result.roll.successes,5); // 4 manual hits + 1 pushFate
assert.equal(resRev.json.result.remainingAfter,4);
assert.equal(sql.prepare("SELECT state->>'$.trainer.willCurrent' w FROM roster WHERE campaign='c1' AND trainer=10").get().w,4);
assert.equal(sql.prepare("SELECT status FROM foraging_reviews WHERE id=?").get(reqRev.json.id).status,'used');

// Reusing used approval fails 409
assert.equal((await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',
  command:approvedCmd,
  token:prevRev.json.token,
  requestKey:'forage-resolve-rev-0002',
})).status,409);

// 6. Cooperative foraging (Principal=10, Helper=11 without $.modules key in roster.state)
const coopCmd={
  day:1,
  windowRevision:'1',
  budgetRevision:'3',
  positionRevision:1,
  mode:'digital',
  module:null,
  pushFate:false,
  locationId:100,
  activity:'collection',
  resourceRevision:'3',
  ut:2,
  target:null,
};
const coopPrev=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'foraging',command:coopCmd});
assert.equal(coopPrev.status,200,JSON.stringify(coopPrev.json));
const inv=await call(tokP,'c1','/activities/cf/invite','POST',{
  kind:'foraging',
  command:coopCmd,
  token:coopPrev.json.token,
  requestKey:'forage-invite-key-0001',
  helperId:11,
});
assert.equal(inv.status,200,JSON.stringify(inv.json));
assert.match(inv.json.id,/^\d+$/);

const hCollab=await call(tokH,'c1','/activities/cf/collaboration');
assert.ok(hCollab.json.proposals.some(p=>p.id===inv.json.id&&p.kind==='foraging'&&p.direction==='incoming'));
assert.equal((await call(tokH,'c1','/activities/cf/decide-invite','POST',{id:inv.json.id,accept:true})).status,200);

// Cross-campaign master isolated on /admin/activities/invites
assert.equal((await call(tokM2,'c2','/admin/activities/invites')).json.rows.length,0);
assert.ok((await call(tokM,'c1','/admin/activities/invites')).json.rows.some(r=>r.id===inv.json.id&&r.kind==='foraging'));

const execKey='forage-exec-inv-0001';
const exec=await call(tokP,'c1','/activities/cf/execute-invite','POST',{id:inv.json.id,requestKey:execKey});
assert.equal(exec.status,200,JSON.stringify(exec.json));
assert.equal(exec.json.result.helperBonus,1);
assert.equal(exec.json.result.roll.dice.length,coopPrev.json.pool+1);
assert.equal(exec.json.result.remainingAfter,2);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=10 AND day=1").get().spent,6);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=11 AND day=1").get().spent,2);
assert.equal(sql.prepare("SELECT status FROM foraging_invites WHERE id=?").get(Number(inv.json.id)).status,'used');

// Replay execute-invite -> idempotent, no extra debit
const execReplay=await call(tokP,'c1','/activities/cf/execute-invite','POST',{id:inv.json.id,requestKey:execKey});
assert.deepEqual(execReplay.json,exec.json);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=11 AND day=1").get().spent,2);

// 7. Helper acting as principal without $.modules key in roster.state!
const helperSoloCmd={
  day:1,
  windowRevision:'1',
  budgetRevision:'2',
  positionRevision:1,
  mode:'digital',
  module:null,
  pushFate:false,
  locationId:100,
  activity:'collection',
  resourceRevision:'4',
  ut:1,
  target:null,
};
const hPrev=await call(tokH,'c1','/activities/cf/preview','POST',{kind:'foraging',command:helperSoloCmd});
assert.equal(hPrev.status,200,JSON.stringify(hPrev.json));
const hRes=await call(tokH,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',
  command:helperSoloCmd,
  token:hPrev.json.token,
  requestKey:'forage-helper-solo-0001',
});
assert.equal(hRes.status,200,JSON.stringify(hRes.json));

// 8. Master invites pagination cursor with >20 crafting invites and 1 foraging invite
for(let n=1;n<=22;n++){
  sql.prepare(`INSERT INTO crafting_invites(campaign,principal,principal_account,principal_context,helper,day,cost,request_key,command,token,summary,status)
    VALUES ('c1',10,'ap','1',11,1,1,?,?,?,'{}','declined')`)
    .run('pag-craft-key-'+n,'{"recipeId":"ART-008"}','b'.repeat(64));
}
const page1=await call(tokM,'c1','/admin/activities/invites');
assert.equal(page1.status,200);
assert.ok(page1.json.nextBefore,JSON.stringify(page1.json));
const page2=await call(tokM,'c1','/admin/activities/invites/'+page1.json.nextBefore);
assert.equal(page2.status,200,JSON.stringify(page2.json));
assert.ok(page2.json.rows.some(r=>r.kind==='crafting'));


// 9. Reserve string ("true") Pokémon is excluded from foragingSupport
sql.prepare("UPDATE roster SET state=? WHERE campaign='c1' AND trainer=10").run(JSON.stringify({
  modules:[],
  trainer:{hpCurrent:10,hpMax:10,willCurrent:4,willMax:5},
  pokemon:[{values:{dbId:702,name:'Flareon',species:'Flareon',hpCurrent:10,isReserve:'true'}}],
}));
assert.equal((await call(tokP,'c1','/activities/cf/request-review','POST',{
  kind:'foraging',
  command:{...reviewCmd,budgetRevision:'4',resourceRevision:'5',support:{pokemonId:702,mode:'die'},evidence:[6,5,4,3,2,1,6]},
  requestKey:'forage-review-reserve-0001',
})).status,409);

// 10. Foraging resource depleted (remaining=2 -> use 2 -> remaining=0 -> next fails 409 -> Master restock -> works)
const depCmd={
  day:1,windowRevision:'1',budgetRevision:'4',positionRevision:1,mode:'digital',module:null,
  pushFate:false,locationId:100,activity:'collection',resourceRevision:'5',ut:1,target:null,
};
const depPrev=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'foraging',command:depCmd});
assert.equal(depPrev.status,200,JSON.stringify(depPrev.json));
const depRes=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'foraging',command:depCmd,token:depPrev.json.token,requestKey:'forage-deplete-key-0001',
});
assert.equal(depRes.status,200);
assert.equal(depRes.json.result.remainingAfter,0);
assert.equal((await call(tokP,'c1','/activities/cf/preview','POST',{
  kind:'foraging',command:{...depCmd,budgetRevision:'5',resourceRevision:'6',ut:1},
})).status,409);

const restockRes=await call(tokM,'c1','/admin/activities/cf/resources','PUT',{
  locationId:100,biome:'forest',capacity:8,
  activities:{collection:{profile:'forest_collect',enabledRare:[],excluded:[]}},
  enabled:true,restock:true,expectedRevision:'6',
});
assert.equal(restockRes.status,200,JSON.stringify(restockRes.json));
assert.equal(sql.prepare("SELECT remaining FROM activity_resources WHERE campaign='c1' AND location=100").get().remaining,8);

// 11. Cooperative foraging history + cooperative crafting history (visible to both helper without wp & master with total costUT)
const pHist=await call(tokP,'c1','/activities/history');
const hHist=await call(tokH,'c1','/activities/history');
const mHist=await call(tokM,'c1','/admin/activities/history');
assert.equal(pHist.status,200);
assert.equal(hHist.status,200);
assert.equal(mHist.status,200);
const hCoopForage=hHist.json.rows.find(r=>r.kind==='foraging'&&r.participants.some(p=>p.role==='helper'));
assert.ok(hCoopForage);
assert.equal(hCoopForage.wp,undefined);
assert.equal(hCoopForage.costUT,2);
const mCoopForage=mHist.json.rows.find(r=>r.kind==='foraging'&&r.participants.length===2);
assert.ok(mCoopForage);
assert.equal(mCoopForage.costUT,4);

// Seed a used cooperative crafting receipt + invite + history index and verify helper & master views in /activities/history
sql.exec(`
  INSERT INTO crafting_receipts(campaign,trainer,account,request_key,id,fingerprint,receipt)
    VALUES ('c1',10,'ap','coop-craft-hist-key','cr-coop-1','fp1','{"id":"cr-coop-1","kind":"crafting","day":1,"status":"succeeded","costUT":3,"result":{"roll":{"will":{"spent":1}}}}');
  INSERT INTO crafting_invites(campaign,principal,principal_account,principal_context,helper,day,cost,request_key,command,token,summary,status,receipt_id)
    VALUES ('c1',10,'ap','1',11,1,3,'coop-craft-inv-hist','{}','${'a'.repeat(64)}','{}','used','cr-coop-1');
`);
const hCraftHist=await call(tokH,'c1','/activities/history');
const hCoopCraft=hCraftHist.json.rows.find(r=>r.kind==='crafting');
assert.ok(hCoopCraft,JSON.stringify(hCraftHist.json));
assert.equal(hCoopCraft.wp,undefined);
assert.equal(hCoopCraft.costUT,3);
assert.deepEqual(hCoopCraft.participants.map(p=>p.role),['helper']);
const mCraftHist=await call(tokM,'c1','/admin/activities/history');
const mCoopCraft=mCraftHist.json.rows.find(r=>r.kind==='crafting');
assert.ok(mCoopCraft);
assert.equal(mCoopCraft.costUT,6);
assert.equal(mCoopCraft.wp.spent,1);
assert.equal(mCoopCraft.participants.length,2);

console.log('foraging-flow.smoke: OK');
