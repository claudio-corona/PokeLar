import {discoverArrival,discoveryWrites,rememberDeparture,validateTarget,type DiscoveryState} from './location-discovery.ts';
import {servePortrait,type Portrait} from './portrait-media.ts';
import {broadcastStatus,type Broadcast} from './silph-live.ts';
import {availableLootRow,masterLoot,playerLoot,visibleLoot} from './location-loot.ts';
import {maskAllows,redactMapPng,type MaskArea} from './map-mask.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {dexEquipment} from './devices.ts';
import {poweredDevice,trainerActions,hostedPokemon} from './entity-actions.ts';
import type {Entity} from './entities.ts';
import {terminalSupported} from './terminals.ts';
import {entityComponents} from './entity-stock.ts';
import {appendInventory,bag,snapshot as inventorySnapshot,type ComponentSnapshot} from './inventory.ts';
import type {MachineryConfig} from '../src/components/entities/machinery/types.ts';

export async function locationDirectory(db:D1Database,member:Member,path:string,request:Request){
  if(path==='/admin/locations'&&member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='GET')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const column=member.role==='master'?'master_view':'player_view';
  const rows=await db.prepare(`SELECT ${column} AS location FROM location_directory
    WHERE campaign=? AND ${column} IS NOT NULL ORDER BY sort_order,location DESC`)
    .bind(member.campaignId).all<{location:string}>();
  return {locations:rows.results.map(row=>JSON.parse(row.location))};
}

const physicalPortraitPath='/api/locations/me/avatar/';
const livePortraitPath='/api/locations/silph-live/avatar/';
const centerOf=(map:SceneMapRow|null,plan:ReturnType<typeof scenePlan>)=>
  map&&plan&&map.x!==null&&map.y!==null&&maskAllows({x:map.x,y:map.y},map.width,map.height,plan.full,plan.areas)
    ?{x:map.x,y:map.y}:{x:null,y:null};

async function portraits(db:D1Database,member:Member,scene:SceneContext|null,
  markers:ReturnType<typeof scenePresences>,self=false){
  const visible=new Set(markers.filter(p=>p.visibility==='identified'&&p.subjectKind!=='pokemon'&&p.x!==null&&p.y!==null)
    .map(p=>p.publicKey));
  const subjects=new Map<string,number>();
  if(scene?.snapshot&&visible.size){
    const state=JSON.parse(scene.snapshot) as MovementState;
    for(const pos of state.positions){
      if(pos.public_key&&visible.has(pos.public_key)&&pos.trainer_id!=null)subjects.set(pos.public_key,Number(pos.trainer_id));
    }
  }
  if(self)subjects.set('self',Number(member.trainerId));
  if(!subjects.size)return new Map<string,Portrait>();
  const entries=await db.prepare(`WITH wanted AS (SELECT value trainer FROM json_each(?))
    SELECT o.trainer,o.asset,o.object_key,o.mime FROM scene_portrait_overrides o JOIN wanted w USING(trainer)
    WHERE o.campaign=? AND o.asset IS NOT NULL
    UNION ALL SELECT p.trainer,NULL,p.object_key,p.mime FROM scene_portraits p JOIN wanted w USING(trainer)
    WHERE p.campaign=? AND NOT EXISTS(SELECT 1 FROM scene_portrait_overrides o WHERE o.campaign=p.campaign AND o.trainer=p.trainer)`)
    .bind(JSON.stringify([...new Set(subjects.values())]),member.campaignId,member.campaignId).all<Portrait>();
  const bySubject=new Map(entries.results.map(row=>[row.trainer,row]));
  return new Map([...subjects].flatMap(([key,id])=>{
    const row=bySubject.get(id);
    return row?[[key,row] as const]:[];
  }));
}

function portraitPath(prefix:string,key:string,asset:Portrait|undefined){
  return asset?prefix+key+(asset.asset===null?'':'/'+asset.asset):undefined;
}
const pokeApiSpriteRe=/^https:\/\/raw\.githubusercontent\.com\/PokeAPI\/sprites\/master\/sprites\/pokemon\/(?:other\/(?:official-artwork|home)\/)?(?:shiny\/)?[1-9][0-9]*\.png$/;

type PokemonSpriteRow={
  pokemon:number;
  profile_sprite?:string|null;
  dex_sprite?:string|null;
  admin_sprite?:string|null;
  species_sprite?:string|null;
  species_custom?:number|null;
  pokeapi_id?:string|number|null;
  dex_number?:string|null;
};

