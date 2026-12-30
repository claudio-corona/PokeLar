import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {hash} from './auth.ts';
import {createApi} from './http.ts';
import {rosterRouter} from './roster-router.ts';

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
    if(query.startsWith('SELECT object_key'))return {results:sql.prepare(query).all(...this.args)};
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
      for(const item of list)out.push(await item.run());
      sql.exec('COMMIT');
      return out;
    }catch(error){
      sql.exec('ROLLBACK');
      throw error;
    }
  },
};

const objects=new Map();
const MEDIA={
  async put(key,stream){objects.set(key,Buffer.from(await new Response(stream).arrayBuffer()));},
  async get(key){return objects.has(key)?{body:objects.get(key)}:null;},
  async delete(key){objects.delete(key);},
};

const tokM='a'.repeat(64),tokP='b'.repeat(64),tokP2='c'.repeat(64),tokM2='d'.repeat(64);
sql.exec(`
  INSERT INTO campaigns(id,name,status,revision) VALUES
    ('c1','Campagna 1','active','1'),
    ('c2','Campagna 2','active','1');
  INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES
    ('am','m@x.test','sub-m','Master','standard','1',1),
    ('ap','p@x.test','sub-p','Player1','standard','1',1),
    ('ap2','p2@x.test','sub-p2','Player2','standard','1',1),
    ('am2','m2@x.test','sub-m2','Master2','standard','1',1);
  INSERT INTO trainers(campaign,id,name,trainerType,trnrCode,rank,powered) VALUES
    ('c1',10,'Red','PG',NULL,NULL,1),
    ('c1',11,'Blue','PG',NULL,NULL,1),
    ('c2',20,'Green','PG',NULL,NULL,1);
  INSERT INTO roster(campaign,trainer,state) VALUES ('c1',10,'{}');
  INSERT INTO members(campaign,account,role,trainer,revision) VALUES
    ('c1','am','master',NULL,'1'),
    ('c1','ap','trainer','10','1'),
    ('c1','ap2','trainer','11','1'),
    ('c2','am2','master',NULL,'1');
`);
const exp=Math.floor(Date.now()/1000)+3600;
for(const [tok,acc] of [[tokM,'am'],[tokP,'ap'],[tokP2,'ap2'],[tokM2,'am2']]){
  sql.prepare('INSERT INTO sessions(digest,account,revision,expires) VALUES (?,?,?,?)')
    .run(await hash(tok),acc,'1',exp);
}

const api=createApi();
api.route('/',rosterRouter);
const events=[];
const env={DB,MEDIA,ROOMS:{idFromName:v=>v,get:()=>({fetch:async(_u,init)=>{events.push(JSON.parse(init.body));return new Response('ok');}})}};
const ctx={waitUntil(p){return p;}};

const call=async(tok,campaign,path,method='GET',body)=>{
  let res;
  try{
    res=await api.fetch(new Request('https://x'+path,{
      method,
      headers:{
        authorization:'Bearer '+tok,
        'x-pokelar-campaign':campaign,
        'x-pokelar-context-revision':'1:1:1',
      },
      ...(body!==undefined?{body}:{}),
    }),env,ctx);
  }catch(error){
    if(error instanceof Response)res=error;
    else throw error;
  }
  return res;
};

const preset=url=>call(tokP,'c1','/api/trainers/me/sync','POST',JSON.stringify({screensaverUrl:url}));
assert.equal((await preset('/Silph.PNG')).status,200);
assert.equal(sql.prepare("SELECT preset FROM scene_screensaver_overrides").get().preset,'/Silph.PNG');
assert.equal((await preset('https://example.org')).status,400);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
const mkForm=(bytes,assetType='screensaver',name='bg.png',mime='image/png')=>{
  const f=new FormData();
  f.append('file',new File([bytes],name,{type:mime}));
  f.append('assetType',assetType);
  return f;
};

// 1. Master blocked (403); invalid assetType / fake magic bytes blocked (400)
assert.equal((await call(tokM,'c1','/api/player/screensaver-upload','POST',mkForm(png))).status,403);
assert.equal((await call(tokP,'c1','/api/player/screensaver-upload','POST',mkForm(png,'trainer_avatar'))).status,400);
assert.equal((await call(tokP,'c1','/api/player/screensaver-upload','POST',mkForm(Buffer.from('not-an-image')))).status,400);

// 2. Trainer uploads valid PNG screensaver
const upRes=await call(tokP,'c1','/api/player/screensaver-upload','POST',mkForm(png));
assert.equal(upRes.status,201);
const upJson=await upRes.json();
assert.equal(upJson.ok,true);
assert.equal(upJson.asset.assetType,'screensaver');
assert.equal(upJson.screensaverUrl,upJson.asset.url);
assert.match(upJson.screensaverUrl,/^\/api\/media\/screensaver\/\d+$/);
assert.equal(objects.size,1);

// 3. Owner & Master can read; other trainer & cross-campaign master get 404
const ownerGet=await call(tokP,'c1',upJson.screensaverUrl);
assert.equal(ownerGet.status,200);
assert.equal(ownerGet.headers.get('content-type'),'image/png');
assert.equal(ownerGet.headers.get('cache-control'),'private, no-store');
assert.deepEqual(Buffer.from(await ownerGet.arrayBuffer()),png);

const masterGet=await call(tokM,'c1',upJson.screensaverUrl);
assert.equal(masterGet.status,200);
assert.deepEqual(Buffer.from(await masterGet.arrayBuffer()),png);

assert.equal((await call(tokP2,'c1',upJson.screensaverUrl)).status,404);
assert.equal((await call(tokM2,'c2',upJson.screensaverUrl)).status,404);

// 4. Delete clears override and blocks serving
const delRes=await call(tokP,'c1','/api/player/screensaver','DELETE');
assert.equal(delRes.status,200);
assert.equal(objects.size,0);
assert.equal((await call(tokP,'c1',upJson.screensaverUrl)).status,404);
assert.equal((await call(tokM,'c1',upJson.screensaverUrl)).status,404);
assert.equal(sql.prepare("SELECT asset FROM scene_screensaver_overrides WHERE campaign='c1' AND trainer=10").get().asset,null);

console.log('screensaver-upload.smoke: OK');
