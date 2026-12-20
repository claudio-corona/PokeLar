import {fail,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';
import {validateTarget,type DiscoveryState} from './location-discovery.ts';

type Row=Record<string,unknown>;
type State=DiscoveryState&{revision:number;links?:Row[]};

export async function saveLocationLink(db:D1Database,m:Member,account:string,body:Row,scene:string){
  const c=m.campaignId,{operation,fields}=body,requested=body.id??null;
  if((operation!=='create'&&operation!=='patch'&&operation!=='delete')||
    (operation==='create'?requested!==null:!entityId(requested))||
    !(entityRecord(fields)||operation==='delete'&&fields===undefined))fail(400,'INVALID_LINK');
  const input=(fields??{}) as Row;
  if(operation==='delete'&&Object.keys(input).length)fail(400,'INVALID_LINK');
  const state=JSON.parse(scene) as State;
  const links=state.links??[];
  const old=links.find(link=>Number(link.id)===requested);
  if(requested!==null&&!old)fail(404,'LINK_NOT_FOUND');
  const id=requested??crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  if(operation==='delete'){
    state.links=links.filter(link=>link!==old);
    state.visibility=state.visibility?.filter(entry=>Number(entry.link_id)!==id);
  }else{
    const row:Row={...old,id};
    const ends=[];
    for(const side of ['from','to']){
      const changes=input[side];
      if(changes!==undefined&&!entityRecord(changes))fail(400,'INVALID_LINK_ENDPOINT');
      const endpoint=changes as Row|undefined;
      const number=(field:string,column:string)=>{
        if(endpoint&&Object.hasOwn(endpoint,field))return endpoint[field];
        return row[side+'_'+column]==null?null:Number(row[side+'_'+column]);
      };
      const locationId=number('locationId','location_id'),mapId=number('mapId','map_id');
      const x=number('x','x'),y=number('y','y');
      const isCoordinate=(v:unknown):v is number|null=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
      if(!entityId(locationId)||mapId!==null&&!entityId(mapId)||!isCoordinate(x)||!isCoordinate(y)||
        (x===null)!==(y===null)||mapId===null&&x!==null)fail(400,'INVALID_LINK_ENDPOINT');
      const end={locationId,mapId,x,y};
      const columns={location_id:locationId,map_id:mapId,x,y};
      for(const [column,value] of Object.entries(columns)){
        const key=side+'_'+column;
        if(old?.controller_poi_id!=null&&(old[key]==null?null:Number(old[key]))!==value)
          fail(409,'LINK_CONTROLLED_BY_DOOR','Scollega la porta prima di cambiare gli estremi.');
        row[key]=value;
      }
      await validateTarget(db,c,state,end);
      ends.push(end);
    }
    if(JSON.stringify(ends[0])===JSON.stringify(ends[1]))fail(400,'IDENTICAL_ENDPOINTS');
    for(const [key,column,limit] of [['name','name',160],['linkType','link_type',80],['requirementsNote','requirements_note',16000]] as const){
      const value=Object.hasOwn(input,key)?input[key]:row[column]??null;
      if(value===null&&key!=='name'){row[column]=null;continue;}
      if(typeof value!=='string'||value.length>limit||key==='name'&&!value.trim())fail(400,'INVALID_LINK_TEXT');
      row[column]=value.trim()||null;
    }
    for(const [key,column,initial] of [['bidirectional','is_bidirectional',true],['defaultVisible','default_visible',false],
      ['requiresMasterApproval','requires_master_approval',true]] as const){
      const value=Object.hasOwn(input,key)?input[key]:old?Number(old[column])===1:initial;
      if(typeof value!=='boolean')fail(400,'INVALID_LINK_FLAG');
      row[column]=Number(value);
    }
    const level=input.minAccessLevel??Number(row.min_access_level??0);
    const access=input.accessState??row.access_state??'blocked';
    if(typeof level!=='number'||!Number.isInteger(level)||level<0||level>3||
      (access!=='available'&&access!=='blocked'))fail(400,'INVALID_LINK_ACCESS');
    row.min_access_level=level;
    row.access_state=old?.controller_poi_id!=null?old.access_state:access;
    state.links=old?links.map(link=>link===old?row:link):[...links,row];
  }
  state.revision++;
  const [changed]=await db.batch([
    db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      ${operation==='delete'?`AND NOT EXISTS(SELECT 1 FROM scene_move_receipts WHERE campaign=? AND link_id=?)`:''}`)
      .bind(JSON.stringify(state),c,scene,c,account,m.revision,...(operation==='delete'?[c,id]:[])),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(c,account,'link.'+operation+'/'+id),
    db.prepare("UPDATE scene_move_receipts SET status='cancelled' WHERE campaign=? AND link_id=? AND status='pending' AND changes()=1")
      .bind(c,id)
  ]);
  if(!changed.meta.changes)fail(409,operation==='delete'?'LINK_REFERENCED':'STALE_EDITOR');
  return {id,revision:state.revision};
}
