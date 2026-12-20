import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

const environments=['city','city-steel','plain','forest','forest-poison','water','mountain','mountain-rock','desert','desert-ground','snow'];
const fields={name:'name',publicName:'public_name',category:'category',description:'description',masterNotes:'master_notes'} as const;

export async function saveDirectoryLocation(db:D1Database,m:Member,account:string,body:Record<string,unknown>,scene:string,revision:number){
  const c=m.campaignId,{operation,fields:input}=body,id=body.id??null;
  if(operation!=='create'&&operation!=='patch')fail(501,'LOCATION_DELETE_NOT_MIGRATED');
  if(!entityRecord(input)||(operation==='create'?id!==null:!entityId(id)))fail(400,'INVALID_LOCATION');
  const current=id===null?null:await db.prepare('SELECT master_view,player_view FROM location_directory WHERE campaign=? AND location=?')
    .bind(c,id).first<{master_view:string;player_view:string|null}>();
  if(id!==null&&!current)fail(404,'LOCATION_NOT_AVAILABLE');
  const row:Record<string,unknown>=current?JSON.parse(current.master_view):{};
  const parent=Object.hasOwn(input,'parentId')?input.parentId:row.parent_id??null;
  if(parent!==null&&!entityId(parent))fail(400,'INVALID_PARENT');
  if(current&&parent!==(row.parent_id==null?null:Number(row.parent_id)))fail(501,'LOCATION_REPARENT_NOT_MIGRATED');
  const cover=row.cover_asset_id==null?null:Number(row.cover_asset_id);
  if(Object.hasOwn(input,'coverAssetId')&&input.coverAssetId!==cover)fail(501,'LOCATION_COVER_NOT_MIGRATED');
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
    AND (? IS NULL OR EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=?))`;
  const args=[c,account,m.revision,c,scene,parent,c,parent];
  const write=current?db.prepare(`UPDATE location_directory SET sort_order=?,master_view=?,player_view=?
    WHERE campaign=? AND location=? AND master_view=? AND ${guard}`)
    .bind(sort,JSON.stringify(row),player,c,target,current.master_view,...args):
    db.prepare(`INSERT INTO location_directory SELECT ?,?,?,?,NULL WHERE ${guard}`)
      .bind(c,target,sort,JSON.stringify(row),...args);
  const [changed]=await db.batch([write,
    db.prepare("UPDATE scene_master_state SET data=json_set(data,'$.revision',? ) WHERE campaign=? AND changes()=1")
      .bind(revision+1,c),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
      .bind(c,account,'location.'+operation+'/'+target)
  ]);
  if(!changed.meta.changes)fail(409,'STALE_EDITOR');
  return {id:target,revision:revision+1};
}
