import {fail,membershipSQL,type Member} from './auth.ts';

const categories={
  terminal:'Terminale',machine:'Macchinario',door:'Porta',container:'Contenitore',other:'Altro',distribution:'Distribuzione'
};
const integrity=['intact','damaged','destroyed'];
const power=['off','on'];
const access=['locked','free'];
const alarm=['off','on'];
const dimensions:Record<keyof typeof categories,Record<string,string[]>>={
  terminal:{integrity,power,access,alarm},machine:{integrity,power,alarm},
  door:{integrity,access,opening:['closed','open'],alarm},container:{integrity,access},
  other:{integrity},distribution:{integrity,power,access}
};

type States=Record<string,string>;
export type Entity={id:number;category:keyof typeof categories;revision:number;config:Record<string,unknown>&{interactions?:unknown[]};initialState:States;
  model_id:number;poi_id:number|null;state:States;installed?:Record<string,number>;installedComponents?:Record<string,unknown>};
type Scene={revision:number;pois:{id:number;name:string;location_id:number}[];
  links:{id:number;name:string;from_location_id:number;to_location_id:number;controller_poi_id:number|null;access_state:string}[]};

const conflict=()=>fail(409,'ENTITY_CHANGED','Entità modificata. Aggiorna i dati.');
const isId=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

export function sameValue(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const left=Object.entries(a),right=b as Record<string,unknown>;
  return left.length===Object.keys(right).length&&left.every(([key,value])=>Object.hasOwn(right,key)&&sameValue(value,right[key]));
}

export function nextState(category:Entity['category'],base:States,patch:unknown){
  if(patch===undefined)return base;
  if(!patch||typeof patch!=='object'||Array.isArray(patch))fail(400,'INVALID_ENTITY_STATE','Stato entità non valido.');
  const fields=dimensions[category];
  for(const [key,value] of Object.entries(patch)){
    if(!Object.hasOwn(fields,key)||!fields[key].includes(value))fail(400,'INVALID_ENTITY_STATE','Stato entità non valido.');
  }
  return {...base,...patch};
}

export async function masterEntities(db:D1Database,member:Member,account:string,req:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const c=member.campaignId;
  const snapshot=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(c).first<{data:string}>();
  if(!snapshot)fail(409,'RUNTIME_NOT_READY','Regia Luoghi non predisposta per questa campagna.');
  const scene=JSON.parse(snapshot.data) as Scene;
  if(req.method==='GET'){
    const [models,instances,rooms,recipients]=await Promise.all([
      db.prepare('SELECT record FROM scene_entity_models WHERE campaign=? ORDER BY entity').bind(c).all<{record:string}>(),
      db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? ORDER BY entity').bind(c).all<{record:string}>(),
      db.prepare("SELECT location,master_view->>'$.name' name FROM location_directory WHERE campaign=?").bind(c)
        .all<{location:number;name:string}>(),
      db.prepare(`SELECT t.id,t.name,p.location locationId FROM scene_positions p JOIN trainers t
        ON t.campaign=p.campaign AND t.id=p.trainer WHERE p.campaign=? AND t.trainerType='PG' AND p.location IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a ON a.campaign=b.campaign AND a.battle=b.id
          WHERE a.campaign=p.campaign AND a.trainer=p.trainer AND b.status IN ('active','paused')) ORDER BY t.name,t.id`).bind(c).all()
    ]);
    const names=new Map(rooms.results.map(row=>[row.location,row.name]));
    const pois=scene.pois.map(p=>({id:p.id,name:p.name,location_id:p.location_id,location_name:names.get(Number(p.location_id))??''}));
    return {ready:true,categories,dimensions,models:models.results.map(row=>JSON.parse(row.record)),
      instances:instances.results.map(row=>JSON.parse(row.record)),pois,links:scene.links,componentRecipients:recipients.results};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const body=await req.json().catch(()=>null) as Record<string,unknown>|null;
  if(body?.action!=='door_link'&&body?.action!=='instance_update')fail(501,'ENTITY_ACTION_NOT_MIGRATED');
  const {id,expectedRevision}=body;
  if(!isId(id)||!(typeof expectedRevision==='number'&&Number.isSafeInteger(expectedRevision)&&expectedRevision>=0))fail(400,'INVALID_ENTITY_ID');
  const stored=await db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?')
    .bind(c,id).first<{record:string}>();
  if(!stored)fail(404,'ENTITY_NOT_AVAILABLE');
  const entity=JSON.parse(stored.record) as Entity;
  if(Number(entity.revision)!==expectedRevision)conflict();
  const master=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;

  let changedLink:number|null=null;
  if(body.action==='door_link'){
    if(entity.category!=='door'||entity.poi_id==null||typeof body.attach!=='boolean'||!isId(body.linkId))
      fail(400,'INVALID_DOOR_LINK');
    const link=scene.links.find(row=>Number(row.id)===body.linkId);
    const poi=scene.pois.find(row=>Number(row.id)===Number(entity.poi_id));
    if(!link||!poi)fail(404,'ENTITY_LINK_NOT_FOUND');
    const attached=link.controller_poi_id!=null&&Number(link.controller_poi_id)===Number(entity.poi_id);
    if(body.attach){
      if(link.controller_poi_id!=null&&!attached)fail(409,'ENTITY_LINK_OCCUPIED','Varco già controllato.');
      if(![Number(link.from_location_id),Number(link.to_location_id)].includes(Number(poi.location_id)))
        fail(409,'ENTITY_LINK_WRONG_ROOM','Porta fuori dal varco.');
    }else if(!attached)fail(409,'ENTITY_LINK_NOT_ATTACHED','Varco non associato.');
    link.controller_poi_id=body.attach?Number(entity.poi_id):null;
    link.access_state='blocked';
    changedLink=Number(link.id);
  }else{
    if(body.config!==undefined&&!sameValue(body.config,entity.config)||
      body.modelId!==undefined&&body.modelId!==Number(entity.model_id)||
      body.poiId!==undefined&&body.poiId!==(entity.poi_id===null?null:Number(entity.poi_id)))
      fail(501,'ENTITY_EDIT_NOT_MIGRATED','In questa versione puoi salvare gli stati dell’entità.');
    entity.state=nextState(entity.category,entity.state,body.state);
    entity.initialState=nextState(entity.category,entity.initialState,body.initialState);
  }
  entity.revision=expectedRevision+1;

  const writes:D1PreparedStatement[]=[];
  if(changedLink!==null){
    writes.push(db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=? AND ${master}
      AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)`)
      .bind(JSON.stringify(scene),c,snapshot.data,c,account,member.revision,c,id,stored.record));
  }
  writes.push(db.prepare(`UPDATE scene_entity_instances SET record=? WHERE campaign=? AND entity=? AND record=?
    ${changedLink!==null?'AND changes()=1':`AND ${master}`}`)
    .bind(JSON.stringify(entity),c,id,stored.record,...(changedLink===null?[c,account,member.revision]:[])));
  writes.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(c,account,'entity.'+body.action+'/'+id));
  if(changedLink!==null)writes.push(db.prepare(`UPDATE scene_move_receipts SET status='cancelled'
    WHERE campaign=? AND link_id=? AND status='pending' AND changes()=1`).bind(c,changedLink));
  const results=await db.batch(writes);
  if(!results[changedLink===null?0:1].meta.changes)conflict();
  return {id};
}
