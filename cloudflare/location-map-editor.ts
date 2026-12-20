import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

type Row=Record<string,unknown>;
const referenced=`NOT EXISTS(SELECT 1 FROM scene_broadcasts WHERE campaign=? AND map=?)
  AND NOT EXISTS(SELECT 1 FROM scene_move_receipts WHERE campaign=? AND target_map=?)
  AND NOT EXISTS(SELECT 1 FROM scene_master_state s WHERE s.campaign=? AND (
    EXISTS(SELECT 1 FROM json_each(s.data,'$.areas') WHERE CAST(value->>'$.map_id' AS INTEGER)=?)
    OR EXISTS(SELECT 1 FROM json_each(s.data,'$.pois') WHERE CAST(value->>'$.map_id' AS INTEGER)=?)
    OR EXISTS(SELECT 1 FROM json_each(s.data,'$.positions') WHERE CAST(value->>'$.map_id' AS INTEGER)=?)
    OR EXISTS(SELECT 1 FROM json_each(s.data,'$.links') WHERE ? IN
      (CAST(value->>'$.from_map_id' AS INTEGER),CAST(value->>'$.to_map_id' AS INTEGER)))))`;

export async function saveLocationMap(db:D1Database,m:Member,account:string,body:Row,scene:string,revision:number){
  const c=m.campaignId,{operation,fields}=body,requested=body.id??null;
  if((operation!=='create'&&operation!=='patch'&&operation!=='delete')||
    (operation==='create'?requested!==null:!entityId(requested))||
    !(entityRecord(fields)||operation==='delete'&&fields===undefined))fail(400,'INVALID_MAP');
  const input=(fields??{}) as Row;
  if(Object.keys(input).some(key=>operation==='delete'||!['locationId','assetId','name','defaultVisible','initialVisibility','sortOrder','useAsCover'].includes(key)))
    fail(400,'INVALID_MAP');
  const previous=requested===null?null:await db.prepare('SELECT location,asset,data FROM scene_maps WHERE campaign=? AND map=?')
    .bind(c,requested).first<{location:number;asset:number|null;data:string}>();
  if(requested!==null&&!previous)fail(404,'MAP_NOT_AVAILABLE');
  const id=Number(requested??crypto.getRandomValues(new Uint32Array(1))[0]+4294967296);
  const old=previous?JSON.parse(previous.data) as Row:{};
  const location=input.locationId??previous?.location,asset=input.assetId??previous?.asset;
  const name=input.name??old.name,coverage=input.initialVisibility??old.initial_visibility??'hidden';
  const visible=input.defaultVisible??Boolean(Number(old.default_visible));
  const order=input.sortOrder??Number(old.sort_order??0);
  const changingRoom=!!previous&&location!==previous.location;
  const changingAsset=!!previous&&asset!==previous.asset;
  const deleting=operation==='delete';
  const state=JSON.parse(scene);
  if(deleting)state.visibility=state.visibility?.filter((row:Row)=>Number(row.map_id)!==id);
  if(changingRoom&&state.visibility?.some((row:Row)=>Number(row.map_id)===id))fail(409,'MAP_REFERENCED');
  let file:{object_key:string;width:number;height:number}|null=null;
  if(!deleting){
    if(!entityId(location)||!entityId(asset)||typeof name!=='string'||!name.trim()||name.length>160||
      (coverage!=='hidden'&&coverage!=='partial'&&coverage!=='full')||typeof visible!=='boolean'||
      typeof order!=='number'||!Number.isInteger(order)||Math.abs(order)>2147483647||
      input.useAsCover!==undefined&&typeof input.useAsCover!=='boolean')fail(400,'INVALID_MAP');
    if(!previous||changingAsset){
      file=await db.prepare(`SELECT a.object_key,u.width,u.height FROM scene_map_uploads u
        JOIN scene_map_assets a USING(campaign,asset) WHERE u.campaign=? AND u.asset=?`)
        .bind(c,asset).first<{object_key:string;width:number;height:number}>();
      if(!file)fail(409,'MAP_IMAGE_NOT_AVAILABLE');
    }
  }
  const record=deleting?null:JSON.stringify({...old,id,location_id:location,asset_id:asset,name:(name as string).trim(),
    initial_visibility:coverage,default_visible:Number(visible),sort_order:order,
    ...(file?{width_px:file.width,height_px:file.height}:{})});
  const stamp=state.mapEditStamp=crypto.randomUUID();
  state.revision=revision+1;
  const wrote="EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data->>'$.mapEditStamp'=?)";
  const guardReference=deleting||changingRoom;
  const writes=[db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=?
    AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
    ${previous?'AND EXISTS(SELECT 1 FROM scene_maps WHERE campaign=? AND map=? AND data=?)':''}
    ${deleting?'':'AND EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=?)'}
    ${guardReference?'AND '+referenced:''}`)
    .bind(JSON.stringify(state),c,scene,c,account,m.revision,...(previous?[c,id,previous.data]:[]),
      ...(deleting?[]:[c,location]),...(guardReference?[c,id,c,id,c,id,id,id,id]:[]))];
  if(deleting){
    writes.push(db.prepare(`DELETE FROM scene_player_maps WHERE campaign=? AND map=? AND ${wrote}`).bind(c,id,c,stamp),
      db.prepare(`DELETE FROM scene_maps WHERE campaign=? AND map=? AND ${wrote}`).bind(c,id,c,stamp));
  }else if(previous){
    writes.push(db.prepare(`UPDATE scene_maps SET location=?,asset=?,data=? WHERE campaign=? AND map=? AND ${wrote}`)
      .bind(location,asset,record,c,id,c,stamp));
  }else writes.push(db.prepare(`INSERT INTO scene_maps SELECT ?,?,?,?,? WHERE ${wrote}`).bind(c,id,location,asset,record,c,stamp));
  if(file)writes.push(db.prepare(`INSERT INTO scene_player_maps SELECT ?,?,?,'image/png' WHERE ${wrote}
    ON CONFLICT(campaign,map) DO UPDATE SET object_key=excluded.object_key`).bind(c,id,file.object_key,c,stamp));
  if(previous&&(deleting||changingRoom||changingAsset||input.useAsCover===false)){
    writes.push(db.prepare(`UPDATE location_directory SET master_view=json_set(master_view,'$.cover_asset_id',NULL)
      WHERE campaign=? AND location=? AND CAST(master_view->>'$.cover_asset_id' AS INTEGER)=? AND ${wrote}`)
      .bind(c,previous.location,previous.asset,c,stamp));
  }
  if(!deleting&&input.useAsCover===true)writes.push(db.prepare(`UPDATE location_directory SET master_view=json_set(master_view,'$.cover_asset_id',?)
    WHERE campaign=? AND location=? AND ${wrote}`).bind(asset,c,location,c,stamp));
  writes.push(db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${wrote}`).bind(c,account,'map.'+operation+'/'+id,c,stamp));
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes)fail(409,guardReference?'MAP_REFERENCED':'STALE_EDITOR');
  return {id,revision:state.revision};
}
