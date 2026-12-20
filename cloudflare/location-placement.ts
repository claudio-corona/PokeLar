import {discoverArrival,discoveryWrites,rememberDeparture,validateTarget,type DiscoveryState,type Target} from './location-discovery.ts';
import {rememberableMaps} from './locations.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

type Position={id?:number;public_key?:string;trainer_id?:number|null;pokemon_id?:number|null;
  location_id:number|null;map_id:number|null;x:number|null;y:number|null;revision:number;
  pokemon_mode?:string|null;default_visibility?:string;anonymous_kind?:string;movement_mode_override?:string|null};
type State=DiscoveryState&{revision:number;placementStamp?:string;positions:Position[];pokemon?:{id:number;trainer_id:number|null}[]};

const idOrNull=(value:unknown)=>value==null?null:entityId(value)?value:fail(400,'INVALID_POSITION');
const coordinate=(value:unknown)=>value==null?null:
  typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1?value:fail(400,'INVALID_POSITION');
const nullableNumber=(value:unknown)=>value==null?null:Number(value);
const sameTarget=(p:Position,target:Target)=>nullableNumber(p.location_id)===target.locationId&&
  nullableNumber(p.map_id)===target.mapId&&nullableNumber(p.x)===target.x&&nullableNumber(p.y)===target.y;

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
  const movedTrainers:{id:number;location:number|null;revision:number;previousMap:number|null}[]=[];
  const movedPokemon:number[]=[];
  let nextId=state.positions.reduce((max,p)=>Math.max(max,Number(p.id??0)),0);
  function put(subject:'trainer'|'pokemon',id:number,mode:string|null,owner:number|null){
    const existing=(subject==='trainer'?trainerPositions:pokemonPositions).get(id);
    checked.push({kind:subject,id,owner});
    if(existing&&sameTarget(existing,target)&&(existing.pokemon_mode??null)===mode)return;
    const updated={location_id:target.locationId,map_id:target.mapId,x:target.x,y:target.y,
      pokemon_mode:mode,revision:existing?Number(existing.revision)+1:0};
    const previousMap=nullableNumber(existing?.map_id);
    if(existing)Object.assign(existing,updated);
    else state.positions.push({...updated,id:++nextId,public_key:crypto.randomUUID(),
      ...(subject==='trainer'?{trainer_id:id}:{pokemon_id:id}),default_visibility:'hidden',
      anonymous_kind:subject==='trainer'?'person':'pokemon'});
    if(subject==='trainer'&&trainerTypes.get(id)==='PG')
      movedTrainers.push({id,location:target.locationId,revision:updated.revision,previousMap});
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

  const leaving=movedTrainers.filter(p=>p.previousMap!==null&&p.previousMap!==target.mapId);
  const known=leaving.length?await rememberableMaps(db,m,leaving.map(p=>p.id),before):new Map<number,number>();
  for(const p of leaving)rememberDeparture(state,p.id,known.get(p.id)??null,target.mapId);
  const discoveries=await discoverArrival(db,c,state,target,movedTrainers.map(p=>p.id));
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
    ...(discoveries.length?[discoveryWrites(db,c,discoveries)]:[]),
    db.prepare(`UPDATE scene_move_receipts SET status='cancelled' WHERE campaign=? AND status='pending'
      AND (trainer IN (SELECT value->>'$.id' FROM json_each(?)) OR pokemon_id IN (SELECT value FROM json_each(?)))
      AND EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)`)
      .bind(c,JSON.stringify(movedTrainers),JSON.stringify(movedPokemon),c,JSON.stringify(state))
  ]);
  if(!changed.meta.changes)fail(409,'PLACEMENT_CONFLICT','Scena modificata o soggetto coinvolto in un combattimento.');
  onChange();
  return {revision:state.revision};
}
