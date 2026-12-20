import {fail} from './auth.ts';
import {entityRecord} from './entity-config.ts';

type Point={x:number;y:number};
export type Target={locationId:number|null;mapId:number|null;x:number|null;y:number|null};
type Visibility={viewer_trainer_id:number;location_id?:number;area_id?:number;map_id?:number;link_id?:number;position_id?:number;poi_id?:number;
  identity_known?:number;identity_masked?:number;anonymous_kind_override?:string;visibility?:string|null;discovery_blocked_override?:number|null;map_visited?:number};
export type DiscoveryState={areas?:{id?:number;map_id:number;location_id:number;polygon_json:string;discovery_blocked?:number}[];
  visibility?:Visibility[]};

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

export async function validateTarget(db:D1Database,c:string,state:DiscoveryState,target:Target){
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

function viewerRow(state:DiscoveryState,viewer:number,key:'location_id'|'area_id'|'map_id',id:number){
  const rows=state.visibility??(state.visibility=[]);
  const existing=rows.find(row=>Number(row.viewer_trainer_id)===viewer&&Number(row[key])===id);
  if(existing)return existing;
  const row:Visibility={viewer_trainer_id:viewer,[key]:id};
  rows.push(row);
  return row;
}

export function rememberDeparture(state:DiscoveryState,viewer:number,previousMap:number|null,nextMap:number|null){
  if(previousMap!==null&&previousMap!==nextMap)viewerRow(state,viewer,'map_id',previousMap).map_visited=1;
}

export async function discoverArrival(db:D1Database,c:string,state:DiscoveryState,target:Target,viewers:number[]){
  const {locationId,mapId,x,y}=target;
  if(locationId===null||!viewers.length)return [];
  const room=await db.prepare("SELECT master_view->>'$.is_published' published,master_view->>'$.discovery_blocked' blocked FROM location_directory WHERE campaign=? AND location=?")
    .bind(c,locationId).first<{published:number;blocked:number}>();
  if(!room||Number(room.published)!==1)return [];
  const areas=mapId!==null&&x!==null&&y!==null?(state.areas??[]).filter(area=>area.id!=null&&
    Number(area.map_id)===mapId&&Number(area.location_id)===locationId&&contains(area.polygon_json,{x,y})):[];
  return viewers.flatMap(viewer=>{
    const locationAcl=viewerRow(state,viewer,'location_id',locationId);
    if(Number(locationAcl.discovery_blocked_override??room.blocked??0)===1)return [];
    locationAcl.visibility='identified';
    for(const area of areas){
      const areaAcl=viewerRow(state,viewer,'area_id',Number(area.id));
      if(Number(areaAcl.discovery_blocked_override??area.discovery_blocked??0)!==1)areaAcl.visibility='identified';
    }
    return [{viewer,locationId}];
  });
}

export function discoveryWrites(db:D1Database,c:string,entries:{viewer:number;locationId:number}[]){
  return db.prepare(`INSERT INTO scene_location_acl SELECT ?,value->>'$.viewer',value->>'$.locationId',1
    FROM json_each(?) WHERE changes()=1 ON CONFLICT(campaign,trainer,location) DO UPDATE SET allowed=1`)
    .bind(c,JSON.stringify(entries));
}
