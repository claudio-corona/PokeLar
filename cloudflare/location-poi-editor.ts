import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';
import {validateTarget,type DiscoveryState} from './location-discovery.ts';

type Row=Record<string,unknown>;
type State=DiscoveryState&{revision:number;pois?:Row[];links?:Row[];poiEditStamp?:string};
const names={name:['name',160],poiType:['poi_type',80],iconKey:['icon_key',80],description:['description',16000],
  masterNotes:['master_notes',16000],stateLabel:['state_label',120]} as const;

export async function savePoi(db:D1Database,m:Member,account:string,body:Row,scene:string){
  const c=m.campaignId,{operation,fields}=body,requested=body.id??null;
  if(operation!=='create'&&operation!=='patch'&&operation!=='delete'||(operation==='create'?requested!==null:!entityId(requested))||
    !(entityRecord(fields)||operation==='delete'&&fields===undefined))fail(400,'INVALID_POI');
  const input=(fields??{}) as Row;
  if(operation==='delete'&&Object.keys(input).length)fail(400,'INVALID_POI');
  const state=JSON.parse(scene) as State;
  const pois=state.pois??(state.pois=[]);
  const old=pois.find(entry=>Number(entry.id)===requested);
  if(requested!==null&&!old)fail(404,'POI_NOT_FOUND');
  const id=requested??crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  let relocating=false;
  const links=(state.links??[]).filter(link=>Number(link.controller_poi_id)===id);
  if(operation==='delete'){
    state.pois=pois.filter(entry=>entry!==old);
    state.visibility=state.visibility?.filter(entry=>Number(entry.poi_id)!==id);
    for(const link of links){link.controller_poi_id=null;link.access_state='blocked';}
  }else{
    const row:Row={...old,id};
    const field=(key:string,column:string)=>Object.hasOwn(input,key)?input[key]:row[column]??null;
    const numberField=(key:string,column:string)=>Object.hasOwn(input,key)?input[key]:
      row[column]==null?null:Number(row[column]);
    const locationId=numberField('locationId','location_id');
    const mapId=numberField('mapId','map_id'),x=numberField('x','x'),y=numberField('y','y');
    const coordinate=(value:unknown):value is number|null=>value===null||typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1;
    if(!entityId(locationId)||mapId!==null&&!entityId(mapId)||!coordinate(x)||!coordinate(y)||
      (x===null)!==(y===null)||mapId===null&&x!==null)fail(400,'INVALID_POI_POSITION');
    await validateTarget(db,c,state,{locationId,mapId,x,y});
    relocating=!!old&&Number(old.location_id)!==locationId;
    if(relocating&&links.length)fail(409,'POI_CONTROLS_LINK');
    for(const [key,[column,max]] of Object.entries(names)){
      const value=field(key,column);
      if(value===null&&key!=='name'){row[column]=null;continue;}
      if(typeof value!=='string'||value.length>max||key==='name'&&!value.trim())fail(400,'INVALID_POI_TEXT');
      const trimmed=value.trim();
      if(key==='iconKey'&&trimmed&&!/^[a-z0-9_-]+$/.test(trimmed))fail(400,'INVALID_POI_ICON');
      row[column]=trimmed||null;
    }
    const visible=input.defaultVisible??Boolean(Number(row.default_visible));
    if(typeof visible!=='boolean')fail(400,'INVALID_POI_VISIBILITY');
    Object.assign(row,{location_id:locationId,map_id:mapId,x,y,default_visible:Number(visible)});
    for(const [key,column,table] of [['archiveDocumentId','archive_document_id','documents'],['itemId','item_id','scene_loot_catalog']] as const){
      if(!Object.hasOwn(input,key))continue;
      const ref=input[key];
      if(ref!==null&&!entityId(ref))fail(400,'INVALID_POI_REFERENCE');
      if(ref!==null&&!await (table==='documents'?db.prepare('SELECT 1 FROM documents WHERE campaign=? AND id=?').bind(c,ref):
        db.prepare('SELECT 1 FROM scene_loot_catalog WHERE item=?').bind(ref)).first())fail(409,'INVALID_POI_REFERENCE');
      row[column]=ref;
    }
    state.pois=old?pois.map(entry=>entry===old?row:entry):[...pois,row];
  }
  state.revision++;
  const stamp=state.poiEditStamp=crypto.randomUUID();
  const wrote="EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data->>'$.poiEditStamp'=?)";
  const writes=[db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=?
    AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
    ${relocating?`AND NOT EXISTS(SELECT 1 FROM scene_loot WHERE campaign=? AND poi_id=?)
    AND NOT EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND record->>'$.poi_id'=?)`:''}`)
    .bind(JSON.stringify(state),c,scene,c,account,m.revision,...(relocating?[c,id,c,id]:[]))];
  if(operation==='delete')writes.push(
    db.prepare(`UPDATE scene_entity_operations SET status='cancelled' WHERE campaign=? AND status='pending'
      AND entity_id IN(SELECT entity FROM scene_entity_instances WHERE campaign=? AND record->>'$.poi_id'=?)
      AND ${wrote}`).bind(c,c,id,c,stamp),
    db.prepare(`UPDATE scene_entity_instances SET record=json_set(record,'$.poi_id',NULL,'$.revision',coalesce(record->>'$.revision',0)+1)
      WHERE campaign=? AND record->>'$.poi_id'=? AND ${wrote}`).bind(c,id,c,stamp),
    db.prepare(`UPDATE scene_loot SET poi_id=NULL WHERE campaign=? AND poi_id=? AND ${wrote}`).bind(c,id,c,stamp),
    db.prepare(`UPDATE scene_move_receipts SET status='cancelled' WHERE campaign=? AND status='pending'
      AND link_id IN(SELECT value FROM json_each(?)) AND ${wrote}`).bind(c,JSON.stringify(links.map(link=>Number(link.id))),c,stamp)
  );
  writes.push(db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${wrote}`).bind(c,account,'poi.'+operation+'/'+id,c,stamp));
  writes.push(db.prepare("SELECT data->>'$.revision' AS revision FROM scene_master_state WHERE campaign=?").bind(c));
  const result=await db.batch<{revision:number}>(writes);
  if(!result[0].meta.changes)fail(409,relocating?'POI_REFERENCED':'STALE_EDITOR');
  const revision=result.at(-1)!.results[0].revision;
  return {id,revision};
}
