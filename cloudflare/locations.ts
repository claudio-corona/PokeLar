import {fail,hash,type Member} from './auth.ts';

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
  return {
    version:await hash(JSON.stringify([row?.revision??null,location])),
    current:row?{locationId:row.location,mapId:null,x:null,y:null,positionRevision:row.revision}:null,
    movementMode:'locked',location,map:null,presences:[],pois:[],links:[],squad:[],requests:[],loot:[],
    dexLevel:0,dexMed:false
  };
}

export async function masterScene(db:D1Database,member:Member,request:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  if(request.method!=='GET')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const scope=member.campaignId;
  const [state,locations,maps]=await Promise.all([
    db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(scope).first<{data:string}>(),
    db.prepare('SELECT master_view data FROM location_directory WHERE campaign=? ORDER BY sort_order,location DESC')
      .bind(scope).all<{data:string}>(),
    db.prepare('SELECT data FROM scene_maps WHERE campaign=? ORDER BY map').bind(scope).all<{data:string}>()
  ]);
  if(!state)fail(409,'RUNTIME_NOT_READY','Regia Luoghi non predisposta per questa campagna.');
  return {...JSON.parse(state.data),locations:locations.results.map(row=>JSON.parse(row.data)),
    maps:maps.results.map(row=>JSON.parse(row.data)),entities:[],requests:[],loot:[]};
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
