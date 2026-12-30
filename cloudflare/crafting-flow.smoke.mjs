import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import {hash} from './auth.ts';
import {activitiesRouter} from './activities-router.ts';
import {createApi} from './http.ts';

const sql=new DatabaseSync(':memory:');
migrate(sql);

const DB={
  prepare(text){
    const query=sql.prepare(text);
    let params=[];
    return {
      bind(...args){params=args;return this;},
      run(){const r=query.run(...params);return {...r,meta:{changes:Number(r.changes)}};},
      first(col){const row=query.get(...params);return (col?row?.[col]:row)??null;},
      all(){return {results:query.all(...params),meta:{changes:Number(sql.prepare('SELECT changes() n').get().n)}};},
    };
  },
  batch(items){
    sql.exec('SAVEPOINT d1_batch');
    try{
      const out=items.map(item=>item.all());
      sql.exec('RELEASE d1_batch');
      return out;
    }catch(err){
      sql.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');
      throw err;
    }
  },
};

const tokM='a'.repeat(64);
const tokP='b'.repeat(64);
const tokH='c'.repeat(64);
const tokM2='d'.repeat(64);

// Seed campaign, accounts, trainers, stations, inventory, support pokemon, and cross-campaign master.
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
    ('c1',11,1,1,8,0,1);
  INSERT INTO location_directory(campaign,location,sort_order,master_view,player_view) VALUES
    ('c1',100,0,'{"id":100,"name":"Laboratorio","is_published":1,"is_secret":0,"discovery_blocked":0}','{"id":100,"name":"Laboratorio"}');
  INSERT INTO scene_master_state(campaign,data) VALUES
    ('c1','{"revision":1,"mode":"free","locations":[{"id":100,"name":"Laboratorio"}],"pois":[{"id":501,"name":"Banco Artigianato","location_id":100,"default_visible":1},{"id":502,"name":"Banco Ball","location_id":100,"default_visible":1},{"id":503,"name":"Cucina","location_id":100,"default_visible":1}],"links":[],"positions":[{"trainer_id":10,"location_id":100,"revision":1,"pokemon_id":null,"x":1,"y":1,"visibility":"identified"},{"trainer_id":11,"location_id":100,"revision":1,"pokemon_id":null,"x":2,"y":1,"visibility":"identified"}],"visibility":[],"entities":[]}');
  INSERT INTO scene_positions(campaign,trainer,location,revision,movement_override) VALUES
    ('c1',10,100,1,NULL),
    ('c1',11,100,1,NULL);
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('c1',10,1,'{"modules":[],"trainer":{"willCurrent":5,"willMax":5},"pokemon":[{"values":{"dbId":701,"name":"Glaceon","species":"Glaceon","hpCurrent":10,"isReserve":0}}]}'),
    ('c1',11,1,'{"modules":[],"trainer":{"willCurrent":5,"willMax":5},"pokemon":[]}');
  INSERT INTO scene_trainer_roll_profiles(campaign,trainer,profile) VALUES
    ('c1',10,'{"stats":{"dexterity":3,"strength":2,"insight":2},"socialStats":{"clever":2},"skills":{"crafts":2,"science":2,"cooking":2}}'),
    ('c1',11,'{"stats":{"dexterity":2},"skills":{"crafts":1}}');
  INSERT INTO rules(campaign,settings) VALUES
    ('c1','{"defenseMode":"separate","ranks":[{},{"name":"Rookie","attributes":2,"social":2,"skills":10,"skillCap":2}]}');
  INSERT INTO scene_entity_models(campaign,entity,record) VALUES
    ('c1',1,'{"id":1,"category":"machine","revision":1,"config":{"name":"Banco Artigianato"},"initialState":{"integrity":"intact","power":"on","alarm":"off"}}'),
    ('c1',2,'{"id":2,"category":"machine","revision":1,"config":{"name":"Banco Ball"},"initialState":{"integrity":"intact","power":"on","alarm":"off"}}'),
    ('c1',3,'{"id":3,"category":"machine","revision":1,"config":{"name":"Cucina"},"initialState":{"integrity":"intact","power":"on","alarm":"off"}}');
  INSERT INTO scene_entity_instances(campaign,entity,record) VALUES
    ('c1',1,'{"id":1,"model_id":1,"poi_id":501,"category":"machine","revision":1,"config":{"name":"Banco Artigianato","interactions":[]},"initialState":{"integrity":"intact","power":"on","alarm":"off"},"state":{"integrity":"intact","power":"on","alarm":"off"}}'),
    ('c1',2,'{"id":2,"model_id":2,"poi_id":502,"category":"machine","revision":1,"config":{"name":"Banco Ball","interactions":[]},"initialState":{"integrity":"intact","power":"on","alarm":"off"},"state":{"integrity":"intact","power":"on","alarm":"off"}}'),
    ('c1',3,'{"id":3,"model_id":3,"poi_id":503,"category":"machine","revision":1,"config":{"name":"Cucina","interactions":[]},"initialState":{"integrity":"intact","power":"on","alarm":"off"},"state":{"integrity":"intact","power":"on","alarm":"off"}}');
  INSERT INTO crafting_stations(campaign,entity,specialization,level,capabilities,enabled,revision) VALUES
    ('c1',1,'crafts',2,'[]',1,1),
    ('c1',2,'balls',1,'[]',1,1),
    ('c1',3,'cooking',2,'[]',1,1);
