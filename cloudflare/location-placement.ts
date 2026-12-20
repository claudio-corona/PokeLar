import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

type Point={x:number;y:number};
type Target={locationId:number|null;mapId:number|null;x:number|null;y:number|null};
type Position={id?:number;public_key?:string;trainer_id?:number|null;pokemon_id?:number|null;
  location_id:number|null;map_id:number|null;x:number|null;y:number|null;revision:number;
  pokemon_mode?:string|null;default_visibility?:string;anonymous_kind?:string;movement_mode_override?:string|null};
type State={revision:number;placementStamp?:string;positions:Position[];pokemon?:{id:number;trainer_id:number|null}[];
  areas?:{map_id:number;location_id:number;polygon_json:string}[]};

const idOrNull=(value:unknown)=>value==null?null:entityId(value)?value:fail(400,'INVALID_POSITION');
const coordinate=(value:unknown)=>value==null?null:
  typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1?value:fail(400,'INVALID_POSITION');
const nullableNumber=(value:unknown)=>value==null?null:Number(value);
const sameTarget=(p:Position,target:Target)=>nullableNumber(p.location_id)===target.locationId&&
  nullableNumber(p.map_id)===target.mapId&&nullableNumber(p.x)===target.x&&nullableNumber(p.y)===target.y;

function contains(raw:string,point:Point){
  let polygon:unknown;
  try{polygon=JSON.parse(raw);}catch{fail(409,'INVALID_MAP_CONTEXT');}
  if(!Array.isArray(polygon)||polygon.length<3||polygon.length>4096||
    polygon.some(vertex=>!entityRecord(vertex)||typeof vertex.x!=='number'||typeof vertex.y!=='number'||
      !Number.isFinite(vertex.x)||!Number.isFinite(vertex.y)||vertex.x<0||vertex.x>1||vertex.y<0||vertex.y>1))
    fail(409,'INVALID_MAP_CONTEXT');
  const vertices=polygon as Point[];
  let inside=false;
  for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
    const a=vertices[j],b=vertices[i],cross=(point.x-a.x)*(b.y-a.y)-(point.y-a.y)*(b.x-a.x);
    if(Math.abs(cross)<1e-10&&point.x>=Math.min(a.x,b.x)&&point.x<=Math.max(a.x,b.x)&&
      point.y>=Math.min(a.y,b.y)&&point.y<=Math.max(a.y,b.y))return true;
    if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}

async function validateTarget(db:D1Database,c:string,state:State,target:Target){
  const {locationId,mapId,x,y}=target;
  if(locationId===null)return;
  if(!await db.prepare('SELECT 1 FROM location_directory WHERE campaign=? AND location=?').bind(c,locationId).first())
    fail(404,'LOCATION_NOT_AVAILABLE');
  if(mapId===null)return;
  const owner=await db.prepare(`WITH RECURSIVE ancestors(id) AS (
    SELECT ? UNION SELECT CAST(d.master_view->>'$.parent_id' AS INTEGER)
    FROM ancestors a JOIN location_directory d ON d.campaign=? AND d.location=a.id
    WHERE d.master_view->>'$.parent_id' IS NOT NULL
  ) SELECT m.location FROM ancestors a JOIN scene_maps m ON m.campaign=? AND m.location=a.id WHERE m.map=?`)
    .bind(locationId,c,c,mapId).first<number>('location');
  if(owner===null)fail(409,'INVALID_MAP_CONTEXT');
  if(x===null||y===null)return;
  const rooms=(state.areas??[]).filter(area=>Number(area.map_id)===mapId&&contains(area.polygon_json,{x,y}))
    .map(area=>Number(area.location_id));
  if(rooms.length?!rooms.includes(locationId):owner!==locationId)fail(409,'POINT_OUTSIDE_ROOM','Seleziona il luogo fisico del punto.');
}

