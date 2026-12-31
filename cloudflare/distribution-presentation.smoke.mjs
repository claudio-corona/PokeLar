import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {createApi} from './http.ts';
import {entitiesRouter} from './entities-router.ts';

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
    return {meta:{changes:result.changes,last_row_id:Number(result.lastInsertRowid)}};
  }
});

const DB={
  prepare:stmt,
  async batch(statements){
    sql.exec('BEGIN');
    try{
      const out=[];
      for(const s of statements)out.push(await s.run());
      sql.exec('COMMIT');
      return out;
    }catch(error){
      sql.exec('ROLLBACK');
      throw error;
    }
  }
};

const objects=new Map();
const MEDIA={
  async get(key){
    const value=objects.get(key);
    if(!value)return null;
    return {async json(){return JSON.parse(value);}};
  },
  async put(key,value){objects.set(key,String(value));},
  async delete(key){objects.delete(key);}
};

const env={
  DB,
  MEDIA,
  ROOMS:{idFromName:x=>x,get:()=>({fetch:async()=>new Response('ok')})},
  ASSETS:{},
  GOOGLE_CLIENT_ID:'test'
};
const api=createApi();
api.route('/',entitiesRouter);

sql.exec(`
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('1','gm@test','1','Master','standard','1',1),
    ('2','p2@test','2','Red','standard','1',1),
    ('3','p3@test','3','Blue','standard','1',1);
  INSERT INTO campaigns(id,name,status,revision) VALUES ('camp','Camp','active','1');
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('camp',2,'Red','PG','TR-002','Rookie',1),
    ('camp',3,'Blue','PG','TR-003','Rookie',1);
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('camp','1','master',NULL,'1'),
    ('camp','2','trainer','2','1'),
    ('camp','3','trainer','3','1');
  INSERT INTO location_directory(campaign,location,sort_order,master_view,player_view) VALUES
    ('camp',1,1,
      json('{"id":1,"name":"Mensa","description":"","is_published":1,"is_secret":0,"discovery_blocked":0,"default_visibility":"identified"}'),
      json('{"id":1,"name":"Mensa","description":""}'));
  INSERT INTO scene_positions VALUES ('camp',2,1,1,NULL),('camp',3,1,1,NULL);
  INSERT INTO scene_location_acl VALUES ('camp',2,1,1),('camp',3,1,1);
  INSERT INTO scene_loot_catalog(item,name,category,inventory) VALUES
    (1,'Alola al Cocco','Alimenti',json('{"isStackable":true,"consumable":true,"maxUses":null}')),
    (2,'Arcana Tauros','Alimenti',json('{"isStackable":true,"consumable":true,"maxUses":null}')),
    (3,'Piatto Unsafe','Alimenti',json('{"isStackable":true,"consumable":true,"maxUses":null}')),
    (4,'Senza Meta','Alimenti',json('{"isStackable":true,"consumable":true,"maxUses":null}'));
  INSERT INTO catalog_metadata(kind,id,record) VALUES
    ('items',1,json('{"dbId":1,"id":"alola-al-cocco","name":"Alola al Cocco","category":"Alimenti","description":"Piatto tropicale","effect":"+1 Felicità","imageUrl":"/api/media/item/555"}')),
    ('items',2,json('{"dbId":2,"id":"arcana-tauros","name":"Arcana Tauros","category":"Alimenti","description":"Specialità della casa","effect":"Recupera energia","imageUrl":null}')),
    ('items',3,json('{"dbId":3,"id":"piatto-unsafe","name":"Piatto Unsafe","category":"Alimenti","description":"Test","effect":"Test","imageUrl":"javascript:alert(1)"}'));
  INSERT INTO scene_master_state(campaign,data) VALUES ('camp','{"revision":1,"positions":[],"pois":[],"visibility":[],"areas":[],"links":[]}');
  INSERT INTO scene_entity_models(campaign,entity,record) VALUES
    ('camp',1,json('{"id":1,"name":"Distributore","category":"distribution","initialState":{"power":"on","access":"free","integrity":"ok"}}'));

  INSERT INTO bags(campaign,trainer,items,token) VALUES
    ('camp',2,json('[{"id":"db-inv-200","dbId":200,"itemId":2,"name":"Arcana Tauros","section":"BORSA","slotIndex":1,"quantity":1,"availableQuantity":1,"equippedTo":[],"units":[],"usedCount":0,"maxUses":null,"isStackable":true}]'),'tok2'),
    ('camp',3,'[]','tok3');
  INSERT INTO resources VALUES ('camp','2','1:1:1','/master/bootstrap','boot-p2','application/json');
`);

