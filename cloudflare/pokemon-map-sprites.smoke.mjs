import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {createApi} from './http.ts';
import {locationsRouter} from './locations-router.ts';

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

const env={
  DB,
  MEDIA:{async get(){return null;},async put(){},async delete(){}},
  ROOMS:{idFromName:x=>x,get:()=>({fetch:async()=>new Response('ok')})},
  ASSETS:{},
  GOOGLE_CLIENT_ID:'test'
};
const api=createApi();
api.route('/',locationsRouter);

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
  INSERT INTO species(id,dex,name,catalog,form,base,gen) VALUES
    (217,'#217','Ursaring','Ursaring',NULL,1,2),
    (25,'#025','Pikachu','Pikachu',NULL,1,1),
    (999,'#999','CustomMon','CustomMon',NULL,1,9),
    (133,'#133','Eevee','Eevee',NULL,1,1);
  INSERT INTO dex_species(species,profile) VALUES
    (217,json('{"id":217,"dexNumber":"#217","pokeapiPokemonId":217,"spriteUrl":null,"isCustom":false}')),
    (25,json('{"id":25,"dexNumber":"#025","pokeapiPokemonId":25,"spriteUrl":"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/25.png","isCustom":false}')),
    (999,json('{"id":999,"dexNumber":"#999","pokeapiPokemonId":null,"spriteUrl":null,"isCustom":true}')),
    (133,json('{"id":133,"dexNumber":"#133","pokeapiPokemonId":133,"spriteUrl":null,"isCustom":false}'));
  INSERT INTO dex_members(campaign,pokemon,profile) VALUES
    ('camp',101,json('{"speciesId":217,"dexNumber":"#217","spriteUrl":null}')),
    ('camp',102,json('{"speciesId":25,"dexNumber":"#025","spriteUrl":"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/25.png"}')),
    ('camp',103,json('{"speciesId":999,"dexNumber":"#999","spriteUrl":"https://evil.example/sprite.png"}')),
    ('camp',104,json('{"speciesId":133,"dexNumber":"#133","spriteUrl":null}'));
  INSERT INTO admin_pokemon(campaign,pokemon,card) VALUES
    ('camp',105,json('{"dbId":105,"speciesId":217,"dexNumber":"#217","spriteUrl":null}'));
  INSERT INTO holders(campaign,trainer,pokemon,name,blocked) VALUES
    ('camp',2,102, 'Pika', NULL),
    ('camp',2,104, 'Eev', NULL);
  INSERT INTO roster(campaign,trainer,revision,state) VALUES
    ('camp',2,0,json('{"trainer":{},"modules":[],"pokemon":[{"values":{"dbId":102,"isReserve":0,"species":"Pikachu"}},{"values":{"dbId":104,"isReserve":0,"species":"Eevee"}}]}'));
  INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) VALUES
    ('camp',102,0,0,json('{"speciesId":25,"spriteUrl":null}'),NULL),
    ('camp',104,0,0,json('{"speciesId":133,"spriteUrl":null}'),NULL);
  INSERT INTO location_directory(campaign,location,sort_order,master_view,player_view) VALUES
    ('camp',1,1,
      json('{"id":1,"name":"Caverna","description":"","is_published":1,"is_secret":0,"discovery_blocked":0,"default_visibility":"identified"}'),
      json('{"id":1,"name":"Caverna","description":""}'));
  INSERT INTO scene_maps(campaign,map,location,asset,data) VALUES
    ('camp',1,1,1,json('{"id":1,"location_id":1,"asset_id":1,"name":"Piano 1","width_px":1000,"height_px":800,"initial_visibility":"full","default_visible":1,"is_published":1,"is_active":1}'));
  INSERT INTO scene_player_maps VALUES ('camp',1,'map-key','image/png');
  INSERT INTO scene_portraits VALUES ('camp',2,'p2-portrait','image/png');
  INSERT INTO scene_positions VALUES ('camp',2,1,1,NULL),('camp',3,1,1,NULL);
  INSERT INTO scene_location_acl VALUES ('camp',2,1,1),('camp',3,1,1);
  INSERT INTO scene_broadcasts(campaign,location,map,revision,presentation) VALUES ('camp',1,1,1,1);