export async function masterPlacement(db:D1Database,m:Member,account:string,input:Record<string,unknown>,onChange:()=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  const {kind,ids,position,pokemonMode,expectedRevision}=input;
  if((kind!=='trainer'&&kind!=='pokemon')||!Array.isArray(ids)||!ids.length||ids.length>100||
    !ids.every(entityId)||new Set(ids).size!==ids.length||!entityRecord(position)||!Number.isSafeInteger(expectedRevision))
    fail(400,'INVALID_PLACEMENT');
  const target={locationId:idOrNull(position.locationId),mapId:idOrNull(position.mapId),
    x:coordinate(position.x),y:coordinate(position.y)};
  if((target.x===null)!==(target.y===null)||target.mapId===null&&target.x!==null||
    target.locationId===null&&target.mapId!==null||
    (kind==='trainer'?pokemonMode!=null:
      (pokemonMode!=='ball'&&pokemonMode!=='follow'&&pokemonMode!=='stay')||
      (pokemonMode==='ball')!==(target.locationId===null)))fail(400,'INVALID_PLACEMENT');

  const c=m.campaignId;
  const before=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(c).first<string>('data');
  if(!before)fail(409,'RUNTIME_NOT_READY');
  const state=JSON.parse(before) as State;
  if(state.revision!==expectedRevision)fail(409,'SCENE_CHANGED');
  await validateTarget(db,c,state,target);
  const trainers=await db.prepare('SELECT id,trainerType FROM trainers WHERE campaign=?')
    .bind(c).all<{id:number;trainerType:string}>();
  const trainerTypes=new Map(trainers.results.map(row=>[row.id,row.trainerType]));
  const holders=await db.prepare(`SELECT h.pokemon,h.trainer,h.blocked,team.value->>'$.values.isReserve' reserve
    FROM holders h LEFT JOIN roster r USING(campaign,trainer)
    LEFT JOIN json_each(r.state,'$.pokemon') team ON team.value->>'$.values.dbId'=h.pokemon WHERE h.campaign=?`)
    .bind(c).all<{pokemon:number;trainer:number;blocked:string|null;reserve:number|null}>();
  const ownership=new Map(holders.results.map(row=>[row.pokemon,row]));
  const pokemon=new Map((state.pokemon??[]).map(row=>[Number(row.id),nullableNumber(row.trainer_id)]));
  const trainerPositions=new Map(state.positions.filter(p=>p.trainer_id!=null).map(p=>[Number(p.trainer_id),p]));
  const pokemonPositions=new Map(state.positions.filter(p=>p.pokemon_id!=null).map(p=>[Number(p.pokemon_id),p]));
  const checked:{kind:'trainer'|'pokemon';id:number;owner:number|null}[]=[];
  const movedTrainers:{id:number;location:number|null;revision:number}[]=[];
  const movedPokemon:number[]=[];
  let nextId=state.positions.reduce((max,p)=>Math.max(max,Number(p.id??0)),0);
  function put(subject:'trainer'|'pokemon',id:number,mode:string|null,owner:number|null){
    const existing=(subject==='trainer'?trainerPositions:pokemonPositions).get(id);
    checked.push({kind:subject,id,owner});
    if(existing&&sameTarget(existing,target)&&(existing.pokemon_mode??null)===mode)return;
    const updated={location_id:target.locationId,map_id:target.mapId,x:target.x,y:target.y,
      pokemon_mode:mode,revision:existing?Number(existing.revision)+1:0};
    if(existing)Object.assign(existing,updated);
    else state.positions.push({...updated,id:++nextId,public_key:crypto.randomUUID(),
      ...(subject==='trainer'?{trainer_id:id}:{pokemon_id:id}),default_visibility:'hidden',
      anonymous_kind:subject==='trainer'?'person':'pokemon'});
    if(subject==='trainer'&&trainerTypes.get(id)==='PG')
      movedTrainers.push({id,location:target.locationId,revision:updated.revision});
    if(subject==='pokemon')movedPokemon.push(id);
  }

  function placePokemon(id:number,mode:string){
    const held=ownership.get(id),owner=held?.trainer??null;
    if(!held&&(!pokemon.has(id)||pokemon.get(id)!==null)||
      held&&(Number(held.reserve)===1||!!held.blocked||!trainerTypes.has(held.trainer)))
      fail(409,'POKEMON_NOT_AVAILABLE');
    if(mode==='follow'){
      const ownerPosition=owner===null?null:trainerPositions.get(owner);
      if(!ownerPosition||!sameTarget(ownerPosition,target))fail(409,'FOLLOW_REQUIRES_OWNER_POSITION');
    }
    put('pokemon',id,mode,owner);
  }

  for(const id of ids){
    if(kind==='pokemon'){placePokemon(id,String(pokemonMode));continue;}
    if(!trainerTypes.has(id))fail(404,'TRAINER_NOT_AVAILABLE');
    const followers=holders.results.filter(p=>p.trainer===id&&pokemonPositions.get(p.pokemon)?.pokemon_mode==='follow');
    if(target.locationId===null&&followers.length)fail(409,'RESOLVE_FOLLOWERS_FIRST');
    put('trainer',id,null,null);
    for(const follower of followers)placePokemon(follower.pokemon,'follow');
  }

  state.revision++;
  state.placementStamp=crypto.randomUUID();
  const [changed]=await db.batch([
    db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE
        EXISTS(SELECT 1 FROM scene_battle_subjects b WHERE b.campaign=? AND (
          (b.kind=j.value->>'$.kind' AND b.subject=j.value->>'$.id') OR (b.kind='trainer' AND b.subject=j.value->>'$.owner')))
        OR EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a ON a.campaign=b.campaign AND a.battle=b.id
          WHERE b.campaign=? AND b.status IN ('active','paused') AND a.trainer=CASE WHEN j.value->>'$.kind'='trainer'
          THEN j.value->>'$.id' ELSE j.value->>'$.owner' END)
        OR (j.value->>'$.kind'='pokemon' AND (SELECT h.trainer FROM holders h WHERE h.campaign=? AND h.pokemon=j.value->>'$.id')
          IS NOT (j.value->>'$.owner'))
        OR (j.value->>'$.kind'='pokemon' AND EXISTS(
          SELECT 1 FROM holders h LEFT JOIN roster r USING(campaign,trainer)
          LEFT JOIN json_each(r.state,'$.pokemon') team ON team.value->>'$.values.dbId'=h.pokemon
          WHERE h.campaign=? AND h.pokemon=j.value->>'$.id'
          AND (h.blocked IS NOT NULL OR team.value->>'$.values.isReserve'=1))))`)
      .bind(JSON.stringify(state),c,before,c,account,m.revision,JSON.stringify(checked),c,c,c,c),
    db.prepare(`INSERT INTO scene_positions(campaign,trainer,location,revision)
      SELECT ?,value->>'$.id',value->>'$.location',value->>'$.revision' FROM json_each(?) WHERE changes()=1
      ON CONFLICT(campaign,trainer) DO UPDATE SET location=excluded.location,revision=excluded.revision`)
      .bind(c,JSON.stringify(movedTrainers)),
    db.prepare(`UPDATE scene_move_receipts SET status='cancelled' WHERE campaign=? AND status='pending'
      AND (trainer IN (SELECT value->>'$.id' FROM json_each(?)) OR pokemon_id IN (SELECT value FROM json_each(?)))
      AND EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)`)
      .bind(c,JSON.stringify(movedTrainers),JSON.stringify(movedPokemon),c,JSON.stringify(state))
  ]);
  if(!changed.meta.changes)fail(409,'PLACEMENT_CONFLICT','Scena modificata o soggetto coinvolto in un combattimento.');
  onChange();
  return {revision:state.revision};
}