function pokemonSpriteUrl(row:Omit<PokemonSpriteRow,'pokemon'>):string|null{
  for(const candidate of [row.profile_sprite,row.dex_sprite,row.admin_sprite,row.species_sprite]){
    if(typeof candidate==='string'&&pokeApiSpriteRe.test(candidate))return candidate;
  }
  if(row.species_custom)return null;
  const pokeapi=row.pokeapi_id==null?'':String(row.pokeapi_id);
  if(/^[1-9][0-9]{0,5}$/.test(pokeapi)){
    return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'+pokeapi+'.png';
  }
  const dex=typeof row.dex_number==='string'?row.dex_number.replace(/^#/,'').replace(/^0+/,''):'';
  if(/^\d{1,4}$/.test(dex)){
    const num=Number(dex);
    if(num>=1&&num<=1025)return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'+num+'.png';
  }
  return null;
}

export async function pokemonVisuals(db:D1Database,campaign:string,ids:number[]){
  const unique=[...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
  if(!unique.length)return [];
  const {results}=await db.prepare(`WITH wanted AS (SELECT CAST(value AS INTEGER) pokemon FROM json_each(?))
    SELECT w.pokemon,
      p.profile->>'$.spriteUrl' profile_sprite,
      dm.profile->>'$.spriteUrl' dex_sprite,
      ap.card->>'$.spriteUrl' admin_sprite,
      ds.profile->>'$.spriteUrl' species_sprite,
      CAST(coalesce(ds.profile->>'$.isCustom',0) AS INTEGER) species_custom,
      ds.profile->>'$.pokeapiPokemonId' pokeapi_id,
      coalesce(ds.profile->>'$.dexNumber',dm.profile->>'$.dexNumber',p.profile->>'$.dexNumber',ap.card->>'$.dexNumber') dex_number
    FROM wanted w
    LEFT JOIN profiles p ON p.campaign=? AND p.pokemon=w.pokemon
    LEFT JOIN dex_members dm ON dm.campaign=? AND dm.pokemon=w.pokemon
    LEFT JOIN admin_pokemon ap ON ap.campaign=? AND ap.pokemon=w.pokemon
    LEFT JOIN dex_species ds ON ds.species=CAST(coalesce(p.profile->>'$.speciesId',dm.profile->>'$.speciesId',ap.card->>'$.speciesId') AS INTEGER)`)
    .bind(JSON.stringify(unique),campaign,campaign,campaign).all<PokemonSpriteRow>();
  return results;
}

async function pokemonSpritesById(db:D1Database,campaign:string,ids:number[]){
  const out=new Map<number,string>();
  for(const row of await pokemonVisuals(db,campaign,ids)){
    const url=pokemonSpriteUrl(row);
    if(url)out.set(Number(row.pokemon),url);
  }
  return out;
}

async function pokemonMarkerSprites(db:D1Database,member:Member,scene:SceneContext|null,
  markers:ReturnType<typeof scenePresences>){
  const visible=new Set(markers.filter(p=>p.visibility==='identified'&&p.subjectKind==='pokemon'&&p.x!==null&&p.y!==null)
    .map(p=>p.publicKey));
  if(!scene?.snapshot||!visible.size)return new Map<string,string>();
  const state=JSON.parse(scene.snapshot) as MovementState;
  const subjects=new Map<string,number>();
  for(const pos of state.positions){
    if(pos.public_key&&visible.has(pos.public_key)&&pos.pokemon_id!=null)subjects.set(pos.public_key,Number(pos.pokemon_id));
  }
  const byPokemon=await pokemonSpritesById(db,member.campaignId,[...subjects.values()]);
  return new Map([...subjects].flatMap(([key,id])=>{
    const url=byPokemon.get(id);
    return url?[[key,url] as const]:[];
  }));
}

function withPortraits(markers:ReturnType<typeof scenePresences>,assets:Map<string,Portrait>,prefix:string,
  sprites?:Map<string,string>){
  return markers.map(marker=>{
    if(assets.has(marker.publicKey))return {...marker,avatarUrl:portraitPath(prefix,marker.publicKey,assets.get(marker.publicKey))};
    if(sprites?.has(marker.publicKey))return {...marker,avatarUrl:sprites.get(marker.publicKey)};
    return marker;
  });
}

export async function physicalPortrait(db:D1Database,bucket:R2Bucket,member:Member,key:string,version?:string){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  const map=await currentPlayerMap(db,member);
  const plan=map?scenePlan(map):null;
  if(!map||!plan)fail(404,'MEDIA_NOT_AVAILABLE');
  const markers=key==='self'?[]:scenePresences(member,map,map,plan);
  const assets=await portraits(db,member,map,markers,key==='self'&&centerOf(map,plan).x!==null);
  const asset=assets.get(key);
  if(version&&String(asset?.asset)!==version)fail(404,'MEDIA_NOT_AVAILABLE');
  return servePortrait(bucket,asset);
}

export async function playerLocation(db:D1Database,member:Member,request:Request){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  if(request.method!=='GET')fail(405,'METHOD');
  const row=await db.prepare(`SELECT p.location,p.revision,d.master_view room,
    EXISTS(SELECT 1 FROM studio_maps s WHERE s.campaign=p.campaign AND s.location=p.location AND s.published=1) studio
    FROM scene_positions p JOIN location_directory d USING(campaign,location)
    LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
    WHERE p.campaign=? AND p.trainer=?
      AND CAST(json_extract(d.master_view,'$.is_published') AS INTEGER)=1
      AND coalesce(a.allowed,
        CAST(json_extract(d.master_view,'$.is_secret') AS INTEGER)=0
        AND CAST(json_extract(d.master_view,'$.discovery_blocked') AS INTEGER)=0)=1`)
    .bind(member.campaignId,member.trainerId).first<{location:number;revision:number;room:string;studio:number}>();
  const room=row?JSON.parse(row.room) as {public_name?:string;name:string;description:string}:null;
  const location=row&&room?{id:row.location,name:room.public_name||room.name,description:room.description}:null;
  const candidate=row?await currentPlayerMap(db,member):null;
  const visible=candidate&&candidate.location===row?.location&&candidate.revision===row?.revision&&scenePlan(candidate)?candidate:null;
  const plan=visible?scenePlan(visible):null;
  const point=centerOf(visible,plan);
  const map=visible?{...publicMap(visible),obscured:!visible.rendered_for_scene,
    imageUrl:'/api/locations/me/image/'+await mapVersion(member,visible,'scene')}:null;
  const context=row?(visible??await movementContext(db,member)):null;
  const [policy,requests,links,squad,equipment,suspended]=await Promise.all([
    context&&member.status==='active'?movePolicy(db,member,context):null,
    db.prepare(`SELECT id,CASE WHEN loot_id IS NOT NULL THEN 'collect_loot' WHEN pokemon_id IS NOT NULL THEN 'pokemon_command' WHEN link_id IS NOT NULL THEN 'transfer' ELSE 'move' END type,status FROM scene_move_receipts
      WHERE campaign=? AND trainer=? ORDER BY id DESC LIMIT 100`).bind(member.campaignId,member.trainerId).all(),
    context?sceneLinks(db,member,context,visible):[],
    sceneSquad(db,member,context),
    dexEquipment(db,member),
    db.prepare(`SELECT 1 WHERE ${trainerInBattle}`).bind(member.campaignId,member.trainerId).first()
  ]);
  const mode=policy?.mode??'locked';
  const dexLevel=context&&!suspended?equipment?.level??0:0,dexMed=dexLevel>0&&!!equipment?.med;
  const pois=context?scenePois(member,context,visible):[];
  if(!suspended&&member.status==='active'&&pois.some(p=>p.entity)){
    const [device,entities]=await Promise.all([
      poweredDevice(db,member),
      db.prepare(`SELECT i.record,t.config->>'$.mode' terminal FROM scene_entity_instances i
        LEFT JOIN scene_terminal_profiles t USING(campaign,entity)
        WHERE i.campaign=? AND i.entity IN (SELECT value FROM json_each(?))`)
        .bind(member.campaignId,JSON.stringify(pois.flatMap(p=>p.entity?[p.entity.id]:[]))).all<{record:string;terminal:string|null}>()
    ]);
    if(device){
      const mods=JSON.parse(device.modules??'[]');
      const visibleEntities=entities.results.map(row=>({entity:JSON.parse(row.record) as Entity,terminal:row.terminal}));
      const usesPorygon=visibleEntities.some(({entity})=>(entity.config.interactions??[]).some(action=>
        action&&typeof action==='object'&&'type' in action&&action.type==='PORYGON'));
      const hosts=usesPorygon?await hostedPokemon(db,member,device.revision):[];
      const available=new Map(visibleEntities.map(({entity,terminal})=>[
        Number(entity.id),trainerActions(entity.category,entity.config,mods,device,member.trainerId!,hosts,terminal!==null,entity.installed)
          .filter(action=>entity.category!=='terminal'||entity.state.power==='on'&&entity.state.integrity!=='destroyed'&&
            (action.type!=='ACCESS'||terminalSupported(terminal??'')))
      ]));
      const needsStock=[...available.values()].some(actions=>actions.some(action=>action.itemId!==null));
      const inventory=needsStock?await bag(db,member.campaignId,member.trainerId!).catch(error=>{
        if(error instanceof Response&&error.status===404)return null;
        throw error;
      }):null;
      for(const poi of pois)if(poi.entity){
        poi.entity.interactions=(available.get(poi.entity.id)??[]).map(action=>({type:action.type,label:action.label,mode:action.mode,subject:action.subject,
          quantity:action.quantity,...(action.itemId!==null?
            {components:inventory?entityComponents(inventory,action.itemId,action.quantity):[]}:{}),
          ...(action.mode==='simple'&&action.machinery?{machinery:action.machinery}:{}),...(action.mode==='test'?{pool:action.pool,formula:action.formula,pokemonOptions:action.pokemonOptions}:{})}));
      }
    }
  }
  const loot=context?await playerLoot(db,member.campaignId,context.location,pois):[];
  const markers=context?scenePresences(member,context,visible,plan):[];
  const [assets,sprites]=await Promise.all([
    portraits(db,member,context,markers,point.x!==null),
    pokemonMarkerSprites(db,member,context,markers)
  ]);
  const presences=withPortraits(markers,assets,physicalPortraitPath,sprites);
  const selfAvatarUrl=portraitPath(physicalPortraitPath,'self',assets.get('self'));
  return {
    version:await hash(JSON.stringify([row?.revision??null,row?.studio,location,map,mode,requests.results,links.map(link=>link.view),presences,squad,pois,loot,selfAvatarUrl,dexLevel,dexMed,!!suspended])),
    studio:!!row?.studio,current:row?{locationId:row.location,mapId:visible?.id??null,...point,positionRevision:row.revision}:null,
    movementMode:mode,location,map,presences,pois,links:links.map(link=>link.view),squad,requests:requests.results,loot,
    selfAvatarUrl,dexLevel,dexMed,suspended:!!suspended
  };
}

// Regia uses the PG projection for each request, including the redacted image and portraits.
export async function locationPreview(db:D1Database,bucket:R2Bucket,member:Member,request:Request,trainerId:string,media?:string){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='GET')fail(405,'METHOD');
  if(!/^[1-9]\d{0,14}$/.test(trainerId)||!await db.prepare(
    "SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG'"
  ).bind(member.campaignId,trainerId).first())fail(404,'TRAINER_NOT_FOUND');
  const viewer:Member={...member,role:'trainer',trainerId};
  if(media==='image'){
    const map=await currentPlayerMap(db,viewer);
    const plan=map&&scenePlan(map);
    if(!map||!plan)fail(404,'MAP_NOT_AVAILABLE');
    return renderPlayerMap(bucket,map,plan);
  }
  if(media!==undefined){
    const key=/^avatar\/(self|[a-f0-9-]{36})$/.exec(media)?.[1];
    if(!key)fail(404,'MEDIA_NOT_AVAILABLE');
    return physicalPortrait(db,bucket,viewer,key);
  }
  const {location,current,map,movementMode,presences,pois,links,selfAvatarUrl}=await playerLocation(db,viewer,request);
  const base='/api/admin/location-preview/'+trainerId;
  return {location,movementMode,pois,links,
    current:current&&{locationId:current.locationId,mapId:current.mapId,x:current.x,y:current.y},
    map:map&&{...map,imageUrl:base+'/image'},
    selfAvatarUrl:selfAvatarUrl?base+'/avatar/self':undefined,
    presences:presences.map(marker=>({...marker,avatarUrl:'avatarUrl' in marker&&marker.avatarUrl
      ?(marker.avatarUrl.startsWith(physicalPortraitPath)?base+'/avatar/'+marker.publicKey:marker.avatarUrl):undefined}))};
}

export async function masterScene(db:D1Database,member:Member,request:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='GET')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const scope=member.campaignId;
  const [state,locations,maps,trainers,requests,loot]=await Promise.all([
    db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(scope).first<{data:string}>(),
    db.prepare('SELECT master_view data FROM location_directory WHERE campaign=? ORDER BY sort_order,location DESC')
      .bind(scope).all<{data:string}>(),
    db.prepare('SELECT data FROM scene_maps WHERE campaign=? ORDER BY map').bind(scope).all<{data:string}>(),
    db.prepare(`SELECT t.id,t.name,t.trainerType trainer_type,
      CASE WHEN o.asset IS NOT NULL THEN '/api/media/portrait/'||o.asset
           WHEN o.trainer IS NULL AND p.trainer IS NOT NULL THEN '/api/media/admin/portrait/'||t.id END avatarUrl
      FROM trainers t LEFT JOIN scene_portraits p ON p.campaign=t.campaign AND p.trainer=t.id
      LEFT JOIN scene_portrait_overrides o ON o.campaign=t.campaign AND o.trainer=t.id
      WHERE t.campaign=? ORDER BY t.name,t.id`).bind(scope).all(),
    db.prepare(`SELECT r.id,trainer requester_trainer_id,CASE WHEN loot_id IS NOT NULL THEN 'collect_loot' WHEN pokemon_id IS NOT NULL THEN 'pokemon_command' WHEN link_id IS NOT NULL THEN 'transfer' ELSE 'move' END action_type,
      status,link_id,command,target_location target_location_id,loot_id,l.item_name loot_name,l.quantity loot_quantity,
      target_map target_map_id,target_x,target_y FROM scene_move_receipts r LEFT JOIN scene_loot l ON l.campaign=r.campaign AND l.id=r.loot_id
      WHERE r.campaign=? AND status='pending' ORDER BY r.id`).bind(scope).all(),
    masterLoot(db,scope)
  ]);
  if(!state)fail(409,'RUNTIME_NOT_READY','Regia Luoghi non predisposta per questa campagna.');
  const scene=JSON.parse(state.data);
  const rawPokemon=Array.isArray(scene.pokemon)?scene.pokemon:[];
  const sprites=await pokemonSpritesById(db,scope,rawPokemon.map((p:{id:number})=>Number(p.id)));
  const pokemon=rawPokemon.map((p:{id:number;[k:string]:unknown})=>({...p,avatarUrl:sprites.get(Number(p.id))??null}));
  return {...scene,locations:locations.results.map(row=>JSON.parse(row.data)),
    maps:maps.results.map(row=>JSON.parse(row.data)),entities:scene.entities??[],trainers:trainers.results,pokemon,requests:requests.results,loot};
}