`);

const kSelf=crypto.randomUUID();
const kUrsaring=crypto.randomUUID();
const kPikachu=crypto.randomUUID();
const kHidden=crypto.randomUUID();
const kCustom=crypto.randomUUID();
const kAdminOnly=crypto.randomUUID();

sql.prepare('INSERT INTO scene_master_state(campaign,data) VALUES (?,?)').run('camp',JSON.stringify({
  revision:1,
  mode:'free',
  trainers:[{id:2,name:'Red',trainer_type:'PG'},{id:3,name:'Blue',trainer_type:'PG'}],
  pokemon:[
    {id:101,trainer_id:null,name:'Ursaring'},
    {id:102,trainer_id:2,name:'Pika'},
    {id:103,trainer_id:null,name:'CustomMon'},
    {id:104,trainer_id:2,name:'Eev'},
    {id:105,trainer_id:null,name:'Ursaring Alpha'}
  ],
  positions:[
    {id:1,public_key:kSelf,trainer_id:2,pokemon_id:null,location_id:1,map_id:1,x:0.2,y:0.2,pokemon_mode:null,default_visibility:'identified',anonymous_kind:'person',revision:1},
    {id:7,public_key:crypto.randomUUID(),trainer_id:3,pokemon_id:null,location_id:1,map_id:1,x:0.1,y:0.1,pokemon_mode:null,default_visibility:'identified',anonymous_kind:'person',revision:1},
    {id:2,public_key:kUrsaring,trainer_id:null,pokemon_id:101,location_id:1,map_id:1,x:0.5,y:0.5,pokemon_mode:'stay',default_visibility:'identified',anonymous_kind:'pokemon',revision:1},
    {id:3,public_key:kPikachu,trainer_id:null,pokemon_id:102,location_id:1,map_id:1,x:0.3,y:0.3,pokemon_mode:'follow',default_visibility:'identified',anonymous_kind:'pokemon',revision:1},
    {id:4,public_key:kHidden,trainer_id:null,pokemon_id:104,location_id:1,map_id:1,x:0.6,y:0.6,pokemon_mode:'stay',default_visibility:'unknown',anonymous_kind:'pokemon',revision:1},
    {id:5,public_key:kCustom,trainer_id:null,pokemon_id:103,location_id:1,map_id:1,x:0.7,y:0.7,pokemon_mode:'stay',default_visibility:'identified',anonymous_kind:'pokemon',revision:1},
    {id:6,public_key:kAdminOnly,trainer_id:null,pokemon_id:105,location_id:1,map_id:1,x:0.8,y:0.8,pokemon_mode:'stay',default_visibility:'identified',anonymous_kind:'pokemon',revision:1}
  ],
  areas:[],pois:[],links:[],visibility:[{viewer_trainer_id:2,map_id:1,visibility:"identified"},{viewer_trainer_id:3,map_id:1,visibility:"identified"}]
}));

for(const id of ['1','2','3']){
  sql.prepare('INSERT INTO sessions VALUES (?,?,?,unixepoch()+3600)').run(await hash(id.repeat(64)),id,'1');
}

const call=(account,route)=>api.fetch(new Request('https://example.test/api/'+route,{
  headers:{
    Authorization:'Bearer '+account.repeat(64),
    'X-Pokelar-Campaign':'camp',
    'X-Pokelar-Context-Revision':'1:1:1'
  }
}),env,{waitUntil(){}}).catch(e=>{if(e instanceof Response)return e;throw e;});

const ursaringUrl='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/217.png';
const shinyPikaUrl='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/25.png';
const eeveeUrl='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/133.png';

// 1. Master scene enriches wild, owned, and admin_pokemon entries; rejects untrusted URLs & custom species without PokeAPI sprite.
const gm=await (await call('1','admin/location-live')).json();
const byId=new Map(gm.pokemon.map(p=>[p.id,p]));
assert.equal(byId.get(101).avatarUrl,ursaringUrl);
assert.equal(byId.get(102).avatarUrl,shinyPikaUrl);
assert.equal(byId.get(103).avatarUrl,null);
assert.equal(byId.get(104).avatarUrl,eeveeUrl);
assert.equal(byId.get(105).avatarUrl,ursaringUrl);

// 2. Player physical location gets sprites ONLY for identified Pokemon markers (never unknown) and squad fallback works.
const p2=await (await call('2','locations/me')).json();
const mByKey=new Map(p2.presences.map(m=>[m.publicKey,m]));
assert.equal(mByKey.get(kUrsaring).avatarUrl,ursaringUrl);
assert.equal(mByKey.get(kPikachu).avatarUrl,shinyPikaUrl);
assert.equal(mByKey.get(kAdminOnly).avatarUrl,ursaringUrl);
assert.equal(mByKey.get(kCustom).avatarUrl,undefined);
assert.equal(mByKey.get(kHidden).visibility,'unknown');
assert.equal('avatarUrl' in mByKey.get(kHidden),false);
const sById=new Map(p2.squad.map(p=>[p.pokemonId,p]));
assert.equal(sById.get(102).avatarUrl,shinyPikaUrl);
assert.equal(sById.get(104).avatarUrl,eeveeUrl);

// 3. Silph Live broadcast attaches sprites for identified Pokemon markers and hides them for unknown markers.
const live=(await (await call('3','locations/silph-live')).json()).scene;
const lByKey=new Map(live.presences.map(m=>[m.publicKey,m]));
assert.equal(lByKey.get(kSelf).avatarUrl,'/api/locations/silph-live/avatar/'+kSelf);
assert.equal(lByKey.get(kUrsaring).avatarUrl,ursaringUrl);
assert.equal(lByKey.get(kPikachu).avatarUrl,shinyPikaUrl);
assert.equal('avatarUrl' in lByKey.get(kHidden),false);

// 4. Master location preview keeps public PokeAPI sprite URLs intact while rewriting trainer portrait paths.
const preview=await (await call('1','admin/location-preview/3')).json();
const pvByKey=new Map(preview.presences.map(m=>[m.publicKey,m]));
assert.equal(pvByKey.get(kSelf).avatarUrl,'/api/admin/location-preview/3/avatar/'+kSelf);
assert.equal(pvByKey.get(kUrsaring).avatarUrl,ursaringUrl);
assert.equal(pvByKey.get(kPikachu).avatarUrl,shinyPikaUrl);
assert.equal(pvByKey.get(kHidden).avatarUrl,undefined);

console.log('Pokemon map sprites smoke OK');