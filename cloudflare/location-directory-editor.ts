import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

const environments=['city','city-steel','plain','forest','forest-poison','water','mountain','mountain-rock','desert','desert-ground','snow'];
const fields={name:'name',publicName:'public_name',category:'category',description:'description',masterNotes:'master_notes'} as const;

const validHierarchy=`NOT EXISTS(WITH RECURSIVE tree(id,parent) AS (
  SELECT location,CASE WHEN location=? THEN ? ELSE CAST(master_view->>'$.parent_id' AS INTEGER) END
  FROM location_directory WHERE campaign=?
), ancestry(child,ancestor) AS (
  SELECT id,parent FROM tree WHERE parent IS NOT NULL
  UNION SELECT a.child,t.parent FROM ancestry a JOIN tree t ON t.id=a.ancestor WHERE t.parent IS NOT NULL
), points(location,map) AS (
  SELECT value->>'$.location_id',value->>'$.map_id' FROM json_each(?,'$.positions')
  UNION ALL SELECT value->>'$.location_id',value->>'$.map_id' FROM json_each(?,'$.areas')
  UNION ALL SELECT value->>'$.location_id',value->>'$.map_id' FROM json_each(?,'$.pois')
  UNION ALL SELECT value->>'$.from_location_id',value->>'$.from_map_id' FROM json_each(?,'$.links')
  UNION ALL SELECT value->>'$.to_location_id',value->>'$.to_map_id' FROM json_each(?,'$.links')
  UNION ALL SELECT target_location,target_map FROM scene_move_receipts WHERE campaign=?
)
SELECT 1 FROM ancestry WHERE child=ancestor
UNION ALL
SELECT 1 FROM points p WHERE p.location IS NOT NULL AND p.map IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM scene_maps m WHERE m.campaign=? AND m.map=CAST(p.map AS INTEGER)
  AND (m.location=CAST(p.location AS INTEGER) OR EXISTS(SELECT 1 FROM ancestry a
    WHERE a.child=CAST(p.location AS INTEGER) AND a.ancestor=m.location))))`;

async function deleteLocation(db:D1Database,m:Member,account:string,id:number,scene:string,revision:number){
  const c=m.campaignId;
  const [changed]=await db.batch([
    db.prepare(`DELETE FROM location_directory WHERE campaign=? AND location=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      AND EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)
      AND NOT EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND CAST(master_view->>'$.parent_id' AS INTEGER)=?)
      AND NOT EXISTS(SELECT 1 FROM scene_maps WHERE campaign=? AND location=?)
      AND NOT EXISTS(SELECT 1 FROM scene_positions WHERE campaign=? AND location=?)
      AND NOT EXISTS(SELECT 1 FROM scene_location_acl WHERE campaign=? AND location=?)
      AND NOT EXISTS(SELECT 1 FROM scene_loot WHERE campaign=? AND location_id=?)
      AND NOT EXISTS(SELECT 1 FROM scene_broadcasts WHERE campaign=? AND location=?)
      AND NOT EXISTS(SELECT 1 FROM scene_move_receipts WHERE campaign=? AND target_location=?)
      AND NOT EXISTS(SELECT 1 FROM scene_entity_operations WHERE campaign=? AND location=?)
      AND NOT EXISTS(SELECT 1 FROM scene_master_state s WHERE s.campaign=? AND (
        EXISTS(SELECT 1 FROM json_each(s.data,'$.positions') WHERE CAST(value->>'$.location_id' AS INTEGER)=?)
        OR EXISTS(SELECT 1 FROM json_each(s.data,'$.areas') WHERE CAST(value->>'$.location_id' AS INTEGER)=?)
        OR EXISTS(SELECT 1 FROM json_each(s.data,'$.pois') WHERE CAST(value->>'$.location_id' AS INTEGER)=?)
        OR EXISTS(SELECT 1 FROM json_each(s.data,'$.links') WHERE ? IN
          (CAST(value->>'$.from_location_id' AS INTEGER),CAST(value->>'$.to_location_id' AS INTEGER)))))`)
      .bind(c,id,c,account,m.revision,c,scene,c,id,c,id,c,id,c,id,c,id,c,id,c,id,c,id,c,id,id,id,id),
    db.prepare("UPDATE scene_master_state SET data=json_set(data,'$.revision',?) WHERE campaign=? AND changes()=1").bind(revision+1,c),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(c,account,'location.delete/'+id)
  ]);
  if(!changed.meta.changes)fail(409,'LOCATION_REFERENCED','Luogo ancora referenziato o scena modificata.');
  return {id,revision:revision+1};
}