export async function setMovementMode(db:D1Database,member:Member,input:unknown){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const body=input as {type?:string;viewerId?:number|null;mode?:string|null;expectedRevision?:number}|null;
  if(body?.type!=='movement')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const {viewerId,mode,expectedRevision}=body;
  if(!Number.isSafeInteger(expectedRevision)||
    (viewerId!==null&&(!Number.isSafeInteger(viewerId)||Number(viewerId)<=0))||
    (mode===null?viewerId===null:!['free','request','locked'].includes(String(mode))))
    fail(400,'INVALID_MODE');

  const c=member.campaignId;
  const row=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(c).first<{data:string}>();
  if(!row)fail(409,'RUNTIME_NOT_READY');
  const state=JSON.parse(row.data) as MovementState & {mode:string};
  if(state.revision!==expectedRevision)fail(409,'SCENE_CHANGED');
  const subjects=await db.prepare(`SELECT p.trainer FROM scene_positions p JOIN trainers t
    ON t.campaign=p.campaign AND t.id=p.trainer
    WHERE p.campaign=? AND t.trainerType='PG' AND (? IS NULL OR p.trainer=?)`).bind(c,viewerId,viewerId)
    .all<{trainer:number}>();
  if(viewerId!==null&&!subjects.results.length)fail(409,'NOT_PLACED');
  const affected=new Set(subjects.results.map(subject=>String(subject.trainer)));
  for(const position of state.positions){
    if(affected.has(String(position.trainer_id)))position.movement_mode_override=viewerId===null?null:mode!;
  }
  if(viewerId===null)state.mode=mode!;
  state.revision++;
  const statements=[
    db.prepare('UPDATE scene_master_state SET data=? WHERE campaign=? AND data=?')
      .bind(JSON.stringify(state),c,row.data),
    db.prepare(`UPDATE scene_positions SET movement_override=? WHERE campaign=?
      AND trainer IN (SELECT id FROM trainers WHERE campaign=? AND trainerType='PG' AND (? IS NULL OR id=?))
      AND changes()=1`).bind(viewerId===null?null:mode,c,c,viewerId,viewerId)
  ];
  if((mode??state.mode)==='locked'&&affected.size){
    statements.push(db.prepare(`UPDATE scene_move_receipts SET status='cancelled'
      WHERE campaign=? AND status='pending' AND (? IS NULL OR trainer=?) AND changes()>0`).bind(c,viewerId,viewerId));
  }
  const [updated]=await db.batch(statements);
  if(!updated.meta.changes)fail(409,'SCENE_CHANGED');
  return {revision:state.revision};
}

export async function masterMapAsset(db:D1Database,bucket:R2Bucket,member:Member,asset:number){
  if(member.role!=='master')return null;
  const file=await db.prepare(`SELECT a.object_key,a.mime FROM scene_map_assets a
    WHERE a.campaign=? AND a.asset=? AND EXISTS(
      SELECT 1 FROM scene_maps m WHERE m.campaign=a.campaign AND m.asset=a.asset)`)
    .bind(member.campaignId,asset).first<{object_key:string;mime:string}>();
  if(!file)return null;
  const object=await bucket.get(file.object_key);
  if(!object)fail(404,'MAP_NOT_AVAILABLE');
  return new Response(object.body,{headers:{'content-type':file.mime,'cache-control':'private, no-store',
    'x-content-type-options':'nosniff'}});
}

export async function locationCover(db:D1Database,bucket:R2Bucket,member:Member,location:number,asset:number,foraging=false){
  if(foraging&&(member.role!=='trainer'||!member.trainerId||member.status!=='active'))fail(404,'MEDIA_NOT_AVAILABLE');
  const policy=foraging?`EXISTS(SELECT 1 FROM activity_resources r WHERE r.campaign=d.campaign
    AND r.location=d.location AND r.enabled=1 AND EXISTS(SELECT 1 FROM json_each(r.materials)))
    AND NOT ${trainerInBattle}`:`(?='master' OR ${roomAllowed('d','a')})`;
  const policyArgs=foraging?[member.campaignId,member.trainerId]:[member.role];
  const media=await db.prepare(`SELECT media.object_key,media.mime FROM location_directory d
    JOIN scene_map_assets media ON media.campaign=d.campaign AND media.asset=?
    LEFT JOIN scene_location_acl a ON a.campaign=d.campaign AND a.location=d.location AND a.trainer=?
    WHERE d.campaign=? AND d.location=? AND CAST(d.master_view->>'$.cover_asset_id' AS INTEGER)=media.asset
    AND ${policy}`).bind(asset,member.trainerId,member.campaignId,location,...policyArgs)
    .first<{object_key:string;mime:string}>();
  if(!media)fail(404,'MEDIA_NOT_AVAILABLE');
  return servePortrait(bucket,media);
}

type SceneMapRow={trainer:number;current:number;id:number;name:string;width:number;height:number;object_key:string;rendered_for_scene:number;coverage:string;mask_areas:string;x:number|null;y:number|null;revision:number;location:number;snapshot:string|null};

export const roomAllowed=(directory:string,acl:string)=>`
  CAST(json_extract(${directory}.master_view,'$.is_published') AS INTEGER)=1
  AND coalesce(${acl}.allowed,CAST(json_extract(${directory}.master_view,'$.is_secret') AS INTEGER)=0
    AND CAST(json_extract(${directory}.master_view,'$.discovery_blocked') AS INTEGER)=0)=1`;

async function playerMaps(db:D1Database,member:Member,history=false,broadcast?:Broadcast,viewers?:number[]){
  if(!viewers&&(member.role!=='trainer'||!member.trainerId))return [];
  const areaAllowed=broadcast?`(${roomAllowed('room','ra')} OR room.location=p.location AND ra.allowed IS NOT 0)`:roomAllowed('room','ra');
  const {results}=await db.prepare(`WITH RECURSIVE viewer AS (
    SELECT ? campaign,CAST(value AS INTEGER) trainer FROM json_each(?)
  ), physical AS (
    SELECT p.campaign,p.trainer,p.location,p.revision,1 current,
      CAST(pos.value->>'$.map_id' AS INTEGER) map,CAST(pos.value->>'$.x' AS REAL) x,CAST(pos.value->>'$.y' AS REAL) y
    FROM viewer v JOIN scene_positions p USING(campaign,trainer) JOIN scene_master_state s USING(campaign)
    JOIN json_each(s.data,'$.positions') pos ON CAST(pos.value->>'$.trainer_id' AS INTEGER)=p.trainer
      AND CAST(pos.value->>'$.location_id' AS INTEGER)=p.location AND CAST(pos.value->>'$.revision' AS INTEGER)=p.revision
  ), candidates AS (
    ${broadcast?`SELECT v.campaign,v.trainer,b.location,b.revision,1 current,b.map,NULL x,NULL y
    FROM viewer v JOIN scene_broadcasts b USING(campaign)
    WHERE b.location=? AND b.map=? AND b.revision=?`:'SELECT * FROM physical'}
    ${history?`UNION ALL
    SELECT v.campaign,v.trainer,m.location,0,0,m.map,NULL,NULL
    FROM viewer v JOIN scene_master_state s USING(campaign)
    JOIN json_each(s.data,'$.visibility') visited
      ON CAST(visited.value->>'$.viewer_trainer_id' AS INTEGER)=v.trainer
      AND CAST(visited.value->>'$.map_visited' AS INTEGER)=1
    JOIN scene_maps m ON m.campaign=v.campaign AND m.map=CAST(visited.value->>'$.map_id' AS INTEGER)
    WHERE NOT EXISTS(SELECT 1 FROM physical p WHERE p.map=m.map)`:''}
  ), map_context(campaign,location,parent) AS (
    SELECT DISTINCT campaign,location,location FROM candidates
    UNION
    SELECT a.campaign,a.location,CAST(d.master_view->>'$.parent_id' AS INTEGER)
    FROM map_context a JOIN location_directory d ON d.campaign=a.campaign AND d.location=a.parent
    WHERE d.master_view->>'$.parent_id' IS NOT NULL
  )
  SELECT p.trainer,m.map id,m.data->>'$.name' name,CAST(m.data->>'$.width_px' AS INTEGER) width,
    CAST(m.data->>'$.height_px' AS INTEGER) height,media.object_key,p.revision,p.location,p.current,p.x,p.y,
    CASE WHEN p.current=1 THEN s.data END AS snapshot,
    CASE WHEN m.data->>'$.initial_visibility'='full' ${broadcast?'AND m.location=p.location':''} AND NOT EXISTS(
      SELECT 1 FROM json_each(s.data,'$.areas') g
      WHERE CAST(g.value->>'$.map_id' AS INTEGER)=m.map AND NOT EXISTS(
        SELECT 1 FROM location_directory room
        LEFT JOIN scene_location_acl ra ON ra.campaign=room.campaign AND ra.trainer=p.trainer AND ra.location=room.location
        LEFT JOIN json_each(s.data,'$.visibility') va ON CAST(va.value->>'$.viewer_trainer_id' AS INTEGER)=p.trainer
          AND CAST(va.value->>'$.area_id' AS INTEGER)=CAST(g.value->>'$.id' AS INTEGER)
        WHERE room.campaign=p.campaign AND room.location=CAST(g.value->>'$.location_id' AS INTEGER)
          AND ${areaAllowed}
          AND coalesce(CAST(va.value->>'$.discovery_blocked_override' AS INTEGER),CAST(g.value->>'$.discovery_blocked' AS INTEGER))=0
          AND coalesce(va.value->>'$.visibility'='identified',CAST(g.value->>'$.default_visible' AS INTEGER)=1)=1))
      ${broadcast?'':`AND (m.location=p.location OR EXISTS(SELECT 1 FROM location_directory owner
      LEFT JOIN scene_location_acl oa ON oa.campaign=owner.campaign AND oa.location=owner.location AND oa.trainer=p.trainer
      WHERE owner.campaign=p.campaign AND owner.location=m.location AND ${roomAllowed('owner','oa')}))`}
      THEN 1 ELSE 0 END rendered_for_scene,
    ${broadcast?`CASE WHEN m.location=p.location THEN m.data->>'$.initial_visibility' ELSE 'partial' END`:
      `CASE WHEN m.location=p.location OR EXISTS(SELECT 1 FROM location_directory owner
      LEFT JOIN scene_location_acl oa ON oa.campaign=owner.campaign AND oa.location=owner.location AND oa.trainer=p.trainer
      WHERE owner.campaign=p.campaign AND owner.location=m.location AND ${roomAllowed('owner','oa')})
      THEN m.data->>'$.initial_visibility' ELSE 'partial' END`} coverage,
    (SELECT json_group_array(json_object(
      'polygon',g.value->>'$.polygon_json',
      'visible',CASE WHEN EXISTS(
        SELECT 1 FROM location_directory room
        LEFT JOIN scene_location_acl ra ON ra.campaign=room.campaign AND ra.trainer=p.trainer AND ra.location=room.location
        LEFT JOIN json_each(s.data,'$.visibility') va ON CAST(va.value->>'$.viewer_trainer_id' AS INTEGER)=p.trainer
          AND CAST(va.value->>'$.area_id' AS INTEGER)=CAST(g.value->>'$.id' AS INTEGER)
        WHERE room.campaign=p.campaign AND room.location=CAST(g.value->>'$.location_id' AS INTEGER)
          AND ${areaAllowed}
          AND coalesce(CAST(va.value->>'$.discovery_blocked_override' AS INTEGER),CAST(g.value->>'$.discovery_blocked' AS INTEGER))=0
          AND coalesce(va.value->>'$.visibility'='identified',CAST(g.value->>'$.default_visible' AS INTEGER)=1)=1)
        THEN 1 ELSE 0 END))
      FROM json_each(s.data,'$.areas') g WHERE CAST(g.value->>'$.map_id' AS INTEGER)=m.map) mask_areas
  FROM candidates p JOIN location_directory d USING(campaign,location)
  LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
  JOIN scene_master_state s USING(campaign)
  JOIN scene_maps m ON m.campaign=p.campaign AND m.map=p.map
    AND EXISTS(SELECT 1 FROM map_context a WHERE a.campaign=p.campaign AND a.location=p.location AND a.parent=m.location)
  JOIN scene_player_maps media ON media.campaign=m.campaign AND media.map=m.map
  LEFT JOIN json_each(s.data,'$.visibility') vis ON CAST(vis.value->>'$.viewer_trainer_id' AS INTEGER)=p.trainer
    AND CAST(vis.value->>'$.map_id' AS INTEGER)=m.map
  WHERE ${broadcast?`coalesce(vis.value->>'$.visibility',CASE WHEN m.data->>'$.live_hidden'=1 THEN 'hidden' ELSE 'identified' END)='identified'`:
    `${roomAllowed('d','a')} AND coalesce(vis.value->>'$.visibility'='identified',CAST(m.data->>'$.default_visible' AS INTEGER)=1)=1`}
    AND CAST(m.data->>'$.width_px' AS INTEGER)>0 AND CAST(m.data->>'$.height_px' AS INTEGER)>0
    ORDER BY p.current DESC,CAST(m.data->>'$.sort_order' AS INTEGER),m.map`)
    .bind(member.campaignId,JSON.stringify(viewers??[Number(member.trainerId)]),...(broadcast?[broadcast.locationId,broadcast.mapId,Number(broadcast.revision)]:[])).all<SceneMapRow>();
  return results;
}

