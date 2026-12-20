import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';
import {validateTarget,type DiscoveryState} from './location-discovery.ts';
import {validatePolygon} from '../src/components/locations/ts/polygon.ts';

type Row=Record<string,unknown>;
type Area=NonNullable<DiscoveryState['areas']>[number]&{default_visible?:number};

export async function saveLocationArea(db:D1Database,m:Member,account:string,body:Row,scene:string){
  const c=m.campaignId,{operation,fields}=body,requested=body.id??null;
  if((operation!=='create'&&operation!=='patch'&&operation!=='delete')||
    (operation==='create'?requested!==null:!entityId(requested))||
    !(entityRecord(fields)||operation==='delete'&&fields===undefined))fail(400,'INVALID_AREA');
  const input=(fields??{}) as Row;
  if(Object.keys(input).some(key=>operation==='delete'||!['locationId','mapId','polygon','defaultVisible'].includes(key)))
    fail(400,'INVALID_AREA');
  const state=JSON.parse(scene) as Omit<DiscoveryState,'areas'>&{revision:number;areas?:Area[]};
  const areas=state.areas??[];
  const previous=areas.find(area=>Number(area.id)===requested);
  if(requested!==null&&!previous)fail(404,'AREA_NOT_FOUND');
  const id=Number(requested??crypto.getRandomValues(new Uint32Array(1))[0]+4294967296);
  if(operation==='delete'){
    state.areas=areas.filter(area=>area!==previous);
    state.visibility=state.visibility?.filter(entry=>Number(entry.area_id)!==id);
  }else{
    const locationId=input.locationId??Number(previous?.location_id),mapId=input.mapId??Number(previous?.map_id);
    const visible=input.defaultVisible??Boolean(Number(previous?.default_visible));
    if(!entityId(locationId)||!entityId(mapId)||typeof visible!=='boolean')fail(400,'INVALID_AREA');
    if(previous&&(Number(previous.location_id)!==locationId||Number(previous.map_id)!==mapId))
      fail(409,'AREA_CONTEXT_CHANGED','Crea una nuova area sulla planimetria di destinazione.');
    await validateTarget(db,c,state,{locationId,mapId,x:null,y:null});
    let polygon;
    try{
      const points:unknown=Object.hasOwn(input,'polygon')?input.polygon:JSON.parse(previous?.polygon_json??'null');
      if(!Array.isArray(points)||!points.every(point=>entityRecord(point)&&typeof point.x==='number'&&typeof point.y==='number'))
        fail(400,'INVALID_POLYGON');
      polygon=validatePolygon(points);
      const total=areas.filter(area=>area!==previous&&Number(area.map_id)===mapId)
        .reduce((count,area)=>count+(JSON.parse(area.polygon_json) as unknown[]).length,polygon.length);
      if(total>4096)fail(400,'MAP_EDGE_LIMIT');
    }catch(error){
      if(error instanceof Response)throw error;
      fail(400,'INVALID_POLYGON');
    }
    const row={...previous,id,location_id:locationId,map_id:mapId,polygon_json:JSON.stringify(polygon),
      default_visible:Number(visible),discovery_blocked:previous?.discovery_blocked??0};
    state.areas=previous?areas.map(area=>area===previous?row:area):[...areas,row];
  }
  state.revision++;
  const [changed]=await db.batch([
    db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`)
      .bind(JSON.stringify(state),c,scene,c,account,m.revision),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(c,account,'area.'+operation+'/'+id)
  ]);
  if(!changed.meta.changes)fail(409,'STALE_EDITOR');
  return {id,revision:state.revision};
}
