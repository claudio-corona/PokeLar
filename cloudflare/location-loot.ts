import {saveLocationMap} from './location-map-editor.ts';
import {saveLocationArea} from './location-area-editor.ts';
import {saveLocationLink} from './location-link-editor.ts';
import {savePoi} from './location-poi-editor.ts';
import {saveDirectoryLocation} from './location-directory-editor.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

type Loot={campaign:string;id:number;location_id:number;poi_id:number|null;item_id:number|null;item_name:string;
  quantity:number;notes:string|null;is_collected:number;collected_by_trainer_id:number|null};

type VisiblePoi={id:number;entity?:{category:string;containerAccessible?:boolean}};
const availableLoot=`campaign=? AND location_id=? AND is_collected=0 AND collected_by_trainer_id IS NULL
  AND (item_id IS NULL OR EXISTS(SELECT 1 FROM scene_loot_catalog WHERE item=item_id))`;

export function availableLootRow(db:D1Database,campaign:string,location:number,id:number){
  return db.prepare(`SELECT * FROM scene_loot WHERE ${availableLoot} AND id=?`).bind(campaign,location,id).first<Loot>();
}

export function visibleLoot(row:Loot,pois:VisiblePoi[]){
  const poi=pois.find(entry=>entry.id===row.poi_id);
  if(row.poi_id!==null&&!poi)return null;
  const container=poi?.entity?.category==='container';
  if(container&&!poi?.entity?.containerAccessible)return null;
  return {id:row.id,name:row.item_name,quantity:row.quantity,poiId:row.poi_id,...(container?{inContainer:true}:{})};
}

export async function playerLoot(db:D1Database,campaign:string,location:number,pois:VisiblePoi[]){
  const rows=await db.prepare(`SELECT * FROM scene_loot WHERE ${availableLoot} ORDER BY id`).bind(campaign,location).all<Loot>();
  return rows.results.flatMap(row=>visibleLoot(row,pois)??[]);
}

export async function masterLoot(db:D1Database,campaign:string){
  const rows=await db.prepare('SELECT * FROM scene_loot WHERE campaign=? ORDER BY id').bind(campaign).all<Loot>();
  return rows.results.map(({campaign:_,...row})=>row);
}