async function currentPlayerMap(db:D1Database,member:Member){
  return (await playerMaps(db,member))[0]??null;
}

export async function rememberableMaps(db:D1Database,member:Member,viewers:number[],snapshot:string){
  const maps=await playerMaps(db,member,false,undefined,viewers);
  return new Map(maps.filter(map=>map.snapshot===snapshot&&scenePlan(map)).map(map=>[map.trainer,map.id]));
}

type SceneContext={location:number;revision:number;snapshot:string|null};
type SceneLink=Record<string,string|number|null>;
type SceneSubject={id:number;name:string;trainer_type?:string};
type ScenePoi={id:number;location_id:number;map_id:number|null;x:number|null;y:number|null;
  name:string;description:string|null;state_label:string|null;default_visible:number};
type SceneEntity={id:number;poi_id:number;category:string;state:Record<string,string>};
export type MovementState=DiscoveryState&{
  revision:number;
  positions:{id?:number;public_key?:string;default_visibility?:string;anonymous_kind?:string;trainer_id?:number|null;pokemon_id?:number|null;pokemon_mode?:string|null;location_id:number|null;
    map_id:number|null;revision:number;x:number|null;y:number|null;movement_mode_override?:string|null}[];
  trainers?:SceneSubject[];
  pokemon?:SceneSubject[];
  links?:SceneLink[];
  pois?:ScenePoi[];
  entities?:SceneEntity[];
  areas:NonNullable<DiscoveryState['areas']>;
};

const stateLabels:Record<string,string>={
  intact:'Integra',damaged:'Danneggiata',destroyed:'Distrutta',off:'Spenta',on:'Accesa',
  locked:'Bloccata',free:'Libera',closed:'Chiusa',open:'Aperta'
};

type PoiInteraction=Pick<ReturnType<typeof trainerActions>[number],'type'|'label'|'mode'|'subject'|'quantity'>&{pool?:number;formula?:string;machinery?:MachineryConfig;components?:{id:number;name:string;free:number}[];pokemonOptions?:{pokemonId:number;pokemonName:string;pool:number;formula:string}[]};
function scenePois(member:Member,context:SceneContext,map:SceneMapRow|null){
  if(!context.snapshot)return [];
  const state=JSON.parse(context.snapshot) as MovementState;
  const plan=map?scenePlan(map):null;
  const visibility=new Map((state.visibility??[])
    .filter(row=>row.poi_id!=null&&String(row.viewer_trainer_id)===member.trainerId)
    .map(row=>[Number(row.poi_id),row.visibility]));
  const entities=new Map((state.entities??[]).map(row=>[Number(row.poi_id),row]));
  return (state.pois??[]).flatMap(poi=>{
    const flag=visibility.get(Number(poi.id));
    if(Number(poi.location_id)!==context.location||poi.map_id!=null&&Number(poi.map_id)!==map?.id||
      !(flag!=null?flag==='identified':Number(poi.default_visible)===1))return [];
    const x=poi.x==null?null:Number(poi.x),y=poi.y==null?null:Number(poi.y);
    if((x!==null||y!==null)&&(x===null||y===null||!map||!plan||
      !maskAllows({x,y},map.width,map.height,plan.full,plan.areas)))return [];
    const entity=entities.get(Number(poi.id));
    const label=entity?Object.entries(entity.state).map(([field,value])=>
      field==='alarm'?(value==='on'?'Allarme attivo':'Allarme disattivato'):stateLabels[value]).filter(Boolean).join(' · ')
      :poi.state_label;
    return [{id:Number(poi.id),name:poi.name,description:poi.description,stateLabel:label,x,y,actions:[],
      ...(entity?{entity:{id:Number(entity.id),category:entity.category,stateLabel:label,...(entity.category==='container'?{containerAccessible:entity.state.access==='free'&&entity.state.integrity!=='destroyed'}:{}),interactions:[] as PoiInteraction[]}}:{})}];
  });
}

function scenePresences(member:Member,context:SceneContext,map:SceneMapRow|null,plan:ReturnType<typeof scenePlan>,observer=false){
  if(!context.snapshot)return [];
  const state=JSON.parse(context.snapshot) as MovementState;
  const labels={person:'Persona sconosciuta',pokemon:'Pokémon sconosciuto',presence:'Presenza sconosciuta'};
  const overrides=new Map((state.visibility??[])
    .filter(row=>row.position_id!=null&&String(row.viewer_trainer_id)===member.trainerId)
    .map(row=>[Number(row.position_id),row]));
  const people=new Map((state.trainers??[]).map(row=>[Number(row.id),row]));
  const pokemon=new Map((state.pokemon??[]).map(row=>[Number(row.id),row]));
  type Marker={publicKey:string;x:number|null;y:number|null;label:string}&(
    {visibility:'unknown';anonymousKind:keyof typeof labels}|{visibility:'identified';subjectKind:'pg'|'png'|'pokemon'});
  return state.positions.flatMap<Marker>(position=>{
    if(Number(position.location_id)!==context.location||(!observer&&String(position.trainer_id)===member.trainerId)||
      position.pokemon_mode==='ball'||(position.map_id==null?null:Number(position.map_id))!==(map?.id??null))return [];
    const key=position.public_key;
    if(!key||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))return [];
    const x=position.x==null?null:Number(position.x),y=position.y==null?null:Number(position.y);
    if((x!==null||y!==null)&&(x===null||y===null||!map||!plan||!maskAllows({x,y},map.width,map.height,plan.full,plan.areas)))return [];
    if(observer&&(x===null||y===null))return [];
    const acl=overrides.get(Number(position.id));
    const visibility=acl?.visibility??position.default_visibility;
    if(visibility!=='unknown'&&visibility!=='identified')return [];
    const marker={publicKey:key,x,y};
    if(Number(acl?.identity_masked)===1||visibility==='unknown'&&Number(acl?.identity_known)!==1){
      const kind=acl?.anonymous_kind_override??position.anonymous_kind;
      const anonymousKind=kind==='person'||kind==='pokemon'?kind:'presence';
      return [{...marker,visibility:'unknown',anonymousKind,label:labels[anonymousKind]}];
    }
    const subject=position.trainer_id!=null?people.get(Number(position.trainer_id)):pokemon.get(Number(position.pokemon_id));
    if(!subject?.name)return [];
    const subjectKind=position.trainer_id==null?'pokemon':subject.trainer_type==='PG'?'pg':'png';
    return [{...marker,visibility:'identified',subjectKind,label:subject.name}];
  });
}