`);

// Seed catalog items + mappings for ART-008, BAL-001, and CUC-011
const items=[
  [1001,'tessuto','Tessuto','Materiali industriali'],
  [1002,'fibre-vegetali','Fibre vegetali','Materiali organici'],
  [1003,'metallo','Metallo','Materiali minerali'],
  [1004,'sella','Sella','Viaggio e trasporto'],
  [1005,'materiale-sintetico','Materiale sintetico','Materiali industriali'],
  [1006,'componenti-elettronici','Componenti elettronici','Materiali industriali'],
  [1007,'nucleo-di-cattura-standard','Nucleo di cattura standard','Materiali speciali'],
  [1008,'poke-ball','Poké Ball','Poké Ball'],
  [1009,'latte-momu','Latte Momu','Bevande energetiche'],
  [1010,'ingrediente-gourmet','Ingrediente gourmet','Ingredienti'],
  [1011,'cono-gelato','Cono Gelato','Dolci'],
];
for(const [id,slug,name,category] of items){
  sql.prepare("INSERT INTO scene_loot_catalog(item,name,category,inventory) VALUES (?,?,?,?)")
    .run(id,name,category,JSON.stringify({isStackable:true,consumable:true,maxUses:null}));
  sql.prepare("INSERT INTO crafting_item_refs(item,slug,description,image_url) VALUES (?,?,?,?)").run(id,slug,'',null);
  sql.prepare("INSERT INTO activity_materials(campaign,slug,item) VALUES ('c1',?,?)").run(slug,id);
}
const bagItem=(dbId,itemId,name,quantity)=>({
  dbId,itemId,name,quantity,availableQuantity:quantity,equippedTo:[],units:[],usedCount:0,maxUses:null,
  isStackable:true,consumable:true,section:'BORSA',slotIndex:dbId,cellLocation:'DB #'+dbId,
});
const bagItems=[
  bagItem(1,1001,'Tessuto',10),
  bagItem(2,1002,'Fibre vegetali',10),
  bagItem(3,1003,'Metallo',10),
  bagItem(4,1005,'Materiale sintetico',5),
  bagItem(5,1006,'Componenti elettronici',5),
  bagItem(6,1007,'Nucleo di cattura standard',5),
  bagItem(7,1009,'Latte Momu',5),
  bagItem(8,1010,'Ingrediente gourmet',5),
];
sql.prepare("INSERT INTO bags(campaign,trainer,token,items) VALUES ('c1',10,'bag-v1',?)").run(JSON.stringify(bagItems));

const exp=Math.floor(Date.now()/1000)+3600;
for(const [tok,acc] of [[tokM,'am'],[tokP,'ap'],[tokH,'ah'],[tokM2,'am2']]){
  sql.prepare("INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)").run(await hash(tok),acc,'1',exp);
}

const api=createApi();
api.route('/',activitiesRouter);
const events=[];
const env={DB,ROOMS:{idFromName:v=>v,get:()=>({fetch:async(_u,init)=>{events.push(JSON.parse(init.body));return new Response('ok');}})}};
const ctx={waitUntil(p){return p;}};

const call=async(tok,campaign,path,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x/api'+path,{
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

// 1. Catalogue must expose readOnly:false (no migration banner!)
const cat=await call(tokP,'c1','/activities/cf');
assert.equal(cat.status,200);
assert.equal(cat.json.readOnly,false);
assert.equal(cat.json.foragingDigital,undefined);
assert.equal(cat.json.craftingDigital,undefined);
assert.ok(cat.json.recipes.some(r=>r.id==='BAL-001'&&r.masterReview));
assert.ok(cat.json.recipes.some(r=>r.id==='CUC-011'));

// 2. Direct preview/resolve on Poké Ball (masterReview) is forbidden without approval
const ballStation={kind:'entity',id:2,revision:'1',entityRevision:'1'};
const ballCmd={
  recipeId:'BAL-001',
  day:1,
  windowRevision:'1',
  budgetRevision:'1',
  positionRevision:1,
  mode:'digital',
  module:null,
  pushFate:false,
  station:ballStation,
};
assert.equal((await call(tokP,'c1','/activities/cf/preview','POST',{kind:'crafting',command:ballCmd})).status,403);

// 3. Request review for BAL-001 with support die + manual dice evidence
const ballReviewCmd={
  ...ballCmd,
  mode:'manual',
  support:{pokemonId:701,mode:'die'},
  evidence:[6,5,6,4,1,2], // pool = dex 3 + science/crafts? Let's verify exact pool from preview response!
};
const reqRev1=await call(tokP,'c1','/activities/cf/request-review','POST',{
  kind:'crafting',
  command:ballReviewCmd,
  requestKey:'craft-review-key-0001',
});
assert.equal(reqRev1.status,200,JSON.stringify(reqRev1.json));
assert.equal(reqRev1.json.status,'pending');

// Trainer cannot decide review
assert.equal((await call(tokP,'c1','/admin/activities/cf/decide-review','POST',{
  id:reqRev1.json.id,revision:'1',approve:true,note:'Hack',
})).status,403);

// Cross-campaign master cannot see or decide review
const m2Reviews=await call(tokM2,'c2','/admin/activities/cf/reviews');
assert.equal(m2Reviews.json.reviews.length,0);
assert.equal((await call(tokM2,'c2','/admin/activities/cf/decide-review','POST',{
  id:reqRev1.json.id,revision:'1',approve:true,note:'Cross',
})).status,404);

// Master lists & approves review
const mReviews=await call(tokM,'c1','/admin/activities/cf/reviews');
assert.equal(mReviews.status,200);
const ballEntry=mReviews.json.reviews.find(r=>r.id===reqRev1.json.id);
assert.ok(ballEntry);
assert.equal(ballEntry.kind,'crafting');
assert.equal(ballEntry.summary.support.bonusDice,1);
assert.equal(ballEntry.summary.pokemonName,'Glaceon');

const dec1=await call(tokM,'c1','/admin/activities/cf/decide-review','POST',{
  id:reqRev1.json.id,revision:'1',approve:true,note:'Approvata con Glaceon.',
});
assert.equal(dec1.status,200);
assert.equal(dec1.json.status,'approved');

// Player previews approved crafting review
const pReviews=await call(tokP,'c1','/activities/cf/reviews');
const approvedCmd=pReviews.json.reviews.find(r=>r.id===reqRev1.json.id).command;
assert.equal(approvedCmd.approvalId,reqRev1.json.id);

const ballPrev=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'crafting',command:approvedCmd});
assert.equal(ballPrev.status,200,JSON.stringify(ballPrev.json));
assert.equal(ballPrev.json.breakdown.pokemonBonus,1);
assert.equal(ballPrev.json.costUT,1);

// Player resolves approved crafting review -> consumes approval, records manual dice, creates Poké Ball
const ballResKey='craft-resolve-ball-0001';
const ballRes=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'crafting',
  command:approvedCmd,
  token:ballPrev.json.token,
  requestKey:ballResKey,
});
assert.equal(ballRes.status,200,JSON.stringify(ballRes.json));
assert.equal(ballRes.json.status,'succeeded');
assert.equal(ballRes.json.result.roll.mode,'manual');
assert.deepEqual(ballRes.json.result.roll.dice,[6,5,6,4,1,2]);
assert.equal(ballRes.json.result.outputs['poke-ball'],1);
assert.equal(sql.prepare("SELECT status,receipt_id FROM crafting_reviews WHERE id=?").get(reqRev1.json.id).status,'used');
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=10 AND day=1").get().spent,1);

// Idempotent replay works, reusing approval on a NEW key fails
const ballReplay=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'crafting',command:approvedCmd,token:ballPrev.json.token,requestKey:ballResKey,
});
assert.deepEqual(ballReplay.json,ballRes.json);
assert.equal((await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'crafting',command:approvedCmd,token:ballPrev.json.token,requestKey:'craft-resolve-ball-0002',
})).status,409);

// 4. CUC-011 cooling substitution via Pokémon support (allowed ONLY for CUC-011)
const cucStation={kind:'entity',id:3,revision:'1',entityRevision:'1'};
const badSubCmd={
  recipeId:'ART-008',day:1,windowRevision:'1',budgetRevision:'2',positionRevision:1,
  mode:'digital',module:null,pushFate:false,station:{kind:'entity',id:1,revision:'1',entityRevision:'1'},
  support:{pokemonId:701,mode:'requirement',requirementKey:'cooling'},
};
assert.equal((await call(tokP,'c1','/activities/cf/request-review','POST',{
  kind:'crafting',command:badSubCmd,requestKey:'craft-bad-sub-key-0001',
})).status,403);

const cucCmd={
  recipeId:'CUC-011',day:1,windowRevision:'1',budgetRevision:'2',positionRevision:1,
  mode:'successes',module:null,pushFate:false,station:cucStation,
  support:{pokemonId:701,mode:'requirement',requirementKey:'cooling'},
  evidence:2,
};
const cucReq=await call(tokP,'c1','/activities/cf/request-review','POST',{
  kind:'crafting',command:cucCmd,requestKey:'craft-cuc011-key-0001',
});
assert.equal(cucReq.status,200,JSON.stringify(cucReq.json));
assert.equal((await call(tokM,'c1','/admin/activities/cf/decide-review','POST',{
  id:cucReq.json.id,revision:'1',approve:true,note:'Glaceon fornisce raffreddamento.',
})).status,200);
const cucApproved=(await call(tokP,'c1','/activities/cf/reviews')).json.reviews.find(r=>r.id===cucReq.json.id).command;
const cucPrev=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'crafting',command:cucApproved});
assert.equal(cucPrev.status,200,JSON.stringify(cucPrev.json));
assert.equal(cucPrev.json.breakdown.pokemonBonus,0);
const cucRes=await call(tokP,'c1','/activities/cf/resolve','POST',{
  kind:'crafting',command:cucApproved,token:cucPrev.json.token,requestKey:'craft-cuc011-res-0001',
});
assert.equal(cucRes.status,200,JSON.stringify(cucRes.json));
assert.equal(cucRes.json.status,'succeeded');
assert.equal(cucRes.json.result.roll.mode,'successes');
assert.equal(cucRes.json.result.roll.dice,null);
assert.equal(cucRes.json.result.outputs['cono-gelato'],1);

// 5. Cooperative crafting invite (+1 dado, debits BOTH principal and helper)
const artCmd={
  recipeId:'ART-008',day:1,windowRevision:'1',budgetRevision:'3',positionRevision:1,
  mode:'digital',module:null,pushFate:false,station:{kind:'entity',id:1,revision:'1',entityRevision:'1'},
};
const artPrev=await call(tokP,'c1','/activities/cf/preview','POST',{kind:'crafting',command:artCmd});
assert.equal(artPrev.status,200,JSON.stringify(artPrev.json));
const inv=await call(tokP,'c1','/activities/cf/invite','POST',{
  kind:'crafting',command:artCmd,token:artPrev.json.token,requestKey:'craft-invite-key-0001',helperId:11,
});
assert.equal(inv.status,200,JSON.stringify(inv.json));
assert.match(inv.json.id,/^c:\d+$/);
assert.equal(inv.json.status,'pending');

// Helper sees invite in collaboration list & accepts
const hCollab=await call(tokH,'c1','/activities/cf/collaboration');
assert.ok(hCollab.json.proposals.some(p=>p.id===inv.json.id&&p.kind==='crafting'&&p.direction==='incoming'));
const acc=await call(tokH,'c1','/activities/cf/decide-invite','POST',{id:inv.json.id,accept:true});
assert.equal(acc.status,200);
assert.equal(acc.json.status,'accepted');

// Cross-campaign master cannot see crafting invites
assert.equal((await call(tokM2,'c2','/admin/activities/invites')).json.rows.length,0);
assert.ok((await call(tokM,'c1','/admin/activities/invites')).json.rows.some(r=>r.id===inv.json.id&&r.kind==='crafting'));

// Principal executes accepted crafting invite -> pool+1 dice, BOTH budgets debited by 2 UT!
const execKey='craft-exec-inv-key-0001';
const exec=await call(tokP,'c1','/activities/cf/execute-invite','POST',{id:inv.json.id,requestKey:execKey});
assert.equal(exec.status,200,JSON.stringify(exec.json));
assert.equal(exec.json.result.helperBonus,1);
assert.equal(exec.json.result.roll.dice.length,artPrev.json.pool+1);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=10 AND day=1").get().spent,4);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=11 AND day=1").get().spent,2);
assert.equal(sql.prepare("SELECT status FROM crafting_invites WHERE id=1").get().status,'used');

// Replay execute-invite -> idempotent, zero extra debit
const execReplay=await call(tokP,'c1','/activities/cf/execute-invite','POST',{id:inv.json.id,requestKey:execKey});
assert.deepEqual(execReplay.json,exec.json);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=10 AND day=1").get().spent,4);
assert.equal(sql.prepare("SELECT spent FROM activity_budgets WHERE campaign='c1' AND trainer=11 AND day=1").get().spent,2);

console.log('crafting-flow.smoke: OK');