sql.prepare('UPDATE scene_master_state SET data=? WHERE campaign=?').run(JSON.stringify({
  revision:1,
  positions:[
    {id:1,public_key:crypto.randomUUID(),trainer_id:2,location_id:1,map_id:null,x:null,y:null,revision:1},
    {id:2,public_key:crypto.randomUUID(),trainer_id:3,location_id:1,map_id:null,x:null,y:null,revision:1}
  ],
  pois:[{id:1,location_id:1,map_id:null,name:'Distributore Cibo',default_visible:1}],
  visibility:[],areas:[],links:[]
}),'camp');
sql.prepare(`INSERT INTO scene_entity_instances(campaign,entity,record) VALUES (?,?,json(?))`).run(
  'camp',10,JSON.stringify({id:10,poi_id:1,category:'distribution',revision:1,state:{power:'on',access:'free',integrity:'ok'},config:{}})
);

sql.exec(`
  INSERT INTO scene_distribution_stations(campaign,entity_id,legacy_source,revision,operations_json,accept_unlisted) VALUES
    ('camp',10,NULL,1,json('{"withdraw":"free","deposit":"free","purchase":"disabled","sell":"disabled"}'),1);
  INSERT INTO scene_distribution_stock(id,campaign,entity_id,item_id,legacy_source,stock_qty,available,buy_price,sell_price,delivery,revision) VALUES
    (101,'camp',10,1,NULL,3,1,NULL,NULL,'bag',0),
    (102,'camp',10,2,NULL,3,1,NULL,NULL,'bag',0),
    (103,'camp',10,3,NULL,3,1,NULL,NULL,'bag',0),
    (104,'camp',10,4,NULL,3,1,NULL,NULL,'bag',0);
`);
objects.set('boot-p2',JSON.stringify({
  encyclopedias:{items:[
    {dbId:2,id:'arcana-tauros',imageUrl:'/api/media/asset/702'},
    {dbId:3,id:'other-slug',imageUrl:'/api/media/asset/703'}
  ]}
}));

for(const id of ['2','3']){
  sql.prepare('INSERT INTO sessions VALUES (?,?,?,unixepoch()+3600)').run(await hash(id.repeat(64)),id,'1');
}

const call=(account,body)=>api.fetch(new Request('https://example.test/api/distribution',{
  method:'POST',
  headers:{
    Authorization:'Bearer '+account.repeat(64),
    'X-Pokelar-Campaign':'camp',
    'X-Pokelar-Context-Revision':'1:1:1',
    'content-type':'application/json'
  },
  body:JSON.stringify({stationId:10,...body})
}),env,{waitUntil(){}}).catch(e=>{if(e instanceof Response)return e;throw e;});

// 1. Player 2 catalog gets R2 item icon, legacy exact-context asset icon, description, effect; unsafe URL & wrong-slug legacy icon omitted.
const cat2=await (await call('2',{action:'catalog'})).json();
const iById=new Map(cat2.items.map(i=>[i.itemId,i]));
assert.equal(iById.get(1).imageUrl,'/api/media/item/555');
assert.equal(iById.get(1).description,'Piatto tropicale');
assert.equal(iById.get(1).effect,'+1 Felicità');
assert.equal(iById.get(2).imageUrl,'/api/media/asset/702');
assert.equal(iById.get(2).description,'Specialità della casa');
assert.equal(iById.get(3).imageUrl,undefined);
assert.equal(iById.get(4).name,'Senza Meta');
assert.equal(iById.get(4).imageUrl,undefined);

// 2. Player 3 (no exact /master/bootstrap grant) still gets shared /api/media/item icon but NOT Player 2's legacy /api/media/asset icon.
const cat3=await (await call('3',{action:'catalog'})).json();
const i3ById=new Map(cat3.items.map(i=>[i.itemId,i]));
assert.equal(i3ById.get(1).imageUrl,'/api/media/item/555');
assert.equal(i3ById.get(2).imageUrl,undefined);

// 3. Owned view returns presentation fields including exact-context legacy icon.
const owned2=await (await call('2',{action:'owned'})).json();
assert.equal(owned2.owned[0].imageUrl,'/api/media/asset/702');
assert.equal(owned2.owned[0].description,'Specialità della casa');
assert.equal(owned2.owned[0].effect,'Recupera energia');
assert.equal(owned2.owned[0].category,'Alimenti');

// 4. Withdrawing item 1 copies description and safe imageUrl into the player's bag.
const wd=await (await call('2',{
  action:'submit',operation:'withdraw',rowId:101,delivery:'bag',quantity:1,expectedUnitPrice:0,requestKey:crypto.randomUUID()
})).json();
assert.equal(wd.status,'applied');
const bagItems=JSON.parse(sql.prepare("SELECT items FROM bags WHERE campaign='camp' AND trainer=2").get().items);
const added=bagItems.find(i=>i.itemId===1);
assert.equal(added.description,'Piatto tropicale');
assert.equal(added.imageUrl,'/api/media/item/555');

console.log('Distribution presentation smoke OK');