export async function interactionScene(db:D1Database,member:Member){
  const [context,map]=await Promise.all([movementContext(db,member),currentPlayerMap(db,member)]);
  if(!context?.snapshot||map&&map.snapshot!==context.snapshot)return null;
  return {context:{...context,snapshot:context.snapshot},pois:scenePois(member,context,map&&scenePlan(map)?map:null)};
}

export async function interactionContext(db:D1Database,member:Member,poiId:number,entityId:number){
  const scene=await interactionScene(db,member);
  if(!scene)fail(409,'SCENE_NOT_AVAILABLE');
  if(!scene.pois.some(p=>p.id===poiId&&p.entity?.id===entityId))fail(403,'ACTION_DENIED');
  return scene.context;
}

export const trainerInBattle=`EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a
  ON a.campaign=b.campaign AND a.battle=b.id
  WHERE b.campaign=? AND a.trainer=? AND b.status IN ('active','paused'))`;

export async function contextualDexSubject(db:D1Database,member:Member,key:unknown){
  if(typeof key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))
    fail(400,'INVALID_SCAN');
  const [context,map]=await Promise.all([movementContext(db,member),currentPlayerMap(db,member)]);
  if(!context?.snapshot||map&&map.snapshot!==context.snapshot)fail(409,'SCENE_NOT_AVAILABLE');
  const plan=map?scenePlan(map):null;
  const visible=scenePresences(member,context,plan?map:null,plan).some(p=>
    p.publicKey===key&&p.visibility==='identified'&&p.subjectKind==='pokemon');
  if(!visible)fail(404,'POKEMON_NOT_FOUND');
  const state=JSON.parse(context.snapshot) as MovementState;
  const pokemonId=Number(state.positions.find(p=>p.public_key===key)?.pokemon_id);
  if(!Number.isSafeInteger(pokemonId)||pokemonId<1)fail(404,'POKEMON_NOT_FOUND');
  return {pokemonId,snapshot:context.snapshot};
}

const followingPokemon=`
  SELECT h.pokemon, EXISTS(SELECT 1 FROM roster r JOIN json_each(r.state,'$.pokemon') team
    ON CAST(team.value->>'$.values.dbId' AS INTEGER)=h.pokemon
    WHERE r.campaign=h.campaign AND r.trainer=h.trainer AND coalesce(team.value->>'$.values.isReserve',0)=0) eligible
  FROM holders h JOIN json_each(s.data,'$.positions') follower
    ON CAST(follower.value->>'$.pokemon_id' AS INTEGER)=h.pokemon
  WHERE h.campaign=p.campaign AND h.trainer=p.trainer AND follower.value->>'$.pokemon_mode'='follow'
  ORDER BY h.pokemon`;

const movementGuard=`
  coalesce(p.movement_override,s.data->>'$.mode') IN ('free','request')
  AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a
    ON a.campaign=b.campaign AND a.battle=b.id
    WHERE b.campaign=p.campaign AND a.trainer=p.trainer AND b.status IN ('active','paused'))
  AND NOT EXISTS(SELECT 1 FROM (${followingPokemon}) WHERE eligible=0)`;

async function movePolicy(db:D1Database,member:Member,map:SceneContext){
  if(!map.snapshot)return null;
  return db.prepare(`SELECT coalesce(p.movement_override,s.data->>'$.mode') mode
    FROM scene_positions p JOIN scene_master_state s USING(campaign)
    WHERE p.campaign=? AND p.trainer=? AND p.location=? AND p.revision=? AND s.data=? AND ${movementGuard}`)
    .bind(member.campaignId,member.trainerId,map.location,map.revision,map.snapshot).first<{mode:'free'|'request'}>();
}

const activeTrainer=`EXISTS(SELECT 1 FROM (${membershipSQL}) a
  WHERE a.campaignId=? AND a.account=? AND a.trainerId=? AND a.role='trainer' AND a.status='active' AND a.revision=?)`;

type MoveStatus='pending'|'applied'|'rejected'|'cancelled';
type MoveRequest={
  id:number;trainer:number;account:string;status:MoveStatus;context_revision:string;
  target_location:number|null;target_map:number|null;target_x:number|null;target_y:number|null;position_revision:number;link_id:number|null;
  pokemon_id:number|null;command:PokemonCommand|null;subject_revision:number|null;loot_id:number|null;
};

async function movementContext(db:D1Database,member:Member){
  return db.prepare(`SELECT p.location,p.revision,s.data snapshot
    FROM scene_positions p JOIN scene_master_state s USING(campaign)
    JOIN location_directory d USING(campaign,location) LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
    WHERE p.campaign=? AND p.trainer=? AND ${roomAllowed('d','a')}`)
    .bind(member.campaignId,member.trainerId).first<SceneContext>();
}

const accessLevels=`SELECT m.value->>'$.level' level FROM roster r JOIN trainers t
  ON t.campaign=r.campaign AND t.id=r.trainer JOIN json_each(r.state,'$.modules') m
  WHERE r.campaign=? AND r.trainer=? AND t.powered=1 AND m.value->>'$.moduleId'='ACCESS'
    AND m.value->>'$.enabled'=1 AND m.value->>'$.equippedSlot' IS NULL
    AND m.value->>'$.level' BETWEEN 1 AND 3`;
const accessGuard=`(?=0 OR EXISTS(SELECT 1 FROM (${accessLevels}) WHERE level>=?))`;
const accessBindings=(member:Member,level:number)=>[level,member.campaignId,member.trainerId,level];

async function sceneLinks(db:D1Database,member:Member,context:SceneContext,map:SceneMapRow|null){
  if(!context.snapshot)return [];
  const state=JSON.parse(context.snapshot) as MovementState;
  const plan=map?scenePlan(map):null;
  const candidates=(state.links??[]).filter(link=>Number(link.from_location_id)===context.location||
    Number(link.is_bidirectional)===1&&Number(link.to_location_id)===context.location);
  const permissions=candidates.some(link=>Number(link.min_access_level)>0)
    ?await db.prepare(`SELECT max(level) level FROM (${accessLevels})`).bind(member.campaignId,member.trainerId).first<{level:number|null}>()
    :null;
  const doors=new Map((state.entities??[]).filter(row=>row.category==='door').map(row=>[Number(row.poi_id),row.state]));
  const poiRooms=new Map((state.pois??[]).map(row=>[Number(row.id),Number(row.location_id)]));
  const links=[];
  for(const link of candidates){
    const from=Number(link.from_location_id)===context.location;
    const visibility=state.visibility?.find(v=>Number(v.link_id)===Number(link.id)&&String(v.viewer_trainer_id)===member.trainerId);
    if(!(visibility?.visibility?visibility.visibility==='identified':Number(link.default_visible)===1))continue;
    const side=from?'from':'to',other=from?'to':'from';
    const sourceMap=link[side+'_map_id'],sourceX=link[side+'_x'],sourceY=link[side+'_y'];
    if(sourceMap!=null&&Number(sourceMap)!==map?.id)continue;
    const x=sourceX==null?null:Number(sourceX),y=sourceY==null?null:Number(sourceY);
    if((x!==null||y!==null)&&(!plan||!map||x===null||y===null||!maskAllows({x,y},map.width,map.height,plan.full,plan.areas)))continue;
    const level=Number(link.min_access_level??0);
    const accessDenied=!Number.isInteger(level)||level<0||level>(permissions?.level??0);
    const controller=Number(link.controller_poi_id),door=doors.get(controller);
    const doorRoom=poiRooms.get(controller);
    const doorOpen=door&&(doorRoom===Number(link.from_location_id)||doorRoom===Number(link.to_location_id))&&
      (door.integrity==='intact'||door.integrity==='damaged')&&door.opening==='open'&&door.access==='free';
    const available=!accessDenied&&(link.controller_poi_id==null?link.access_state==='available':doorOpen);
    links.push({link,other,view:{id:Number(link.id),name:String(link.name),x,y,minAccessLevel:level,accessDenied,
      accessState:available?'available':'blocked'}});
  }
  return links;
}

const pokemonCommands=['release','recall','follow','stay','goto'] as const;
type PokemonCommand=typeof pokemonCommands[number];
type MapPoint={mapId:number;x:number;y:number};
type MovementPlan={map:SceneContext;state:MovementState;destination:{location:number|null;mapId:number|null;x:number|null;y:number|null};
  linkId:number|null;level:number;needsApproval:boolean;followers:string;discoveries?:{viewer:number;locationId:number}[];
  pokemon?:{id:number;command:PokemonCommand;revision:number}};

const activePokemon=`SELECT h.pokemon,h.name,team.value->>'$.values.species' species,p.profile
  FROM holders h JOIN roster r USING(campaign,trainer)
  JOIN json_each(r.state,'$.pokemon') team ON CAST(team.value->>'$.values.dbId' AS INTEGER)=h.pokemon
  LEFT JOIN profiles p USING(campaign,pokemon)
  WHERE h.campaign=? AND h.trainer=? AND coalesce(team.value->>'$.values.isReserve',0)=0`;

async function sceneSquad(db:D1Database,member:Member,context:SceneContext|null){
  const {results}=await db.prepare(activePokemon+' ORDER BY h.pokemon').bind(member.campaignId,member.trainerId)
    .all<{pokemon:number;name:string;species:string|null;profile:string|null}>();
  const sprites=await pokemonSpritesById(db,member.campaignId,results.map(row=>Number(row.pokemon)));
  const state=context?.snapshot?JSON.parse(context.snapshot) as MovementState:null;
  const positions=new Map((state?.positions??[]).filter(pos=>pos.pokemon_id!=null).map(pos=>[Number(pos.pokemon_id),pos]));
  return results.map(row=>{
    const position=positions.get(row.pokemon);
    const mode=position?.pokemon_mode;
    const profile=row.profile?JSON.parse(row.profile):null;
    const fallback=profile?.spriteUrl??profile?.imageUrl;
    const avatarUrl=sprites.get(Number(row.pokemon))??
      (typeof fallback==='string'&&pokeApiSpriteRe.test(fallback)?fallback:null);
    return {pokemonId:row.pokemon,name:row.name,species:row.species??profile?.species??null,avatarUrl,
      publicKey:position?.public_key??null,mode:mode==='ball'||mode==='follow'||mode==='stay'?mode:null,
      positionRevision:position?Number(position.revision):null};
  });
}

