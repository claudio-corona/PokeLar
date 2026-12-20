import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

export type Broadcast={locationId:number;mapId:number;revision:string};
const compatible=`EXISTS(WITH RECURSIVE ancestors(id) AS (
  SELECT location FROM location_directory WHERE campaign=? AND location=?
  UNION
  SELECT CAST(d.master_view->>'$.parent_id' AS INTEGER)
  FROM ancestors a JOIN location_directory d ON d.campaign=? AND d.location=a.id
  WHERE d.master_view->>'$.parent_id' IS NOT NULL
)
SELECT 1 FROM ancestors a JOIN scene_maps m ON m.campaign=? AND m.location=a.id
JOIN scene_player_maps media ON media.campaign=m.campaign AND media.map=m.map
WHERE m.map=? AND m.data->>'$.width_px'>0 AND m.data->>'$.height_px'>0)`;

export async function broadcastStatus(db:D1Database,c:string){
  const row=await db.prepare(`SELECT b.revision,b.presentation,b.location,b.map,
    coalesce(nullif(d.master_view->>'$.public_name',''),d.master_view->>'$.name') locationName,m.data->>'$.name' mapName
    FROM scene_broadcasts b LEFT JOIN location_directory d ON d.campaign=b.campaign AND d.location=b.location
    LEFT JOIN scene_maps m ON m.campaign=b.campaign AND m.map=b.map WHERE b.campaign=?`).bind(c)
    .first<{revision:number;presentation:number;location:number|null;map:number|null;locationName:string;mapName:string}>();
  const base={ready:true,revision:String(row?.revision??0),presentation:String(row?.presentation??0)};
  return row&&row.location!==null&&row.map!==null
    ?{...base,active:true as const,locationId:row.location,mapId:row.map,locationName:row.locationName,mapName:row.mapName}
    :{...base,active:false as const};
}

export async function masterBroadcast(db:D1Database,m:Member,account:string,req:Request,onChange:()=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  const c=m.campaignId;
  if(req.method==='GET')return broadcastStatus(db,c);
  if(req.method!=='POST')fail(405,'METHOD');
  const body:unknown=await req.json().catch(()=>null);
  if(!entityRecord(body))fail(400,'INVALID_BROADCAST');
  const {action,expectedRevision}=body;
  if(typeof expectedRevision!=='string'||!/^\d{1,15}$/.test(expectedRevision)||
    action!=='share'&&action!=='present'&&action!=='stop')fail(400,'INVALID_BROADCAST');
  const status=await broadcastStatus(db,c);
  if(expectedRevision!==status.revision)fail(409,'STALE_SCENE');
  if(action==='present'&&!status.active)fail(409,'NO_BROADCAST');
  if(action==='stop'&&!status.active)return status;
  const guard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;
  const actor=[c,account,m.revision],revision=Number(expectedRevision);
  let write:D1PreparedStatement;
  if(action==='share'){
    const {locationId,mapId}=body;
    if(!entityId(locationId)||!entityId(mapId))fail(400,'INVALID_MAP_CONTEXT');
    const target=[c,locationId,c,c,mapId];
    if(!await db.prepare(`SELECT 1 WHERE ${compatible}`).bind(...target).first())fail(409,'INVALID_MAP_CONTEXT');
    write=db.prepare(`INSERT INTO scene_broadcasts(campaign,location,map,revision)
      SELECT ?,?,?,1 WHERE ${guard} AND ${compatible}
      AND (?=0 OR EXISTS(SELECT 1 FROM scene_broadcasts WHERE campaign=? AND revision=?))
      ON CONFLICT(campaign) DO UPDATE SET location=excluded.location,map=excluded.map,revision=revision+1
      WHERE revision=?`).bind(c,locationId,mapId,...actor,...target,revision,c,revision,revision);
  }else{
    const patch=action==='present'?'presentation=revision+1':'location=NULL,map=NULL,presentation=0';
    write=db.prepare(`UPDATE scene_broadcasts SET revision=revision+1,${patch} WHERE campaign=? AND revision=? AND ${guard}`)
      .bind(c,revision,...actor);
  }
  const [changed]=await db.batch([write,db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(c,account,'silph-live.'+action)]);
  if(!changed.meta.changes)fail(409,'STALE_SCENE');
  onChange();
  return broadcastStatus(db,c);
}