export async function lootEditor(db:D1Database,member:Member,account:string,req:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const campaign=member.campaignId;
  const scene=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(campaign).first<string>('data');
  if(!scene)fail(409,'RUNTIME_NOT_READY');
  const {revision,pois,areas,links}=JSON.parse(scene);
  if(req.method==='GET'){
    const [loot,items,locations,maps]=await Promise.all([
      masterLoot(db,campaign),
      db.prepare('SELECT item id,name,category FROM scene_loot_catalog ORDER BY name,id').all(),
      db.prepare('SELECT master_view data FROM location_directory WHERE campaign=? ORDER BY sort_order,location DESC')
        .bind(campaign).all<{data:string}>(),
      db.prepare('SELECT data FROM scene_maps WHERE campaign=? ORDER BY map').bind(campaign).all<{data:string}>()
    ]);
    return {revision,loot,items:items.results,location:locations.results.map(row=>JSON.parse(row.data)),
      map:maps.results.map(row=>JSON.parse(row.data)),area:areas??[],poi:pois??[],link:links??[]};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const body:unknown=await req.json().catch(()=>null);
  if(!entityRecord(body))fail(400,'INVALID_LOOT');
  if(body.expectedRevision!==revision)fail(409,'STALE_EDITOR','La mappa è cambiata. Ricarica lo stato prima di riprovare.');
  if(body.kind==='location')return saveDirectoryLocation(db,member,account,body,scene,revision);
  if(body.kind==='poi')return savePoi(db,member,account,body,scene);
  if(body.kind==='link')return saveLocationLink(db,member,account,body,scene);
  if(body.kind==='area')return saveLocationArea(db,member,account,body,scene);
  if(body.kind==='map')return saveLocationMap(db,member,account,body,scene,revision);
  if(body.kind!=='loot')fail(501,'LOCATION_WRITE_UNAVAILABLE');
  const {operation,fields}=body;
  const id=body.id??null;
  if(!entityRecord(fields)||operation!=='create'&&operation!=='patch'&&operation!=='delete'||
    (operation==='create'?id!==null:!entityId(id)))fail(400,'INVALID_LOOT');
  const old=id===null?null:await db.prepare('SELECT * FROM scene_loot WHERE campaign=? AND id=?').bind(campaign,id).first<Loot>();
  if(id!==null&&!old)fail(404,'LOOT_NOT_FOUND');
  if(old?.collected_by_trainer_id!=null)fail(409,'COLLECTED_LOOT');
  const {containerEntityId}=fields;
  if(containerEntityId!==undefined&&!entityId(containerEntityId))fail(400,'INVALID_REFERENCE');
  const target=id??crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  const location=operation==='delete'?old?.location_id:fields.locationId??old?.location_id;
  const poi=operation==='delete'?old?.poi_id:Object.hasOwn(fields,'poiId')?fields.poiId:old?.poi_id??null;
  if(!entityId(location)||poi!==null&&!entityId(poi))fail(400,'INVALID_REFERENCE');
  if(containerEntityId!==undefined&&old&&(old.location_id!==location||old.poi_id!==poi))fail(409,'INVALID_REFERENCE');
  const guard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
    AND EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)
    AND EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=?)
    AND (? IS NULL OR EXISTS(SELECT 1 FROM json_each(?,'$.pois')
      WHERE value->>'$.id'=? AND value->>'$.location_id'=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=?
      AND record->>'$.category'='container' AND record->>'$.poi_id'=?))`;
  const args=[campaign,account,member.revision,campaign,scene,campaign,location,poi,scene,poi,location,
    containerEntityId??null,campaign,containerEntityId??null,poi];
  let write:D1PreparedStatement;
  if(operation==='delete'){
    if(Object.keys(fields).some(key=>key!=='containerEntityId'))fail(400,'INVALID_LOOT');
    write=db.prepare(`DELETE FROM scene_loot WHERE campaign=? AND id=? AND collected_by_trainer_id IS NULL AND ${guard}
      AND NOT EXISTS(SELECT 1 FROM scene_move_receipts WHERE campaign=? AND loot_id=?)`)
      .bind(campaign,target,...args,campaign,target);
  }else{
    if(Object.keys(fields).some(key=>!['containerEntityId','locationId','poiId','itemId','name','quantity','notes','isCollected'].includes(key)))
      fail(400,'INVALID_LOOT');
    const item=Object.hasOwn(fields,'itemId')?fields.itemId:old?.item_id??null;
    const name=fields.name??old?.item_name,quantity=fields.quantity??old?.quantity??1;
    const notes=Object.hasOwn(fields,'notes')?fields.notes:old?.notes??null;
    const collected=fields.isCollected??Boolean(old?.is_collected);
    if(item!==null&&!entityId(item)||typeof name!=='string'||!name.trim()||name.length>150||
      typeof quantity!=='number'||!Number.isInteger(quantity)||quantity<1||quantity>2147483647||
      notes!==null&&(typeof notes!=='string'||notes.length>60000)||typeof collected!=='boolean'||operation==='create'&&collected)
      fail(400,'INVALID_LOOT');
    const validItem='(? IS NULL OR EXISTS(SELECT 1 FROM scene_loot_catalog WHERE item=?))';
    const values=[location,poi,item,name.trim(),quantity,notes,Number(collected)];
    write=operation==='create'
      ?db.prepare(`INSERT INTO scene_loot SELECT ?,?,?,?,?,?,?,?,?,NULL WHERE ${guard} AND ${validItem}`)
        .bind(target,campaign,...values,...args,item,item)
      :db.prepare(`UPDATE scene_loot SET location_id=?,poi_id=?,item_id=?,item_name=?,quantity=?,notes=?,is_collected=?
        WHERE campaign=? AND id=? AND collected_by_trainer_id IS NULL AND ${guard} AND ${validItem}`)
        .bind(...values,campaign,target,...args,item,item);
  }
  const [changed]=await db.batch([write,db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(campaign,account,'loot.'+operation+'/'+target)]);
  if(!changed.meta.changes)fail(409,'LOOT_CHANGED','Scena o riferimento modificato. Aggiorna i dati.');
  return {id:target,revision:revision+1};
}