async function placeTrainer(db:D1Database,member:Member,map:SceneContext,state:MovementState,dest:MovementPlan['destination']){
  const owner=state.positions.find(p=>String(p.trainer_id)===member.trainerId);
  if(!owner||Number(owner.revision)!==map.revision||!Number.isSafeInteger(Number(state.revision)))
    fail(409,'POSITION_CHANGED');

  const row=await db.prepare(`SELECT (
      SELECT json_group_array(json_object('pokemon',pokemon,'eligible',eligible)) FROM (${followingPokemon})
    ) followers FROM scene_positions p JOIN scene_master_state s USING(campaign)
    WHERE p.campaign=? AND p.trainer=? AND s.data=?`)
    .bind(member.campaignId,member.trainerId,map.snapshot).first<{followers:string}>();
  if(!row)fail(409,'POSITION_CHANGED');
  const results=JSON.parse(row.followers) as {pokemon:number;eligible:number}[];
  const ids=new Set(results.map(row=>Number(row.pokemon)));
  if(results.some(row=>!row.eligible)||ids.size!==results.length)fail(409,'MOVEMENT_UNAVAILABLE');
  const followers=state.positions.filter(p=>p.pokemon_mode==='follow'&&ids.has(Number(p.pokemon_id)));
  if(followers.length!==ids.size||followers.some(p=>!Number.isSafeInteger(Number(p.revision))))fail(409,'POSITION_CHANGED');

  for(const position of [owner,...followers]){
    Object.assign(position,{location_id:dest.location,map_id:dest.mapId,x:dest.x,y:dest.y,revision:Number(position.revision)+1});
  }
  state.revision=Number(state.revision)+1;
  return [...ids].join(',');
}

async function planTransfer(db:D1Database,member:Member,expectedRevision:number,id:number):Promise<MovementPlan>{
  const context=await movementContext(db,member);
  if(!context?.snapshot)fail(403,'ACTION_DENIED');
  if(context.revision!==expectedRevision)fail(409,'POSITION_CHANGED');
  const current=await currentPlayerMap(db,member);
  if(current&&current.snapshot!==context.snapshot)fail(409,'POSITION_CHANGED');
  const entry=(await sceneLinks(db,member,context,current&&scenePlan(current)?current:null)).find(link=>link.view.id===id);
  if(!entry)fail(403,'ACTION_DENIED');
  if(entry.view.accessDenied)fail(403,'ACCESS_LEVEL_REQUIRED');
  if(entry.view.accessState!=='available')fail(409,'LINK_BLOCKED');
  const {link,other}=entry;
  const mapValue=link[other+'_map_id'],xValue=link[other+'_x'],yValue=link[other+'_y'];
  const destination={location:Number(link[other+'_location_id']),mapId:mapValue==null?null:Number(mapValue),
    x:xValue==null?null:Number(xValue),y:yValue==null?null:Number(yValue)};
  const state=JSON.parse(context.snapshot) as MovementState;
  const room=await db.prepare(`SELECT d.master_view->>'$.is_published' published, ${roomAllowed('d','a')} allowed
    FROM location_directory d LEFT JOIN scene_location_acl a ON a.campaign=d.campaign AND a.location=d.location AND a.trainer=?
    WHERE d.campaign=? AND d.location=?`)
    .bind(member.trainerId,member.campaignId,destination.location).first<{published:number;allowed:number}>();
  if(Number(room?.published)!==1)fail(403,'ACTION_DENIED');
  const target={locationId:destination.location,mapId:destination.mapId,x:destination.x,y:destination.y};
  if((target.x===null)!==(target.y===null)||target.mapId===null&&target.x!==null)fail(409,'INVALID_MAP_CONTEXT');
  await validateTarget(db,member.campaignId,state,target);
  let mapVisible=true;
  if(destination.mapId!==null){
    const map=await db.prepare("SELECT data->>'$.default_visible' visible FROM scene_maps WHERE campaign=? AND map=?")
      .bind(member.campaignId,destination.mapId).first<{visible:number}>();
    const override=state.visibility?.find(v=>Number(v.map_id)===destination.mapId&&String(v.viewer_trainer_id)===member.trainerId);
    mapVisible=override?.visibility?override.visibility==='identified':Number(map?.visible)===1;
  }
  rememberDeparture(state,Number(member.trainerId),current&&scenePlan(current)?current.id:null,destination.mapId);
  const discoveries=await discoverArrival(db,member.campaignId,state,target,[Number(member.trainerId)]);
  const followers=await placeTrainer(db,member,context,state,destination);
  return {map:context,state,destination,followers,discoveries,linkId:id,level:entry.view.minAccessLevel,
    needsApproval:Number(link.requires_master_approval)===1||!!String(link.requirements_note??'').trim()||!room?.allowed||!mapVisible};
}

function assertMovementPoint(map:SceneMapRow,state:MovementState,target:MapPoint){
  if(map.id!==target.mapId)fail(403,'ACTION_DENIED');
  const plan=scenePlan(map);
  if(!plan||!maskAllows(target,map.width,map.height,plan.full,plan.areas))fail(403,'ACTION_DENIED');
  const foreign=state.areas.filter(area=>Number(area.map_id)===map.id&&Number(area.location_id)!==map.location);
  if(foreign.length){
    let inRoom=false;
    try{
      const blocked=foreign.map(area=>({polygon:JSON.parse(area.polygon_json),visible:false}));
      inRoom=maskAllows(target,map.width,map.height,true,blocked);
    }catch{fail(403,'ACTION_DENIED');}
    if(!inRoom)fail(403,'ACTION_DENIED');
  }
}

async function planMove(db:D1Database,member:Member,expectedRevision:number,target:MapPoint):Promise<MovementPlan>{
  const map=await currentPlayerMap(db,member);
  if(!map?.snapshot)fail(403,'ACTION_DENIED');
  if(map.revision!==expectedRevision)fail(409,'POSITION_CHANGED');
  const state=JSON.parse(map.snapshot) as MovementState;
  assertMovementPoint(map,state,target);
  const destination={location:map.location,...target};
  const followers=await placeTrainer(db,member,map,state,destination);
  const discoveries=await discoverArrival(db,member.campaignId,state,{...target,locationId:map.location},[Number(member.trainerId)]);
  return {map,state,destination,followers,discoveries,linkId:null,level:0,needsApproval:false};
}

async function planPokemonCommand(db:D1Database,member:Member,revision:number,id:number,command:PokemonCommand,
  target:MapPoint|null):Promise<MovementPlan>{
  const [context,eligible]=await Promise.all([
    movementContext(db,member),
    db.prepare(`SELECT pokemon FROM (${activePokemon}) WHERE pokemon=?`).bind(member.campaignId,member.trainerId,id).first()
  ]);
  if(!context?.snapshot||!eligible)fail(403,'ACTION_DENIED');
  const state=JSON.parse(context.snapshot) as MovementState;
  const owner=state.positions.find(p=>String(p.trainer_id)===member.trainerId);
  const position=state.positions.find(p=>Number(p.pokemon_id)===id);
  if(!owner||!position||owner.location_id==null)fail(403,'ACTION_DENIED');
  if(Number(owner.revision)!==context.revision||Number(position.revision)!==revision)fail(409,'POSITION_CHANGED');

  const destinationOf=(p:typeof position)=>({location:p.location_id==null?null:Number(p.location_id),
    mapId:p.map_id==null?null:Number(p.map_id),x:p.x==null?null:Number(p.x),y:p.y==null?null:Number(p.y)});
  const current=destinationOf(position),trainer=destinationOf(owner);
  const mode=position.pokemon_mode;
  if(mode!=='ball'&&mode!=='follow'&&mode!=='stay'||(mode==='ball')!==(current.location===null))fail(403,'ACTION_DENIED');
  if(mode==='follow'&&(current.location!==trainer.location||current.mapId!==trainer.mapId||
    current.x!==trainer.x||current.y!==trainer.y))fail(409,'POSITION_CHANGED');
  if((mode==='ball')!==(command==='release'))fail(403,'ACTION_DENIED');
  const remote=mode!=='ball'&&(current.location!==trainer.location||current.mapId!==trainer.mapId);
  let destination=current;
  let nextMode:'ball'|'follow'|'stay'='stay';
  if(command==='release'||command==='follow'){
    destination=trainer;
    nextMode='follow';
  }else if(command==='recall'){
    destination={location:null,mapId:null,x:null,y:null};
    nextMode='ball';
  }else if(command==='goto'){
    const map=await currentPlayerMap(db,member);
    if(!target||!map||current.mapId!==target.mapId||current.location!==map.location)fail(403,'ACTION_DENIED');
    if(map.snapshot!==context.snapshot)fail(409,'POSITION_CHANGED');
    assertMovementPoint(map,state,target);
    destination={location:map.location,...target};
  }

  Object.assign(position,{location_id:destination.location,map_id:destination.mapId,x:destination.x,y:destination.y,
    pokemon_mode:nextMode,revision:revision+1});
  state.revision=Number(state.revision)+1;
  return {map:context,state,destination,followers:'',linkId:null,level:0,needsApproval:remote,pokemon:{id,command,revision}};
}

