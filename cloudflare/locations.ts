import {maskAllows,redactMapPng,type MaskArea} from './map-mask.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';

export async function locationDirectory(db:D1Database,member:Member,path:string,request:Request){
  if(path==='/admin/locations'&&member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='GET')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const column=member.role==='master'?'master_view':'player_view';
  const rows=await db.prepare(`SELECT ${column} AS location FROM location_directory
    WHERE campaign=? AND ${column} IS NOT NULL ORDER BY sort_order,location DESC`)
    .bind(member.campaignId).all<{location:string}>();
  return {locations:rows.results.map(row=>JSON.parse(row.location))};
}

export async function playerLocation(db:D1Database,member:Member,request:Request){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  if(request.method!=='GET')fail(405,'METHOD');
  const row=await db.prepare(`SELECT p.location,p.revision,d.master_view room
    FROM scene_positions p JOIN location_directory d USING(campaign,location)
    LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
    WHERE p.campaign=? AND p.trainer=?
      AND CAST(json_extract(d.master_view,'$.is_published') AS INTEGER)=1
      AND coalesce(a.allowed,
        CAST(json_extract(d.master_view,'$.is_secret') AS INTEGER)=0
        AND CAST(json_extract(d.master_view,'$.discovery_blocked') AS INTEGER)=0)=1`)
    .bind(member.campaignId,member.trainerId).first<{location:number;revision:number;room:string}>();
  const room=row?JSON.parse(row.room) as {public_name?:string;name:string;description:string}:null;
  const location=row&&room?{id:row.location,name:room.public_name||room.name,description:room.description}:null;
  const candidate=row?await currentPlayerMap(db,member):null;
  const visible=candidate&&candidate.location===row?.location&&candidate.revision===row?.revision&&scenePlan(candidate)?candidate:null;
  const plan=visible?scenePlan(visible):null;
  const point=visible&&plan&&visible.x!=null&&visible.y!=null&&
    maskAllows({x:visible.x,y:visible.y},visible.width,visible.height,plan.full,plan.areas)
    ?{x:visible.x,y:visible.y}:{x:null,y:null};
  const map=visible?{...publicMap(visible),obscured:!visible.rendered_for_scene,
    imageUrl:'/api/locations/me/image/'+await mapVersion(member,visible,'scene')}:null;
  const [policy,requests]=await Promise.all([
    visible&&member.status==='active'?movePolicy(db,member,visible):null,
    db.prepare(`SELECT id,'move' type,status FROM scene_move_receipts
      WHERE campaign=? AND trainer=? ORDER BY id DESC LIMIT 100`).bind(member.campaignId,member.trainerId).all()
  ]);
  const mode=policy?.mode??'locked';
  return {
    version:await hash(JSON.stringify([row?.revision??null,location,map,mode,requests.results])),
    current:row?{locationId:row.location,mapId:visible?.id??null,...point,positionRevision:row.revision}:null,
    movementMode:mode,location,map,presences:[],pois:[],links:[],squad:[],requests:requests.results,loot:[],
    dexLevel:0,dexMed:false
  };
}

export async function masterScene(db:D1Database,member:Member,request:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='GET')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const scope=member.campaignId;
  const [state,locations,maps,trainers,requests]=await Promise.all([
    db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(scope).first<{data:string}>(),
    db.prepare('SELECT master_view data FROM location_directory WHERE campaign=? ORDER BY sort_order,location DESC')
      .bind(scope).all<{data:string}>(),
    db.prepare('SELECT data FROM scene_maps WHERE campaign=? ORDER BY map').bind(scope).all<{data:string}>(),
    db.prepare('SELECT id,name,trainerType trainer_type FROM trainers WHERE campaign=? ORDER BY name,id').bind(scope).all(),
    db.prepare(`SELECT id,trainer requester_trainer_id,'move' action_type,status,target_location target_location_id,
      target_map target_map_id,target_x,target_y FROM scene_move_receipts
      WHERE campaign=? AND status='pending' ORDER BY id`).bind(scope).all()
  ]);
  if(!state)fail(409,'RUNTIME_NOT_READY','Regia Luoghi non predisposta per questa campagna.');
  const scene=JSON.parse(state.data);
  return {...scene,locations:locations.results.map(row=>JSON.parse(row.data)),
    maps:maps.results.map(row=>JSON.parse(row.data)),entities:[],trainers:trainers.results,pokemon:scene.pokemon??[],requests:requests.results,loot:[]};
}

