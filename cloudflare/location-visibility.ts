import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';

type Row=Record<string,unknown>;
type Target='location'|'map'|'area'|'poi'|'link'|'position';
type VisibilityState={revision:number;visibility?:Row[];areas?:Row[];pois?:Row[];links?:Row[];positions?:Row[]};
const families={area:'areas',poi:'pois',link:'links',position:'positions'} as const;
const stale=()=>fail(409,'SCENE_CHANGED','Scena modificata. Aggiorna i dati.');

export async function changeVisibility(db:D1Database,m:Member,account:string,input:unknown,onChange:()=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(!entityRecord(input))fail(400,'INVALID_VISIBILITY');
  const {type,id,viewerId,visibility,anonymousKind,expectedRevision}=input;
  const kind=type==='mask'?'position':input.kind;
  if(!entityId(id)||viewerId!==null&&!entityId(viewerId)||!Number.isSafeInteger(expectedRevision)||
    typeof kind!=='string'||kind!=='location'&&kind!=='map'&&!Object.hasOwn(families,kind))
    fail(400,'INVALID_VISIBILITY');
  if(type==='mask'){
    if(viewerId===null||typeof input.masked!=='boolean')fail(400,'INVALID_MASK');
  }else if(type!=='visibility'||visibility!=='hidden'&&visibility!=='identified'&&!(kind==='position'&&visibility==='unknown')||
    anonymousKind!=null&&(kind!=='position'||visibility!=='unknown'||!(anonymousKind==='presence'||anonymousKind==='person'||anonymousKind==='pokemon')))
    fail(400,'INVALID_VISIBILITY');

  const c=m.campaignId,target=kind as Target;
  const snapshot=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(c).first<string>('data');
  if(!snapshot)fail(409,'RUNTIME_NOT_READY');
  const state=JSON.parse(snapshot) as VisibilityState;
  if(state.revision!==expectedRevision)stale();
  const visibilityRows=state.visibility??(state.visibility=[]);
  const targetColumn=target+'_id';
  const aclRows=visibilityRows.filter(row=>Number(row[targetColumn])===id);
  const location=target==='location'?await db.prepare('SELECT master_view FROM location_directory WHERE campaign=? AND location=?')
    .bind(c,id).first<string>('master_view'):null;
  const map=target==='map'?await db.prepare('SELECT data FROM scene_maps WHERE campaign=? AND map=?')
    .bind(c,id).first<string>('data'):null;
  const external=location??map;
  const row:Row|undefined=target==='location'||target==='map'?(external?JSON.parse(external):undefined):
    state[families[target]]?.find(value=>Number(value.id)===id);
  if(!row)fail(404,'VISIBILITY_TARGET_NOT_FOUND');

  const viewers=viewerId!==null||target==='position'&&visibility==='identified'
    ?(await db.prepare(`SELECT id FROM trainers WHERE campaign=? AND trainerType='PG' AND (? IS NULL OR id=?)`)
      .bind(c,viewerId,viewerId).all<{id:number}>()).results:[];
  if(viewerId!==null&&!viewers.length)fail(404,'VIEWER_NOT_FOUND');
  const aclFor=(trainer:number)=>{
    const existing=aclRows.find(entry=>Number(entry.viewer_trainer_id)===trainer);
    if(existing)return existing;
    const entry={[targetColumn]:id,viewer_trainer_id:trainer};
    visibilityRows.push(entry);
    return entry as Row;
  };

  const hidden=visibility==='hidden';
  const discovery=target==='location'||target==='area';
  if(type==='mask')aclFor(Number(viewerId)).identity_masked=Number(input.masked);
  else if(viewerId!==null){
    const acl=aclFor(Number(viewerId));
    acl.visibility=visibility;
    acl.anonymous_kind_override=anonymousKind??null;
    acl.discovery_blocked_override=discovery?Number(hidden):null;
    if(target==='position'&&visibility==='identified')acl.identity_known=1;
  }else{
    if(target==='position'){
      row.default_visibility=visibility;
      if(anonymousKind!=null)row.anonymous_kind=anonymousKind;
    }else row[target==='location'?'is_secret':'default_visible']=Number(target==='location'?hidden:!hidden);
    if(discovery)row.discovery_blocked=Number(hidden);
    if(target==='map')row.live_hidden=Number(hidden);
    for(const entry of aclRows){
      entry.visibility=null;
      entry.anonymous_kind_override=null;
      entry.discovery_blocked_override=null;
    }
    for(const viewer of viewers)aclFor(viewer.id).identity_known=1;
  }
  state.revision++;
  const master=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;
  const externalGuard=target==='map'?'EXISTS(SELECT 1 FROM scene_maps WHERE campaign=? AND map=? AND data=?)':
    target==='location'?'EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=? AND master_view=?)':'1';
  const writes=[db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=? AND ${master}
    AND ${externalGuard} AND (? IS NULL OR EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG'))`)
    .bind(JSON.stringify(state),c,snapshot,c,account,m.revision,...(external?[c,id,external]:[]),viewerId,c,viewerId)];

  if(target==='location'){
    if(viewerId===null){
      writes.push(db.prepare('UPDATE location_directory SET master_view=? WHERE campaign=? AND location=? AND changes()=1')
        .bind(JSON.stringify(row),c,id));
      writes.push(db.prepare('DELETE FROM scene_location_acl WHERE campaign=? AND location=? AND changes()=1').bind(c,id));
    }else writes.push(db.prepare(`INSERT INTO scene_location_acl SELECT ?,?,?,? WHERE changes()=1
      ON CONFLICT(campaign,trainer,location) DO UPDATE SET allowed=excluded.allowed`)
      .bind(c,viewerId,id,Number(!hidden&&Number(row.is_published)===1)));
  }
  if(target==='map'&&viewerId===null)writes.push(db.prepare('UPDATE scene_maps SET data=? WHERE campaign=? AND map=? AND changes()=1')
    .bind(JSON.stringify(row),c,id));
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes)stale();
  onChange();
  return {revision:state.revision};
}