function movementStatements(db:D1Database,member:Member,plan:MovementPlan,requestGuard:D1PreparedStatement){
  const {map,state,pokemon}=plan;
  const campaign=member.campaignId,trainer=member.trainerId;
  const writes=[
    requestGuard,
    db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=? AND changes()=1`)
      .bind(JSON.stringify(state),campaign,map.snapshot)
  ];
  if(!pokemon)writes.push(db.prepare('UPDATE scene_positions SET location=?,revision=revision+1 WHERE campaign=? AND trainer=? AND changes()=1')
    .bind(plan.destination.location,campaign,trainer));
  if(plan.discoveries?.length)writes.push(discoveryWrites(db,campaign,plan.discoveries));
  const pending=pokemon?'AND pokemon_id=?':'';
  writes.push(db.prepare(`UPDATE scene_move_receipts SET status='cancelled'
    WHERE campaign=? AND trainer=? AND status='pending' AND changes()=1 ${pending}`)
    .bind(campaign,trainer,...(pokemon?[pokemon.id]:[])));
  return writes;
}

function positionGuard(member:Member,plan:MovementPlan,free:boolean){
  const {map,pokemon,followers}=plan;
  const context=pokemon?`EXISTS(SELECT 1 FROM (${activePokemon}) WHERE pokemon=?)`
    :`coalesce((SELECT group_concat(pokemon) FROM (${followingPokemon})), '')=?`;
  const parameters=[member.campaignId,member.trainerId,map.location,map.revision,map.snapshot,
    ...(pokemon?[member.campaignId,member.trainerId,pokemon.id]:[followers])];
  return {sql:`EXISTS(SELECT 1 FROM scene_positions p JOIN scene_master_state s USING(campaign)
    WHERE p.campaign=? AND p.trainer=? AND p.location=? AND p.revision=? AND s.data=? AND ${movementGuard} AND ${context}
    ${free?"AND coalesce(p.movement_override,s.data->>'$.mode')='free'":''})`,parameters};
}

async function collectionPlan(db:D1Database,member:Member,id:number,revision:number){
  const [context,map]=await Promise.all([movementContext(db,member),currentPlayerMap(db,member)]);
  if(!context?.snapshot||context.revision!==revision||map&&map.snapshot!==context.snapshot)
    fail(409,'STALE_POSITION');
  const loot=await availableLootRow(db,member.campaignId,context.location,id);
  if(!loot||!visibleLoot(loot,scenePois(member,context,map&&scenePlan(map)?map:null)))fail(403,'LOOT_NOT_AVAILABLE');
  const c=member.campaignId,t=member.trainerId;
  return {loot,guard:`
    EXISTS(SELECT 1 FROM scene_positions p JOIN scene_master_state s USING(campaign)
      JOIN location_directory d USING(campaign,location) LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
      WHERE p.campaign=? AND p.trainer=? AND p.revision=? AND p.location=? AND s.data=? AND ${roomAllowed('d','a')})
    AND NOT ${trainerInBattle}
    AND EXISTS(SELECT 1 FROM scene_loot WHERE campaign=? AND id=? AND is_collected=0
      AND collected_by_trainer_id IS NULL)`,
    params:[c,t,revision,context.location,context.snapshot,c,t,c,id]};
}

async function approveCollection(db:D1Database,master:Member,viewer:Member,account:string,row:MoveRequest){
  const c=viewer.campaignId,t=viewer.trainerId!;
  const {loot,guard,params}=await collectionPlan(db,viewer,row.loot_id!,row.position_revision!);
  const current=await bag(db,c,t);
  const catalog=loot.item_id===null?null:await db.prepare('SELECT name,category,inventory FROM scene_loot_catalog WHERE item=?')
    .bind(loot.item_id).first<{name:string;category:string|null;inventory:string|null}>();
  if(loot.item_id!==null&&!catalog)fail(409,'LOOT_NOT_AVAILABLE');
  const info=JSON.parse(catalog?.inventory??'{}') as Partial<ComponentSnapshot>&{maxUses?:number|null};
  appendInventory(current,{...info,itemId:loot.item_id,name:catalog?.name??loot.item_name,section:'BORSA',
    isStackable:info.isStackable??true,...{category:catalog?.category??'Oggetto Raccolto',
      description:'Raccolto sul campo',isFromItemCatalog:!!catalog}},loot.quantity,info.maxUses??null);
  const next=await inventorySnapshot(current);
  const [changed]=await db.batch([
    db.prepare(`UPDATE scene_move_receipts SET status='applied' WHERE campaign=? AND id=? AND status='pending'
      AND ${guard} AND ${activeTrainer}
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)`)
      .bind(c,row.id,...params,c,row.account,t,viewer.revision,c,account,master.revision,c,t,current.token),
    db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1').bind(next.items,next.token,c,t),
    db.prepare('UPDATE scene_loot SET is_collected=1,collected_by_trainer_id=? WHERE campaign=? AND id=? AND changes()=1')
      .bind(t,c,loot.id),
    db.prepare("INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1")
      .bind(c,account,'loot.collect/'+loot.id+'/'+t)
  ]);
  return !!changed.meta.changes;
}

export async function playerMove(db:D1Database,member:Member,account:string,request:Request,onSceneChanged:()=>void){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  if(request.method!=='POST')fail(405,'METHOD');
  const body=await request.json().catch(()=>null) as {type?:string;requestKey?:string;expectedPositionRevision?:number;
    target?:MapPoint;lootId?:number;linkId?:number;pokemonId?:number;command?:PokemonCommand}|null;
  if(!body)fail(400,'INVALID_ACTION');
  if(body.type!=='move'&&body.type!=='transfer'&&body.type!=='pokemon_command'&&body.type!=='collect_loot')fail(501,'LOCATION_ACTION_UNAVAILABLE');
  const {requestKey,expectedPositionRevision,target,linkId,pokemonId,command,lootId}=body;
  const collect=body.type==='collect_loot';
  const transfer=body.type==='transfer',pokemon=body.type==='pokemon_command';
  if(typeof requestKey!=='string'||!/^[a-f0-9-]{36}$/i.test(requestKey)||!Number.isSafeInteger(expectedPositionRevision)||
    collect&&(!Number.isSafeInteger(lootId)||Number(lootId)<1)||
    transfer&&(!Number.isSafeInteger(linkId)||Number(linkId)<1)||
    pokemon&&(!Number.isSafeInteger(pokemonId)||Number(pokemonId)<1||!command||!pokemonCommands.includes(command))||
    (!transfer&&!pokemon&&!collect||command==='goto')&&(!Number.isSafeInteger(target?.mapId)||!target||!Number.isFinite(target.x)||!Number.isFinite(target.y)))
    fail(400,'INVALID_ACTION');
  const scope=[member.campaignId,member.trainerId,account,requestKey];
  const point=target?[target.mapId,target.x,target.y]:[];
  const payload=collect?['collect_loot',lootId]:pokemon?['pokemon_command',pokemonId,command,...(command==='goto'?point:[])]:transfer?['transfer',linkId]:point;
  const fingerprint=await hash(JSON.stringify([expectedPositionRevision,...payload]));
  const existing=async()=>{
    const row=await db.prepare(`SELECT id,fingerprint,status,context_revision FROM scene_move_receipts
      WHERE campaign=? AND trainer=? AND account=? AND request_key=?`).bind(...scope).first<{id:number;fingerprint:string;status:MoveStatus;context_revision:string|null}>();
    if(row&&(row.fingerprint!==fingerprint||row.context_revision!==null&&row.context_revision!==member.revision))fail(409,'REQUEST_KEY_CONFLICT');
    return row?{status:row.status,requestId:row.id}:null;
  };
  const duplicate=await existing();
  if(duplicate)return duplicate;

  if(collect){
    const {loot,guard,params}=await collectionPlan(db,member,lootId!,expectedPositionRevision!);
    await db.prepare(`INSERT INTO scene_move_receipts
      (campaign,trainer,account,request_key,fingerprint,status,context_revision,target_location,position_revision,loot_id)
      SELECT ?,?,?,?,?,'pending',?,?,?,? WHERE ${guard} AND ${activeTrainer}
      ON CONFLICT DO NOTHING`)
      .bind(...scope,fingerprint,member.revision,loot.location_id,expectedPositionRevision,loot.id,...params,
        member.campaignId,account,member.trainerId,member.revision).run();
    const receipt=await existing();
    if(receipt)return receipt;
    fail(409,'LOOT_REQUEST_UNAVAILABLE');
  }

  const plan=pokemon?await planPokemonCommand(db,member,expectedPositionRevision!,pokemonId!,command!,target??null)
    :transfer?await planTransfer(db,member,expectedPositionRevision!,linkId!):await planMove(db,member,expectedPositionRevision!,target!);
  const {map}=plan;
  const policy=await movePolicy(db,member,map);
  if(!policy)fail(409,'MOVEMENT_UNAVAILABLE');
  const free=policy.mode==='free'&&!plan.needsApproval;
  const dest=plan.destination;
  const guard=positionGuard(member,plan,free);
  const insert=db.prepare(`INSERT INTO scene_move_receipts
    (campaign,trainer,account,request_key,fingerprint,status,context_revision,target_location,target_map,target_x,target_y,position_revision,link_id,
    pokemon_id,command,subject_revision)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard.sql} AND ${activeTrainer} AND ${accessGuard}
    ON CONFLICT(campaign,trainer,account,request_key) DO NOTHING`)
    .bind(...scope,fingerprint,free?'applied':'pending',member.revision,dest.location,dest.mapId,dest.x,dest.y,map.revision,plan.linkId,
      plan.pokemon?.id??null,plan.pokemon?.command??null,plan.pokemon?.revision??null,...guard.parameters,
      member.campaignId,account,member.trainerId,member.revision,...accessBindings(member,plan.level));
  if(free){
    const [,scene]=await db.batch(movementStatements(db,member,plan,insert));
    if(scene.meta.changes)onSceneChanged();
  }else await insert.run();
  const receipt=await existing();
  if(receipt)return receipt;
  fail(409,'MOVEMENT_UNAVAILABLE','Spostamento non disponibile. Aggiorna la scena.');
}

export async function resolveMove(db:D1Database,member:Member,id:number,request:Request,account:string,onInventoryChanged:(trainerId:string)=>void,onSceneChanged:()=>void){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='PATCH')fail(405,'METHOD');
  const body=await request.json().catch(()=>null) as {decision?:string}|null;
  if(!body?.decision||!['approve','reject','cancel'].includes(body.decision))fail(400,'INVALID_DECISION');
  const c=member.campaignId;
  const read=()=>db.prepare('SELECT * FROM scene_move_receipts WHERE campaign=? AND id=?')
    .bind(c,id).first<MoveRequest>();
  const row=await read();
  if(!row)fail(404,'REQUEST_NOT_FOUND');
  if(row.status!=='pending')return {status:row.status,requestId:id};
  const finish=async(status:'cancelled'|'rejected')=>{
    await db.prepare("UPDATE scene_move_receipts SET status=? WHERE campaign=? AND id=? AND status='pending'").bind(status,c,id).run();
    return {status:(await read())!.status,requestId:id};
  };
  if(body.decision!=='approve')return finish(body.decision==='reject'?'rejected':'cancelled');
  const viewer:Member={...member,role:'trainer',trainerId:String(row.trainer),revision:row.context_revision};
  const identity=[c,row.account,viewer.trainerId,row.context_revision];
  if(!await db.prepare(`SELECT 1 WHERE ${activeTrainer}`).bind(...identity).first())return finish('cancelled');
  if(row.loot_id!==null){
    try{
      if(await approveCollection(db,member,viewer,account,row))onInventoryChanged(viewer.trainerId!);
    }catch(error){
      if(error instanceof Response&&[403,404,409].includes(error.status))return finish('cancelled');
      throw error;
    }
    const result=await read();
    if(result?.status==='pending')fail(409,'REQUEST_CONFLICT','Borsa o scena modificata. Aggiorna la regia.');
    return {status:result!.status,requestId:id};
  }
  let plan:Awaited<ReturnType<typeof planMove>>;
  try{
    const target={mapId:row.target_map!,x:row.target_x!,y:row.target_y!};
    if(row.pokemon_id!==null){
      plan=await planPokemonCommand(db,viewer,row.subject_revision!,row.pokemon_id,row.command!,row.command==='goto'?target:null);
      if(plan.map.revision!==row.position_revision)return finish('cancelled');
    }else{
      plan=row.link_id===null?await planMove(db,viewer,row.position_revision,target)
        :await planTransfer(db,viewer,row.position_revision,row.link_id);
    }
  }catch(error){
    if(error instanceof Response&&[403,409].includes(error.status))return finish('cancelled');
    throw error;
  }
  const {map}=plan;
  const dest=plan.destination;
  if(dest.location!==row.target_location||dest.mapId!==row.target_map||dest.x!==row.target_x||dest.y!==row.target_y||
    !await movePolicy(db,viewer,map))return finish('cancelled');
  const guard=positionGuard(viewer,plan,false);
  const update=db.prepare(`UPDATE scene_move_receipts SET status='applied' WHERE campaign=? AND id=? AND status='pending'
    AND ${guard.sql} AND ${activeTrainer} AND ${accessGuard}`)
    .bind(c,id,...guard.parameters,...identity,...accessBindings(viewer,plan.level));
  const [,scene]=await db.batch(movementStatements(db,viewer,plan,update));
  if(scene.meta.changes)onSceneChanged();
  const result=await read();
  if(result?.status==='pending')fail(409,'REQUEST_CONFLICT','La scena è cambiata. Aggiorna la regia.');
  return {status:result!.status,requestId:id};
}

async function mapEquipped(db:D1Database,member:Member){
  if(member.role!=='trainer'||!member.trainerId)return false;
  return !!await db.prepare(`SELECT 1 FROM roster r JOIN trainers t
    ON t.campaign=r.campaign AND t.id=r.trainer,json_each(r.state,'$.modules') m
    WHERE r.campaign=? AND r.trainer=? AND t.powered=1 AND m.value->>'$.moduleId'='MAP'
      AND m.value->>'$.enabled'=1 AND m.value->>'$.equippedSlot' BETWEEN 1 AND 3 AND m.value->>'$.level' BETWEEN 1 AND 3`)
    .bind(member.campaignId,member.trainerId).first();
}

function scenePlan(map:SceneMapRow):{full:boolean;areas:MaskArea[]}|null{
  if(map.rendered_for_scene)return {full:true,areas:[]};
  const full=map.coverage==='full';
  try{
    const rows=JSON.parse(map.mask_areas) as {polygon:string;visible:number}[];
    const areas=rows.map(row=>({polygon:JSON.parse(row.polygon),visible:row.visible===1})) as MaskArea[];
    if(!full&&!areas.some(area=>area.visible))return null;
    // Validate every polygon before returning an image link or coordinates.
    maskAllows({x:0,y:0},map.width,map.height,full,areas);
    return {full,areas};
  }catch{return null;}
}

const publicMap=(map:SceneMapRow)=>({id:map.id,name:map.name,width:map.width,height:map.height});
const mapVersion=(member:Member,map:SceneMapRow,scope:string)=>hash(JSON.stringify([
  member.campaignId,member.trainerId,member.revision,scope,map.id,map.object_key,scope==='MAP-current'?null:[map.coverage,map.mask_areas]
]));

export async function playerMapRoute(db:D1Database,bucket:R2Bucket,member:Member,path:string,request:Request){
  if(member.role!=='trainer')fail(403,'TRAINER_REQUIRED');
  if(request.method!=='GET')fail(405,'METHOD');
  const history=path.startsWith('/locations/map-history');
  const equipped=history&&await mapEquipped(db,member);
  if(history&&!equipped){
    if(path==='/locations/map-history')return Response.json({ok:true,equipped:false,maps:[]});
    fail(404,'MAP_NOT_AVAILABLE');
  }
  const maps=history?(await playerMaps(db,member,true)).filter(map=>map.current||scenePlan(map)):[];
  if(history&&path==='/locations/map-history')
    return Response.json({ok:true,equipped:true,maps:maps.map(map=>({...publicMap(map),current:!!map.current}))});
  const map=history?maps.find(entry=>String(entry.id)===path.split('/')[3]):await currentPlayerMap(db,member);
  if(!map)fail(404,'MAP_NOT_AVAILABLE');
  const fullModuleView=history&&map.current===1;
  const plan=fullModuleView?null:scenePlan(map);
  if(!fullModuleView&&!plan)fail(404,'MAP_NOT_AVAILABLE');
  const prefix=history?'/locations/map-history/'+map.id:'/locations/me';
  const version=await mapVersion(member,map,fullModuleView?'MAP-current':history?'MAP-history':'scene');
  if(history&&path===prefix)return Response.json({ok:true,map:{...publicMap(map),current:!!map.current,imageUrl:'/api'+prefix+'/image/'+version}});
  if(path!==prefix+'/image/'+version)fail(404,'MAP_NOT_AVAILABLE');
  return renderPlayerMap(bucket,map,plan);
}

async function renderPlayerMap(bucket:R2Bucket,map:SceneMapRow,plan:ReturnType<typeof scenePlan>){
  const object=await bucket.get(map.object_key);
  if(!object)fail(404,'MAP_NOT_AVAILABLE');
  let body:BodyInit|null=object.body;
  if(plan&&!map.rendered_for_scene){
    try{body=await redactMapPng(await object.arrayBuffer(),map.width,map.height,plan.full,plan.areas);}
    catch{fail(404,'MAP_NOT_AVAILABLE');}
  }
  return new Response(body,{headers:{'content-type':'image/png','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
}

export async function broadcastProjection(db:D1Database,bucket:R2Bucket,member:Member,image?:string,avatar?:string,avatarVersion?:string){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  const status=await broadcastStatus(db,member.campaignId);
  if(!status.active){if(image||avatar)fail(404,'MAP_NOT_AVAILABLE');return {scene:null};}
  const [maps,physical]=await Promise.all([
    playerMaps(db,member,false,status),
    db.prepare(`SELECT coalesce(nullif(d.master_view->>'$.public_name',''),d.master_view->>'$.name') name
      FROM scene_positions p JOIN location_directory d USING(campaign,location)
      LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
      WHERE p.campaign=? AND p.trainer=? AND ${roomAllowed('d','a')}`)
      .bind(member.campaignId,member.trainerId).first<string>('name')
  ]);
  const map=maps[0]??null,plan=map?scenePlan(map):null;
  const version=map&&plan?await mapVersion(member,map,'silph-live/'+status.revision):null;
  if(image){
    if(!map||!plan||image!==version)fail(404,'MAP_NOT_AVAILABLE');
    return renderPlayerMap(bucket,map,plan);
  }
  const markers=map&&plan?scenePresences(member,map,map,plan,true):[];
  const [assets,sprites]=await Promise.all([
    portraits(db,member,map,markers),
    avatar?Promise.resolve(new Map<string,string>()):pokemonMarkerSprites(db,member,map,markers)
  ]);
  if(avatar){
    const asset=assets.get(avatar);
    if(avatarVersion&&String(asset?.asset)!==avatarVersion)fail(404,'MEDIA_NOT_AVAILABLE');
    return servePortrait(bucket,asset);
  }
  const presences=withPortraits(markers,assets,livePortraitPath,sprites);
  const meaningful=!!plan&&(plan.full||plan.areas.some(area=>area.visible));
  const pois=map&&plan?scenePois(member,map,map).filter(poi=>poi.x!==null||meaningful)
    .map(({entity,...poi})=>({...poi,...(entity?{entity:{id:entity.id,category:entity.category,stateLabel:entity.stateLabel}}:{})})):[];
  const scene={current:null,movementMode:'locked',location:{id:status.locationId,name:status.locationName},
    physicalLocation:physical,map:map&&version?{...publicMap(map),imageUrl:'/api/locations/silph-live/image/'+version,
      obscured:!map.rendered_for_scene}:null,presences,pois,links:[],squad:[],requests:[],loot:[]};
  return {scene:{...scene,version:await hash(JSON.stringify(scene))}};
}