export async function saveDirectoryLocation(db:D1Database,m:Member,account:string,body:Record<string,unknown>,scene:string,revision:number){
  const c=m.campaignId,{operation,fields:input}=body,id=body.id??null;
  if(operation==='delete'){
    if(!entityId(id)||input!==undefined&&(!entityRecord(input)||Object.keys(input).length))fail(400,'INVALID_LOCATION');
    return deleteLocation(db,m,account,id,scene,revision);
  }
  if(operation!=='create'&&operation!=='patch')fail(400,'INVALID_LOCATION');
  if(!entityRecord(input)||(operation==='create'?id!==null:!entityId(id)))fail(400,'INVALID_LOCATION');
  const current=id===null?null:await db.prepare('SELECT master_view,player_view FROM location_directory WHERE campaign=? AND location=?')
    .bind(c,id).first<{master_view:string;player_view:string|null}>();
  if(id!==null&&!current)fail(404,'LOCATION_NOT_AVAILABLE');
  const row:Record<string,unknown>=current?JSON.parse(current.master_view):{};
  const parent=Object.hasOwn(input,'parentId')?input.parentId:row.parent_id??null;
  if(parent!==null&&!entityId(parent))fail(400,'INVALID_PARENT');
  const reparent=current&&parent!==(row.parent_id==null?null:Number(row.parent_id));
  const cover=row.cover_asset_id==null?null:Number(row.cover_asset_id);
  const nextCover=Object.hasOwn(input,'coverAssetId')?input.coverAssetId:cover;
  if(nextCover!==null&&!entityId(nextCover))fail(400,'INVALID_PRIVATE_ASSET');
  // Uploaded PNGs have validated dimensions. Imported maps must also have
  // a successfully generated player image, never just an arbitrary R2 key.
  const checkCover=nextCover!==null&&nextCover!==cover;
  const privateAsset=`SELECT 1 FROM scene_map_assets a WHERE a.campaign=? AND a.asset=?
    AND a.mime IN ('image/png','image/jpeg','image/webp') AND (
      EXISTS(SELECT 1 FROM scene_map_uploads u WHERE u.campaign=a.campaign AND u.asset=a.asset
        AND u.width BETWEEN 1 AND 8192 AND u.height BETWEEN 1 AND 8192 AND u.width*u.height<=12000000)
      OR EXISTS(SELECT 1 FROM scene_maps m JOIN scene_player_maps v USING(campaign,map)
        WHERE m.campaign=a.campaign AND m.asset=a.asset))`;
  if(checkCover&&!await db.prepare(privateAsset).bind(c,nextCover).first())fail(409,'INVALID_PRIVATE_ASSET');
  if(nextCover!==cover)row.cover_asset_id=nextCover;
  for(const [key,column] of Object.entries(fields)){
    const value=Object.hasOwn(input,key)?input[key]:row[column]??'';
    const max=key==='category'?80:key==='name'||key==='publicName'?160:16000;
    if(typeof value!=='string'||value.length>max||key==='name'&&!value.trim())fail(400,'INVALID_LOCATION_TEXT');
    row[column]=value.trim();
  }
  for(const [inputKey,column,fallback] of [['isPublished','is_published',false],['isSecret','is_secret',true]] as const){
    const value=Object.hasOwn(input,inputKey)?input[inputKey]:current?Number(row[column])===1:fallback;
    if(typeof value!=='boolean')fail(400,'INVALID_LOCATION_FLAG');
    row[column]=Number(value);
  }
  if(Object.hasOwn(input,'battleEnvironments')){
    const value=input.battleEnvironments;
    if(value!==null&&(!Array.isArray(value)||new Set(value).size!==value.length||
      value.some(item=>typeof item!=='string'||!environments.includes(item))))fail(400,'INVALID_BATTLE_ENVIRONMENTS');
    row.battle_environments_json=value===null?null:JSON.stringify(environments.filter(item=>(value as string[]).includes(item)));
  }
  const sort=input.sortOrder??row.sort_order??0;
  if(typeof sort!=='number'||!Number.isInteger(sort)||Math.abs(sort)>2147483647)fail(400,'INVALID_LOCATION_ORDER');
  const target=id??crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  Object.assign(row,{id:target,parent_id:parent,sort_order:sort,discovery_blocked:row.discovery_blocked??0});
  const player=current?.player_view&&row.is_published===1&&row.is_secret===0&&Number(row.discovery_blocked)===0
    ?JSON.stringify({...JSON.parse(current.player_view),name:row.public_name||row.name,description:row.description}):null;
  const guard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
    AND EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)
    AND (? IS NULL OR EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=?))
    ${checkCover?'AND EXISTS('+privateAsset+')':''}`;
  const args=[c,account,m.revision,c,scene,parent,c,parent,...(checkCover?[c,nextCover]:[])];
  const write=current?db.prepare(`UPDATE location_directory SET sort_order=?,master_view=?,player_view=?
    WHERE campaign=? AND location=? AND master_view=? AND ${guard} ${reparent?'AND '+validHierarchy:''}`)
    .bind(sort,JSON.stringify(row),player,c,target,current.master_view,...args,
      ...(reparent?[target,parent,c,scene,scene,scene,scene,scene,c,c]:[])):
    db.prepare(`INSERT INTO location_directory SELECT ?,?,?,?,NULL WHERE ${guard}`)
      .bind(c,target,sort,JSON.stringify(row),...args);
  const [changed]=await db.batch([write,
    db.prepare("UPDATE scene_master_state SET data=json_set(data,'$.revision',? ) WHERE campaign=? AND changes()=1")
      .bind(revision+1,c),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
      .bind(c,account,'location.'+operation+'/'+target)
  ]);
  if(!changed.meta.changes)fail(409,reparent?'INVALID_HIERARCHY':'STALE_EDITOR');
  return {id:target,revision:revision+1};
}
