import {Hono,type Context} from 'hono';
import {headers,ok,type ApiEnv} from './http.ts';
import {fail,membershipSQL} from './auth.ts';
import {sceneChanged} from './sync.ts';
import {playerLocation,pokemonVisuals,type MovementState} from './locations.ts';
import {validateVttMap,TerrainType,WallType,PropType,type VttMapDocument} from '../src/studio/vtt/schema.ts';
import {computeVisibility,isCellBlockedForMovement} from '../src/studio/vtt/livingWorld.ts';

export const studioRouter=new Hono<ApiEnv>();
type Point={x:number;y:number};
type Pose=Point&{rotation:number;at:number;hidden:boolean};
type Row={map_revision:number;document:string;revision:number;published:number;actors:string;data:string;library:number};
const guard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role=? AND trainerId IS ? AND status='active' AND revision=?)`;

async function context(c:Context<ApiEnv>){
  const m=c.get('member'),db=c.env.DB,scope=m.campaignId,id=Number(c.req.param('id')),master=m.role==='master';
  if(!Number.isSafeInteger(id)||id<1)fail(400,'INVALID_LOCATION');
  const row=await db.prepare(`SELECT s.document,s.map_revision,s.revision,s.actors,s.published,a.data,coalesce(l.revision,0) library
    FROM location_directory d JOIN scene_master_state a USING(campaign)
    LEFT JOIN studio_maps s USING(campaign,location) LEFT JOIN studio_libraries l USING(campaign)
    WHERE d.campaign=? AND d.location=?`).bind(scope,id).first<Row>();
  if(!row||(!master&&!row.published))fail(404,'STUDIO_PRIVATE','Mappa non condivisa.');
  const view=master?null:await playerLocation(db,m,new Request(c.req.url));
  if(!master&&(!view?.studio||view.suspended||view.current?.locationId!==id||!view.location))fail(403,'STUDIO_PRIVATE');
  const scene:MovementState=JSON.parse(row.data);
  const credentials=[scope,c.get('session').account.id,m.role,m.trainerId,m.revision];
  return {master,db,scope,id,row,scene,view,credentials,m};
}

function checked(raw:unknown){
  let map;
  try{map=validateVttMap(raw)}catch{fail(400,'INVALID_MAP')}
  if(!map)fail(400,'INVALID_MAP');
  const {cols,rows,cellSizeMeters}=map.grid;
  const inside=({x,y}:Point)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&y>=0&&x<cols&&y<rows;
  if(![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=128)||!(cellSizeMeters>=0.1&&cellSizeMeters<=20)||
    !inside(map.spawn)||map.props.length>1024||map.lights.length>128||(map.pokemon?.length??0)>256||
    !map.terrain.every(t=>Object.values(TerrainType).includes(t))||!map.walls.every(w=>Object.values(WallType).includes(w))||
    !map.elevation.every(h=>Number.isFinite(h)&&Math.abs(h)<=100)||
    !map.props.every(p=>inside(p)&&Object.values(PropType).includes(p.type))||
    !map.lights.every(l=>inside(l)&&l.radius>0&&l.radius<=100)||
    !map.pokemon?.every(p=>inside(p)&&Number.isSafeInteger(p.dexId)&&p.dexId>0))fail(400,'INVALID_MAP','Dimensioni o elementi della mappa non validi.');
  delete map.events;delete map.zones;delete map.derivedWallSegments;
  return map;
}

async function actors(ctx:Awaited<ReturnType<typeof context>>,map:VttMapDocument){
  const {scene,view,m,id,row,db,scope,master}=ctx;
  const poses:Record<string,Pose>=JSON.parse(row.actors);
  const allowed=new Set(view?.presences.filter(p=>p.visibility==='identified').map(p=>p.publicKey));
  const people=new Map(scene.trainers?.map(t=>[Number(t.id),t.name]));
  const team=new Map(scene.pokemon?.map(t=>[Number(t.id),t.name]));
  const positions=scene.positions.filter(p=>Number(p.location_id)===id&&p.public_key&&p.pokemon_mode!=='ball');
  const visuals=await pokemonVisuals(db,scope,positions.map(p=>Number(p.pokemon_id)));
  const dex=new Map(visuals.map(p=>[Number(p.pokemon),Number(String(p.dex_number).replace('#',''))||Number(p.pokeapi_id)||-1]));
  const list=positions.flatMap(p=>{
    const key=p.public_key!,self=!master&&p.trainer_id!=null&&String(p.trainer_id)===m.trainerId;
    if(!master&&!self&&!allowed.has(key))return [];
    const pose=poses[key]??{x:map.spawn.x,y:map.spawn.y,rotation:map.spawn.yaw,at:0,hidden:false};
    if(!master&&!self&&pose.hidden)return [];
    return [{...pose,key,self,name:p.trainer_id!=null?people.get(Number(p.trainer_id)):team.get(Number(p.pokemon_id)),
      dexId:p.pokemon_id!=null?dex.get(Number(p.pokemon_id))||-1:0}];
  });
  return {list,poses};
}

async function speciesFor(db:D1Database,master=true,publicDex:number[]=[]){
  const species=(await db.prepare(`
    SELECT CAST(replace(s.dex,'#','') AS INTEGER) dexId,s.name,d.profile->>'$.cryAudioUrl' cryAudioUrl,
      d.profile->>'$.heightM' heightM,d.profile->>'$.spriteUrl' spriteUrl
    FROM species s LEFT JOIN dex_species d ON d.species=s.id WHERE s.base=1 AND s.dex IS NOT NULL
      AND (?=1 OR CAST(replace(s.dex,'#','') AS INTEGER) IN (SELECT value FROM json_each(?)))`)
    .bind(master?1:0,JSON.stringify(publicDex)).all()).results;
  return species;
}

function studioMaster(c:Context<ApiEnv>){
  const m=c.get('member'),scope=m.campaignId;
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  return {master:true,scope,db:c.env.DB,credentials:[scope,c.get('session').account.id,m.role,m.trainerId,m.revision]};
}
async function libraryContext(c:Context<ApiEnv>){
  if(c.req.param('id')!=='0')return context(c);
  const ctx=studioMaster(c);
  const library=await ctx.db.prepare('SELECT revision FROM studio_libraries WHERE campaign=?').bind(ctx.scope).first<number>('revision');
  return {...ctx,row:{library:library??0}};
}
studioRouter.get('/studio-maps',async c=>{
  const {db,scope}=studioMaster(c);
  return ok({maps:(await db.prepare(`SELECT id,revision,document->>'$.name' name,document->>'$.grid.cols' cols,
    document->>'$.grid.rows' rows,document->>'$.biome' biome FROM studio_templates WHERE campaign=? ORDER BY id DESC`).bind(scope).all()).results});
});
studioRouter.get('/studio-maps/:id',async c=>{
  const {db,scope}=studioMaster(c),id=Number(c.req.param('id'));
  if(!Number.isSafeInteger(id)||id<0)fail(400,'INVALID_MAP');
  const row=id?await db.prepare('SELECT document,revision FROM studio_templates WHERE campaign=? AND id=?').bind(scope,id).first<Row>():null;
  if(id&&!row)fail(404,'MAP_NOT_FOUND');
  const library=await db.prepare('SELECT revision FROM studio_libraries WHERE campaign=?').bind(scope).first<number>('revision');
  return ok({map:row?JSON.parse(row.document):null,actors:[],revision:row?.revision??0,mapRevision:row?.revision??0,
    library:library??0,published:false,movable:false,species:c.req.query('catalog')==='1'?await speciesFor(db):undefined});
});
studioRouter.post('/studio-maps/:id',async c=>{
  const {db,scope,credentials}=studioMaster(c),id=Number(c.req.param('id'));
  const text=await c.req.text();
  if(text.length>900000)fail(413,'MAP_TOO_LARGE');
  const {map,revision}=JSON.parse(text)??{};
  if(!Number.isSafeInteger(id)||id<0||!Number.isSafeInteger(revision)||(!id&&revision!==0))fail(400,'INVALID_MAP');
  const document=JSON.stringify(checked(map));
  const result=await (id
    ?db.prepare(`UPDATE studio_templates SET document=?,revision=revision+1 WHERE campaign=? AND id=? AND revision=? AND ${guard} RETURNING id,revision`).bind(document,scope,id,revision,...credentials)
    :db.prepare(`INSERT INTO studio_templates(campaign,document) SELECT ?,? WHERE ${guard} RETURNING id,revision`).bind(scope,document,...credentials)).first();
  if(!result)fail(409,'MAP_CHANGED','Mappa aggiornata da un altro Master. Riapri Map Studio.');
  return ok(result);
});

studioRouter.get('/studio/:id',async c=>{
  const ctx=await context(c),{row,master,db,view}=ctx;
  const map:VttMapDocument|null=row.document?JSON.parse(row.document):null;
  let list=map?(await actors(ctx,map)).list:[];
  if(map&&!master){
    const self=list.find(p=>p.self);
    if(!self)fail(403,'STUDIO_PRIVATE');
    const {timeOfDay,fogDensity,ceilingVisible,waterLevel,wallHeight}=map.atmosphere;
    map.atmosphere={timeOfDay,fogDensity,ceilingVisible,waterLevel,wallHeight};
    map.spawn={x:self.x,y:self.y,yaw:self.rotation};
    const {visible}=computeVisibility(map,self.x,self.y);
    const seen=({x,y}:Point)=>!!visible[Math.floor(y)*map.grid.cols+Math.floor(x)];
    list=list.filter(p=>p.self||seen(p));
    map.pokemon=map.pokemon?.filter(p=>p.visible!==false&&seen(p)).map(({id,dexId,x,y,rotation,scale,shiny,nickname,animMode,form})=>({id,dexId,x,y,rotation,scale,shiny,nickname,animMode,form}));
    map.props=map.props.filter(seen).map(({id,type,x,y,rotation,scale,state,customAssetId})=>({id,type,x,y,rotation,scale,state,customAssetId}));
    map.lights=map.lights.filter(seen).map(({id,x,y,height,color,radius,intensity,enabled,role})=>({id,x,y,height,color,radius,intensity,enabled,role}));
    visible.forEach((v,i)=>{if(!v){delete map.floorTiles?.[i];delete map.wallTiles?.[i];map.terrain[i]=TerrainType.VOID;map.walls[i]=WallType.NONE;map.elevation[i]=0}});
  }
  const publicDex=[...new Set([...list,...map?.pokemon??[]].map(p=>p.dexId).filter(n=>n>0))];
  const species=master&&c.req.query('catalog')!=='1'?undefined:await speciesFor(db,master,publicDex);
  return ok({map,actors:list,mapRevision:row.map_revision??0,revision:row.revision??0,published:!!row.published,library:row.library,species,
    movable:master||view?.movementMode==='free'&&map?.environment?.movementMode==='free'});
});

studioRouter.post('/studio/:id',async c=>{
  const ctx=await context(c),{master,scope,id,db,row,view,scene,credentials}=ctx;
  const text=await c.req.text();
  if(text.length>900000)fail(413,'MAP_TOO_LARGE');
  const body=JSON.parse(text);
  if(!body||typeof body!=='object')fail(400,'INVALID_REQUEST');
  if(body.templateId!==undefined||body.publish!==undefined){
    if(!master)fail(403,'MASTER_ONLY');
    if(body.templateId!==undefined){
      if(!Number.isSafeInteger(body.templateId)||!Number.isSafeInteger(body.templateRevision))fail(400,'INVALID_MAP');
      const doc=await db.prepare('SELECT document FROM studio_templates WHERE campaign=? AND id=? AND revision=?')
        .bind(scope,body.templateId,body.templateRevision).first<string>('document');
      if(!doc)fail(409,'MAP_CHANGED','Ricarica la lista delle mappe.');
      body.map=JSON.parse(doc);body.published=false;
    }else{
      if(!row.document||typeof body.publish!=='boolean')fail(400,'INVALID_MAP');
      body.map=JSON.parse(row.document);body.published=body.publish;
    }
  }
  if(body.map?body.mapRevision!==(row.map_revision??0):body.revision!==(row.revision??0))fail(409,'MAP_CHANGED','Mappa aggiornata. Riapri Map Studio.');
  let document=row.document,published=row.published,positions=row.actors??'{}';
  if(body.map){
    if(!master)fail(403,'MASTER_ONLY');
    const map=checked(body.map);
    const previous=document?JSON.parse(document):null;
    if(body.templateId!==undefined||previous?.id!==map.id||JSON.stringify(previous?.spawn)!==JSON.stringify(map.spawn)||JSON.stringify(previous?.grid)!==JSON.stringify(map.grid)){
      const poses:Record<string,Pose>=JSON.parse(positions);
      for(const pose of Object.values(poses))Object.assign(pose,{x:map.spawn.x,y:map.spawn.y,rotation:map.spawn.yaw});
      positions=JSON.stringify(poses);
    }
    document=JSON.stringify(map);
    published=body.published===true?1:0;
  }else{
    if(!document)fail(404,'STUDIO_PRIVATE');
    const map:VttMapDocument=JSON.parse(document);
    const {list,poses}=await actors(ctx,map);
    const actor=list.find(a=>a.key===body.key);
    if(!actor||(!master&&(!actor.self||view?.movementMode!=='free'||map.environment?.movementMode!=='free')))fail(403,'MOVE_BLOCKED');
    let {x,y,rotation,hidden}=actor;
    if(master&&typeof body.hidden==='boolean')hidden=body.hidden;
    else{
      const {dx,dy}=body;
      if(!Number.isInteger(dx)||!Number.isInteger(dy)||Math.abs(dx)+Math.abs(dy)!==1)fail(400,'INVALID_STEP');
      const cx=Math.floor(x),cy=Math.floor(y),next=(cy+dy)*map.grid.cols+cx+dx;
      if(isCellBlockedForMovement(map,cx+dx,cy+dy)||map.terrain[next]===TerrainType.VOID||
        Math.abs(map.elevation[next]-map.elevation[cy*map.grid.cols+cx])>1.5)fail(409,'COLLISION','Passaggio bloccato.');
      x+=dx;y+=dy;rotation=Math.atan2(-dx,-dy);
    }
    poses[actor.key]={x,y,rotation,hidden,at:Date.now()};
    positions=JSON.stringify(poses);
  }
  const result=await db.prepare(`INSERT INTO studio_maps(campaign,location,document,published,actors,revision,map_revision)
    SELECT ?,?,?,?,?,?,? WHERE ${guard} AND EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data->>'$.revision' IS ?)
    ON CONFLICT(campaign,location) DO UPDATE SET document=excluded.document,published=excluded.published,actors=excluded.actors,
    map_revision=excluded.map_revision,revision=excluded.revision WHERE studio_maps.revision=? RETURNING revision`)
    .bind(scope,id,document,published,positions,(row.revision??0)+1,(row.map_revision??0)+(body.map?1:0),...credentials,scope,scene.revision??null,row.revision??0).first();
  if(!result)fail(409,'MAP_CHANGED');
  sceneChanged(c.env,c.executionCtx,scope)();
  return ok(result);
});

studioRouter.get('/studio/:id/library',async c=>{
  const {db,scope}=await libraryContext(c);
  const key=await db.prepare('SELECT object_key FROM studio_libraries WHERE campaign=?').bind(scope).first<string>('object_key');
  const obj=key&&await c.env.MEDIA.get(key);
  if(!obj)fail(404,'LIBRARY_MISSING');
  return new Response(obj.body,{headers:{...headers,'Content-Type':'application/zip'}});
});
studioRouter.post('/studio/:id/library',async c=>{
  const {master,db,scope,credentials,row}=await libraryContext(c);
  if(!master)fail(403,'MASTER_ONLY');
  if(c.req.query('revision')!==String(row.library))fail(409,'LIBRARY_CHANGED','Libreria aggiornata da un altro Master.');
  const size=Number(c.req.header('content-length')??c.req.header('x-pokelar-length'));
  if(!Number.isSafeInteger(size)||size<4||size>45000000||!c.req.raw.body)fail(413,'LIBRARY_SIZE');
  const key='studio/'+crypto.randomUUID();
  const reader=c.req.raw.body.getReader();
  const stream=new FixedLengthStream(size);
  const writer=stream.writable.getWriter();
  async function pump(){
    try{
      let length=0;
      const prefix=new Uint8Array(4);
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        if(length<4)prefix.set(value.subarray(0,4-length),length);
        length+=value.length;
        if(length>size)fail(413,'LIBRARY_SIZE');
        await writer.write(value);
      }
      if(length!==size||prefix.join(',')!=='80,75,3,4')fail(400,'INVALID_ZIP');
      await writer.close();
    }catch(error){await writer.abort(error);throw error}
  }
  await Promise.all([c.env.MEDIA.put(key,stream.readable),pump()]);
  const result=await db.prepare(`INSERT INTO studio_libraries SELECT ?,?,? WHERE ${guard}
    ON CONFLICT(campaign) DO UPDATE SET object_key=excluded.object_key,revision=excluded.revision
    WHERE studio_libraries.revision=? RETURNING revision`).bind(scope,key,row.library+1,...credentials,row.library).first();
  if(!result){await c.env.MEDIA.delete(key);fail(409,'LIBRARY_CHANGED')}
  sceneChanged(c.env,c.executionCtx,scope)();
  return ok(result);
});