export async function setMovementMode(db:D1Database,member:Member,request:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const body=await request.json().catch(()=>null) as {type?:string;viewerId?:number|null;mode?:string|null;expectedRevision?:number}|null;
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

type SceneMapRow={current:number;id:number;name:string;width:number;height:number;object_key:string;rendered_for_scene:number;coverage:string;mask_areas:string;x:number|null;y:number|null;revision:number;location:number;snapshot:string|null};

const roomAllowed=(directory:string,acl:string)=>`
  CAST(json_extract(${directory}.master_view,'$.is_published') AS INTEGER)=1
  AND coalesce(${acl}.allowed,CAST(json_extract(${directory}.master_view,'$.is_secret') AS INTEGER)=0
    AND CAST(json_extract(${directory}.master_view,'$.discovery_blocked') AS INTEGER)=0)=1`;

async function playerMaps(db:D1Database,member:Member,history=false){
  if(member.role!=='trainer'||!member.trainerId)return [];
  const {results}=await db.prepare(`WITH viewer AS (
    SELECT ? campaign,CAST(? AS INTEGER) trainer
  ), physical AS (
    SELECT p.campaign,p.trainer,p.location,p.revision,1 current,
      CAST(pos.value->>'$.map_id' AS INTEGER) map,CAST(pos.value->>'$.x' AS REAL) x,CAST(pos.value->>'$.y' AS REAL) y
    FROM viewer v JOIN scene_positions p USING(campaign,trainer) JOIN scene_master_state s USING(campaign)
    JOIN json_each(s.data,'$.positions') pos ON CAST(pos.value->>'$.trainer_id' AS INTEGER)=p.trainer
      AND CAST(pos.value->>'$.location_id' AS INTEGER)=p.location AND CAST(pos.value->>'$.revision' AS INTEGER)=p.revision
  ), candidates AS (
    SELECT * FROM physical
    ${history?`UNION ALL
    SELECT v.campaign,v.trainer,m.location,0,0,m.map,NULL,NULL
    FROM viewer v JOIN scene_master_state s USING(campaign)
    JOIN json_each(s.data,'$.visibility') visited
      ON CAST(visited.value->>'$.viewer_trainer_id' AS INTEGER)=v.trainer
      AND CAST(visited.value->>'$.map_visited' AS INTEGER)=1
    JOIN scene_maps m ON m.campaign=v.campaign AND m.map=CAST(visited.value->>'$.map_id' AS INTEGER)
    WHERE NOT EXISTS(SELECT 1 FROM physical p WHERE p.map=m.map)`:''}
  )
  SELECT m.map id,m.data->>'$.name' name,CAST(m.data->>'$.width_px' AS INTEGER) width,
    CAST(m.data->>'$.height_px' AS INTEGER) height,media.object_key,p.revision,p.location,p.current,p.x,p.y,
    CASE WHEN p.current=1 THEN s.data END AS snapshot,
    CASE WHEN m.data->>'$.initial_visibility'='full' AND NOT EXISTS(
      SELECT 1 FROM json_each(s.data,'$.areas') g
      WHERE CAST(g.value->>'$.map_id' AS INTEGER)=m.map AND NOT EXISTS(
        SELECT 1 FROM location_directory room
        LEFT JOIN scene_location_acl ra ON ra.campaign=room.campaign AND ra.trainer=p.trainer AND ra.location=room.location
        LEFT JOIN json_each(s.data,'$.visibility') va ON CAST(va.value->>'$.viewer_trainer_id' AS INTEGER)=p.trainer
          AND CAST(va.value->>'$.area_id' AS INTEGER)=CAST(g.value->>'$.id' AS INTEGER)
        WHERE room.campaign=p.campaign AND room.location=CAST(g.value->>'$.location_id' AS INTEGER)
          AND ${roomAllowed('room','ra')}
          AND coalesce(CAST(va.value->>'$.discovery_blocked_override' AS INTEGER),CAST(g.value->>'$.discovery_blocked' AS INTEGER))=0
          AND coalesce(va.value->>'$.visibility'='identified',CAST(g.value->>'$.default_visible' AS INTEGER)=1)=1))
      THEN 1 ELSE 0 END rendered_for_scene,m.data->>'$.initial_visibility' coverage,
    (SELECT json_group_array(json_object(
      'polygon',g.value->>'$.polygon_json',
      'visible',CASE WHEN EXISTS(
        SELECT 1 FROM location_directory room
        LEFT JOIN scene_location_acl ra ON ra.campaign=room.campaign AND ra.trainer=p.trainer AND ra.location=room.location
        LEFT JOIN json_each(s.data,'$.visibility') va ON CAST(va.value->>'$.viewer_trainer_id' AS INTEGER)=p.trainer
          AND CAST(va.value->>'$.area_id' AS INTEGER)=CAST(g.value->>'$.id' AS INTEGER)
        WHERE room.campaign=p.campaign AND room.location=CAST(g.value->>'$.location_id' AS INTEGER)
          AND ${roomAllowed('room','ra')}
          AND coalesce(CAST(va.value->>'$.discovery_blocked_override' AS INTEGER),CAST(g.value->>'$.discovery_blocked' AS INTEGER))=0
          AND coalesce(va.value->>'$.visibility'='identified',CAST(g.value->>'$.default_visible' AS INTEGER)=1)=1)
        THEN 1 ELSE 0 END))
      FROM json_each(s.data,'$.areas') g WHERE CAST(g.value->>'$.map_id' AS INTEGER)=m.map) mask_areas
  FROM candidates p JOIN location_directory d USING(campaign,location)
  LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
  JOIN scene_master_state s USING(campaign)
  JOIN scene_maps m ON m.campaign=p.campaign AND m.location=p.location AND m.map=p.map
  JOIN scene_player_maps media ON media.campaign=m.campaign AND media.map=m.map
  LEFT JOIN json_each(s.data,'$.visibility') vis ON CAST(vis.value->>'$.viewer_trainer_id' AS INTEGER)=p.trainer
    AND CAST(vis.value->>'$.map_id' AS INTEGER)=m.map
  WHERE ${roomAllowed('d','a')}
    AND coalesce(vis.value->>'$.visibility'='identified',CAST(m.data->>'$.default_visible' AS INTEGER)=1)=1
    AND CAST(m.data->>'$.width_px' AS INTEGER)>0 AND CAST(m.data->>'$.height_px' AS INTEGER)>0
    ORDER BY p.current DESC,CAST(m.data->>'$.sort_order' AS INTEGER),m.map`)
    .bind(member.campaignId,member.trainerId).all<SceneMapRow>();
  return results;
}

async function currentPlayerMap(db:D1Database,member:Member){
  return (await playerMaps(db,member))[0]??null;
}

type MovementState={
  revision:number;
  positions:{trainer_id?:number;location_id:number;map_id:number;revision:number;x:number;y:number;movement_mode_override?:string|null}[];
  areas:{map_id:number;location_id:number;polygon_json:string}[];
};

const movementGuard=`
  coalesce(p.movement_override,s.data->>'$.mode') IN ('free','request')
  AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a
    ON a.campaign=b.campaign AND a.battle=b.id
    WHERE b.campaign=p.campaign AND a.trainer=p.trainer AND b.status IN ('active','paused'))
  AND NOT EXISTS(SELECT 1 FROM holders h JOIN json_each(s.data,'$.positions') follower
    ON CAST(follower.value->>'$.pokemon_id' AS INTEGER)=h.pokemon
    WHERE h.campaign=p.campaign AND h.trainer=p.trainer AND follower.value->>'$.pokemon_mode'='follow')`;

async function movePolicy(db:D1Database,member:Member,map:SceneMapRow){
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
  target_location:number;target_map:number;target_x:number;target_y:number;position_revision:number;
};

async function planMove(db:D1Database,member:Member,expectedRevision:number,target:{mapId:number;x:number;y:number}){
  const map=await currentPlayerMap(db,member);
  if(!map||map.id!==target.mapId||!map.snapshot)fail(403,'ACTION_DENIED');
  if(map.revision!==expectedRevision)fail(409,'POSITION_CHANGED');
  const plan=scenePlan(map);
  if(!plan||!maskAllows(target,map.width,map.height,plan.full,plan.areas))fail(403,'ACTION_DENIED');
  const state=JSON.parse(map.snapshot) as MovementState;
  const foreign=state.areas.filter(area=>Number(area.map_id)===map.id&&Number(area.location_id)!==map.location);
  if(foreign.length){
    let inRoom=false;
    try{
      const blocked=foreign.map(area=>({polygon:JSON.parse(area.polygon_json),visible:false}));
      inRoom=maskAllows(target,map.width,map.height,true,blocked);
    }catch{fail(403,'ACTION_DENIED');}
    if(!inRoom)fail(403,'ACTION_DENIED');
  }
  const position=state.positions.find(p=>String(p.trainer_id)===member.trainerId);
  if(!position||!Number.isSafeInteger(Number(state.revision)))fail(409,'POSITION_CHANGED');
  Object.assign(position,{x:target.x,y:target.y,revision:map.revision+1});
  state.revision=Number(state.revision)+1;
  return {map,state};
}

function movementStatements(db:D1Database,member:Member,plan:Awaited<ReturnType<typeof planMove>>,
  requestGuard:D1PreparedStatement){
  const {map,state}=plan;
  return [
    requestGuard,
    db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=? AND changes()=1`)
      .bind(JSON.stringify(state),member.campaignId,map.snapshot),
    db.prepare('UPDATE scene_positions SET revision=revision+1 WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(member.campaignId,member.trainerId),
    db.prepare(`UPDATE scene_move_receipts SET status='cancelled'
      WHERE campaign=? AND trainer=? AND status='pending' AND changes()=1`).bind(member.campaignId,member.trainerId)
  ];
}

const positionGuard=(free:boolean)=>`EXISTS(SELECT 1 FROM scene_positions p JOIN scene_master_state s USING(campaign)
  WHERE p.campaign=? AND p.trainer=? AND p.location=? AND p.revision=? AND s.data=? AND ${movementGuard}
  ${free?"AND coalesce(p.movement_override,s.data->>'$.mode')='free'":''})`;

export async function playerMove(db:D1Database,member:Member,account:string,request:Request){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  if(request.method!=='POST')fail(405,'METHOD');
  const body=await request.json().catch(()=>null) as {type?:string;requestKey?:string;expectedPositionRevision?:number;
    target?:{mapId:number;x:number;y:number}}|null;
  if(!body)fail(400,'INVALID_ACTION');
  if(body.type!=='move')fail(501,'LOCATION_ACTION_UNAVAILABLE');
  const {requestKey,expectedPositionRevision,target}=body;
  if(typeof requestKey!=='string'||!/^[a-f0-9-]{36}$/i.test(requestKey)||!Number.isSafeInteger(expectedPositionRevision)||
    !Number.isSafeInteger(target?.mapId)||!target||!Number.isFinite(target.x)||!Number.isFinite(target.y))
    fail(400,'INVALID_ACTION');
  const scope=[member.campaignId,member.trainerId,account,requestKey];
  const fingerprint=await hash(JSON.stringify([expectedPositionRevision,target.mapId,target.x,target.y]));
  const existing=async()=>{
    const row=await db.prepare(`SELECT id,fingerprint,status,context_revision FROM scene_move_receipts
      WHERE campaign=? AND trainer=? AND account=? AND request_key=?`).bind(...scope).first<{id:number;fingerprint:string;status:MoveStatus;context_revision:string|null}>();
    if(row&&(row.fingerprint!==fingerprint||row.context_revision!==null&&row.context_revision!==member.revision))fail(409,'REQUEST_KEY_CONFLICT');
    return row?{status:row.status,requestId:row.id}:null;
  };
  const duplicate=await existing();
  if(duplicate)return duplicate;

  const plan=await planMove(db,member,expectedPositionRevision!,target);
  const {map}=plan;
  const policy=await movePolicy(db,member,map);
  if(!policy)fail(409,'MOVEMENT_UNAVAILABLE');
  const free=policy.mode==='free';
  const insert=db.prepare(`INSERT INTO scene_move_receipts
    (campaign,trainer,account,request_key,fingerprint,status,context_revision,target_location,target_map,target_x,target_y,position_revision)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${positionGuard(free)} AND ${activeTrainer}
    ON CONFLICT(campaign,trainer,account,request_key) DO NOTHING`)
    .bind(...scope,fingerprint,free?'applied':'pending',member.revision,map.location,map.id,target.x,target.y,map.revision,
      member.campaignId,member.trainerId,map.location,map.revision,map.snapshot,
      member.campaignId,account,member.trainerId,member.revision);
  if(free)await db.batch(movementStatements(db,member,plan,insert));
  else await insert.run();
  const receipt=await existing();
  if(receipt)return receipt;
  fail(409,'MOVEMENT_UNAVAILABLE','Spostamento non disponibile. Aggiorna la scena.');
}

export async function resolveMove(db:D1Database,member:Member,id:number,request:Request){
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
  let plan:Awaited<ReturnType<typeof planMove>>;
  try{
    plan=await planMove(db,viewer,row.position_revision,{mapId:row.target_map,x:row.target_x,y:row.target_y});
  }catch(error){
    if(error instanceof Response&&[403,409].includes(error.status))return finish('cancelled');
    throw error;
  }
  const {map}=plan;
  if(map.location!==row.target_location||!await movePolicy(db,viewer,map))return finish('cancelled');
  const update=db.prepare(`UPDATE scene_move_receipts SET status='applied' WHERE campaign=? AND id=? AND status='pending'
    AND ${positionGuard(false)} AND ${activeTrainer}`)
    .bind(c,id,c,row.trainer,map.location,map.revision,map.snapshot,...identity);
  await db.batch(movementStatements(db,viewer,plan,update));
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
  const object=await bucket.get(map.object_key);
  if(!object)fail(404,'MAP_NOT_AVAILABLE');
  let body:BodyInit|null=object.body;
  if(plan&&!map.rendered_for_scene){
    try{body=await redactMapPng(await object.arrayBuffer(),map.width,map.height,plan.full,plan.areas);}
    catch{fail(404,'MAP_NOT_AVAILABLE');}
  }
  return new Response(body,{headers:{'content-type':'image/png','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
}
