import {machineryAssetId} from './machinery.ts';
import {entityConfig,entityId as isId,entityRecord} from './entity-config.ts';
import {bag,returnComponent,snapshot as inventorySnapshot,type ComponentSnapshot} from './inventory.ts';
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
  model_id:number;poi_id:number|null;state:States;installed?:Record<string,number>;installedComponents?:Record<string,ComponentSnapshot>};
type Scene={revision:number;pois:{id:number;name:string;location_id:number}[];
  links:{id:number;name:string;from_location_id:number;to_location_id:number;controller_poi_id:number|null;access_state:string}[]};

const conflict=()=>fail(409,'ENTITY_CHANGED','Entità modificata. Aggiorna i dati.');
const newId=()=>crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
const masterGuard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;
const freePoi=`(? IS NULL OR (EXISTS(SELECT 1 FROM scene_master_state s,json_each(s.data,'$.pois') j
  WHERE s.campaign=? AND j.value->>'$.id'=?)
  AND NOT EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND record->>'$.poi_id'=? AND entity<>?)))`;

async function checkMachineImage(db:D1Database,campaign:string,config:Entity['config'],previous?:Entity['config']){
  const url=entityRecord(config.machinery)?config.machinery.backgroundImageUrl:null;
  if(url==null||entityRecord(previous?.machinery)&&previous.machinery.backgroundImageUrl===url)return;
  const id=machineryAssetId(url);
  if(!id||!await db.prepare('SELECT 1 FROM scene_machinery_media WHERE campaign=? AND asset=?')
    .bind(campaign,id).first())fail(400,'MACHINE_BACKGROUND_NOT_AVAILABLE');
}

function newModel(input:Record<string,unknown>,id=newId()){
  const category=input.category;
  if(typeof category!=='string'||!Object.hasOwn(categories,category))fail(400,'INVALID_ENTITY_CATEGORY');
  const cat=category as Entity['category'];
  const defaults=Object.fromEntries(Object.entries(dimensions[cat]).map(([key,values])=>[key,values[0]]));
  return {id,category:cat,revision:0,config:entityConfig(input.config),initialState:nextState(cat,defaults,input.initialState)};
}

async function createEntity(db:D1Database,c:string,actor:unknown[],body:Record<string,unknown>){
  const id=newId(),poi=body.poiId??null;
  if(poi!==null&&!isId(poi))fail(400,'INVALID_ENTITY_POI');
  const writes:D1PreparedStatement[]=[];
  if(body.action==='model_create'){
    const model=newModel(body,id);
    await checkMachineImage(db,c,model.config);
    writes.push(db.prepare(`INSERT INTO scene_entity_models SELECT ?,?,? WHERE ${masterGuard}`)
      .bind(c,id,JSON.stringify(model),...actor));
  }else{
    const embedded=body.newModel;
    if((embedded===undefined)===!isId(body.modelId)||embedded!==undefined&&!entityRecord(embedded))
      fail(400,'INVALID_ENTITY_MODEL');
    const stored=embedded===undefined?await db.prepare('SELECT record FROM scene_entity_models WHERE campaign=? AND entity=?')
      .bind(c,body.modelId).first<string>('record'):null;
    if(embedded===undefined&&!stored)fail(404,'ENTITY_MODEL_NOT_AVAILABLE');
    const model=stored?JSON.parse(stored) as ReturnType<typeof newModel>:newModel(embedded as Record<string,unknown>);
    const config=body.config===undefined?model.config:entityConfig(body.config);
    if(!stored)await checkMachineImage(db,c,model.config);
    if(body.config!==undefined)await checkMachineImage(db,c,config,stored?model.config:undefined);
    const initialState=nextState(model.category,model.initialState,body.initialState);
    const instance={id,model_id:model.id,category:model.category,poi_id:poi,revision:0,config,initialState,state:initialState};
    const location=[poi,c,poi,c,poi,id];
    if(!stored)writes.push(db.prepare(`INSERT INTO scene_entity_models SELECT ?,?,?
      WHERE ${masterGuard} AND ${freePoi}`).bind(c,model.id,JSON.stringify(model),...actor,...location));
    writes.push(db.prepare(`INSERT INTO scene_entity_instances SELECT ?,?,? WHERE ${stored?
      `${masterGuard} AND ${freePoi} AND EXISTS(SELECT 1 FROM scene_entity_models WHERE campaign=? AND entity=? AND record=?)`:
      'changes()=1'}`).bind(c,id,JSON.stringify(instance),...(stored?[...actor,...location,c,model.id,stored]:[])));
  }
  writes.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(c,actor[1],'entity.'+body.action+'/'+id));
  const result=await db.batch(writes);
  if(!result[result.length-2].meta.changes)conflict();
  return {id};
}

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

const ordinaryDistribution=`NOT EXISTS(SELECT 1 FROM scene_distribution_stations
  WHERE campaign=? AND entity_id=? AND legacy_source IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM scene_distribution_stock
  WHERE campaign=? AND entity_id=? AND legacy_source IS NOT NULL)`;

async function duplicateInstance(db:D1Database,actor:[string,string,string],source:Entity,record:string,body:Record<string,unknown>){
  const [campaign,account]=actor,id=newId(),poi=body.poiId??null;
  if(poi!==null&&!isId(poi))fail(400,'INVALID_ENTITY_POI');
  const name=body.name??source.config.name;
  if(typeof name!=='string'||!name.trim()||name.length>160)fail(400,'INVALID_ENTITY_TEXT');
  const copy={id,model_id:source.model_id,category:source.category,poi_id:poi,revision:0,
    config:{...source.config,name:name.trim(),masterNotes:''},initialState:source.initialState,state:source.initialState};
  const distribution=source.category==='distribution';
  const distributionArgs=distribution?[campaign,source.id,campaign,source.id]:[];
  const writes=[
    db.prepare(`INSERT INTO scene_entity_instances SELECT ?,?,? WHERE ${masterGuard} AND ${freePoi}
      AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)
      ${distribution?'AND '+ordinaryDistribution:''}`)
      .bind(campaign,id,JSON.stringify(copy),...actor,poi,campaign,poi,campaign,poi,id,campaign,source.id,record,...distributionArgs),
    db.prepare("INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1")
      .bind(campaign,account,'entity.instance_duplicate/'+id)
  ];
  if(distribution)writes.push(
    db.prepare(`INSERT INTO scene_distribution_stations(campaign,entity_id,operations_json,accept_unlisted)
      SELECT campaign,?,operations_json,accept_unlisted FROM scene_distribution_stations
      WHERE campaign=? AND entity_id=? AND changes()=1`).bind(id,campaign,source.id),
    db.prepare(`INSERT INTO scene_distribution_stock(id,campaign,entity_id,item_id,stock_qty,available,buy_price,sell_price,delivery)
      SELECT max(coalesce((SELECT max(id) FROM scene_distribution_stock WHERE campaign=?),0),4294967296)
        + row_number() OVER (ORDER BY id),campaign,?,item_id,stock_qty,available,buy_price,sell_price,delivery
      FROM scene_distribution_stock WHERE campaign=? AND entity_id=? AND changes()=1`).bind(campaign,id,campaign,source.id)
  );
  const [added]=await db.batch(writes);
  if(!added.meta.changes){
    if(distribution&&!await db.prepare(`SELECT 1 WHERE ${ordinaryDistribution}`).bind(...distributionArgs).first())
      fail(409,'LEGACY_DISTRIBUTION_READ_ONLY','Completa prima la riconciliazione della distribuzione.');
    conflict();
  }
  return {id};
}

async function deleteEntity(db:D1Database,actor:[string,string,string],entity:Entity,record:string,body:Record<string,unknown>,
  onInventoryChanged:(trainerId:string)=>void){
  const [campaign,account]=actor,id=entity.id;
  const statements:D1PreparedStatement[]=[];
  const model=body.action==='model_delete';
  const table=model?'scene_entity_models':'scene_entity_instances';
  let recipient:string|undefined;
  if(model&&body.replacementModelId!==undefined){
    const replacement=body.replacementModelId;
    if(!isId(replacement)||replacement===id)fail(400,'INVALID_REPLACEMENT_MODEL');
    statements.push(db.prepare(`UPDATE scene_entity_instances SET record=json_set(record,
      '$.model_id',?,'$.revision',CAST(record->>'$.revision' AS INTEGER)+1)
      WHERE campaign=? AND CAST(record->>'$.model_id' AS INTEGER)=? AND ${masterGuard}
      AND EXISTS(SELECT 1 FROM scene_entity_models WHERE campaign=? AND entity=? AND record=?)
      AND EXISTS(SELECT 1 FROM scene_entity_models WHERE campaign=? AND entity=? AND record->>'$.category'=?)`)
      .bind(replacement,campaign,id,...actor,campaign,id,record,campaign,replacement,entity.category));
  }
  const distribution=!model&&entity.category==='distribution';
  const distributionArgs=distribution?[campaign,id,campaign,id]:[];
  const slots=Object.entries(entity.installed??{});
  if(!model&&slots.length){
    const trainer=body.recipientTrainerId;
    if(!isId(trainer))fail(400,'MACHINE_COMPONENT_RECIPIENT_REQUIRED');
    recipient=String(trainer);
    const current=await bag(db,campaign,recipient);
    for(const [slot,itemId] of slots){
      const parts=entity.installedComponents;
      if(!parts||!Object.hasOwn(parts,slot)||parts[slot].itemId!==itemId)fail(409,'MACHINE_COMPONENT_UNAVAILABLE');
      returnComponent(current,parts[slot]);
    }
    const next=await inventorySnapshot(current);
    statements.push(db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND token=? AND ${masterGuard}
      AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)
      AND EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG')
      AND NOT EXISTS(SELECT 1 FROM audio_encounters e JOIN audio_participants a ON a.campaign=e.campaign AND a.battle=e.id
        WHERE e.campaign=? AND a.trainer=? AND e.status IN ('active','paused'))`)
      .bind(next.items,next.token,campaign,trainer,current.token,...actor,campaign,id,record,campaign,trainer,campaign,trainer));
  }
  const removedIndex=statements.length;
  statements.push(db.prepare(`DELETE FROM ${table} WHERE campaign=? AND entity=? AND record=? AND ${masterGuard}
    ${recipient?'AND changes()=1':''}
    ${model?`AND NOT EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND CAST(record->>'$.model_id' AS INTEGER)=?)`:''}
    ${distribution?'AND '+ordinaryDistribution:''}`)
    .bind(campaign,id,record,...actor,...(model?[campaign,id]:[]),...distributionArgs));
  statements.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(campaign,account,'entity.'+body.action+'/'+id));
  const result=await db.batch(statements);
  if(!result[removedIndex].meta.changes){
    if(distribution&&!await db.prepare(`SELECT 1 WHERE ${ordinaryDistribution}`).bind(...distributionArgs).first())
      fail(409,'LEGACY_DISTRIBUTION_READ_ONLY','Completa prima la riconciliazione della distribuzione.');
    fail(409,'ENTITY_DELETE_CONFLICT','Entità modificata, modello ancora in uso o destinatario non disponibile.');
  }
  if(!model){
    const affected=await db.prepare(`SELECT DISTINCT trainer_id FROM scene_entity_operations
      WHERE campaign=? AND entity_id=? AND status='cancelled' AND inventory_id IS NOT NULL`)
      .bind(campaign,id).all<{trainer_id:number}>();
    const trainers=new Set(affected.results.map(row=>String(row.trainer_id)));
    if(recipient)trainers.add(recipient);
    for(const trainer of trainers)onInventoryChanged(trainer);
  }
  return {id};
}

export async function masterEntities(db:D1Database,member:Member,account:string,req:Request,onInventoryChanged:(trainerId:string)=>void,onSceneChanged:()=>void){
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
      instances:instances.results.map(row=>{
        const {installedComponents,...entity}=JSON.parse(row.record) as Entity;
        return {...entity,location_id:pois.find(p=>Number(p.id)===Number(entity.poi_id))?.location_id??null};
      }),pois,links:scene.links,componentRecipients:recipients.results};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const body=await req.json().catch(()=>null) as Record<string,unknown>|null;
  const actor:[string,string,string]=[c,account,member.revision];
  if(body?.action==='model_create'||body?.action==='instance_create'){
    const created=await createEntity(db,c,actor,body);
    if(body.action==='instance_create'&&body.poiId!=null)onSceneChanged();
    return created;
  }
  if(body?.action!=='door_link'&&body?.action!=='instance_update'&&body?.action!=='remove_component'&&body?.action!=='model_update'&&
    body?.action!=='model_delete'&&body?.action!=='instance_delete'&&body?.action!=='instance_duplicate')
    fail(501,'ENTITY_ACTION_NOT_MIGRATED');
  const {id,expectedRevision}=body;
  if(!isId(id)||!(typeof expectedRevision==='number'&&Number.isSafeInteger(expectedRevision)&&expectedRevision>=0))fail(400,'INVALID_ENTITY_ID');
  const table=(body.action==='model_update'||body.action==='model_delete')?'scene_entity_models':'scene_entity_instances';
  const stored=await db.prepare(`SELECT record FROM ${table} WHERE campaign=? AND entity=?`)
    .bind(c,id).first<{record:string}>();
  if(!stored)fail(404,'ENTITY_NOT_AVAILABLE');
  const entity=JSON.parse(stored.record) as Entity;
  if(Number(entity.revision)!==expectedRevision)conflict();
  if(body.action==='instance_duplicate'){
    const copy=await duplicateInstance(db,actor,entity,stored.record,body);
    if(body.poiId!=null)onSceneChanged();
    return copy;
  }
  if(body.action==='model_delete'||body.action==='instance_delete'){
    const removed=await deleteEntity(db,actor,entity,stored.record,body,onInventoryChanged);
    if(body.action==='instance_delete'&&entity.poi_id!=null)onSceneChanged();
    return removed;
  }
  const master=masterGuard;

  if(body.action==='remove_component'){
    const {slotId,recipientTrainerId}=body;
    if(typeof slotId!=='string'||!isId(recipientTrainerId))fail(400,'INVALID_COMPONENT_REMOVAL');
    const parts=entity.installedComponents;
    if(entity.category!=='machine'||entity.poi_id==null||!parts||!Object.hasOwn(parts,slotId)||
      !entity.installed||!Object.hasOwn(entity.installed,slotId)||parts[slotId].itemId!==entity.installed[slotId])
      fail(409,'MACHINE_COMPONENT_UNAVAILABLE','Componente installato non disponibile.');
    const current=await bag(db,c,String(recipientTrainerId));
    returnComponent(current,parts[slotId]);
    const next=await inventorySnapshot(current);
    delete parts[slotId];
    delete entity.installed[slotId];
    entity.revision=expectedRevision+1;
    const updated=await db.batch([
      db.prepare(`UPDATE scene_entity_instances SET record=? WHERE campaign=? AND entity=? AND record=? AND ${master}
        AND EXISTS(SELECT 1 FROM scene_master_state s, json_each(s.data,'$.pois') j
          JOIN scene_positions p ON p.campaign=s.campaign AND p.location=j.value->>'$.location_id'
          JOIN trainers t ON t.campaign=p.campaign AND t.id=p.trainer
          JOIN bags b ON b.campaign=p.campaign AND b.trainer=p.trainer
          WHERE s.campaign=? AND j.value->>'$.id'=? AND p.trainer=? AND t.trainerType='PG' AND b.token=?
          AND NOT EXISTS(SELECT 1 FROM audio_encounters e JOIN audio_participants a ON a.campaign=e.campaign AND a.battle=e.id
            WHERE e.campaign=p.campaign AND a.trainer=p.trainer AND e.status IN ('active','paused')))`)
        .bind(JSON.stringify(entity),c,id,stored.record,c,account,member.revision,c,entity.poi_id,recipientTrainerId,current.token),
      db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
        .bind(next.items,next.token,c,recipientTrainerId),
      db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
        .bind(c,account,'entity.component.remove/'+id+'/'+slotId+'/'+recipientTrainerId)
    ]);
    if(!updated[0].meta.changes)fail(409,'MACHINE_COMPONENT_CHANGED','Entità, Borsa o posizione del destinatario cambiate.');
    onInventoryChanged(String(recipientTrainerId));
    return {id};
  }

  let changedLink:number|null=null;
  const checks:string[]=[],params:unknown[]=[];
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
    if(body.config!==undefined&&!sameValue(body.config,entity.config)){
      const config=entityConfig(body.config,entity.installed);
      await checkMachineImage(db,c,config,entity.config);
      entity.config=config;
    }
    entity.initialState=nextState(entity.category,entity.initialState,body.initialState);
    if(body.action==='instance_update'){
      entity.state=nextState(entity.category,entity.state,body.state);
      if(body.modelId!==undefined&&body.modelId!==Number(entity.model_id)){
        if(!isId(body.modelId))fail(400,'INVALID_ENTITY_MODEL');
        checks.push("EXISTS(SELECT 1 FROM scene_entity_models WHERE campaign=? AND entity=? AND record->>'$.category'=?)");
        params.push(c,body.modelId,entity.category);
        entity.model_id=body.modelId;
      }
      const poi=body.poiId;
      if(poi!==undefined&&poi!==(entity.poi_id===null?null:Number(entity.poi_id))){
        if(poi!==null&&!isId(poi))fail(400,'INVALID_ENTITY_POI');
        if(entity.category==='container'&&entity.poi_id!==null){
          checks.push('NOT EXISTS(SELECT 1 FROM scene_loot WHERE campaign=? AND poi_id=? AND is_collected=0)');
          params.push(c,entity.poi_id);
        }
        checks.push(freePoi,`NOT EXISTS(SELECT 1 FROM scene_master_state s,json_each(s.data,'$.links') j
          WHERE s.campaign=? AND j.value->>'$.controller_poi_id'=?)`);
        params.push(poi,c,poi,c,poi,id,c,entity.poi_id);
        entity.poi_id=poi;
      }
    }
  }
  entity.revision=expectedRevision+1;

  const writes:D1PreparedStatement[]=[];
  if(changedLink!==null){
    writes.push(db.prepare(`UPDATE scene_master_state SET data=? WHERE campaign=? AND data=? AND ${master}
      AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)`)
      .bind(JSON.stringify(scene),c,snapshot.data,c,account,member.revision,c,id,stored.record));
  }
  writes.push(db.prepare(`UPDATE ${table} SET record=? WHERE campaign=? AND entity=? AND record=?
    ${changedLink!==null?'AND changes()=1':`AND ${master}`}
    ${checks.map(check=>'AND '+check).join(' ')}`)
    .bind(JSON.stringify(entity),c,id,stored.record,...(changedLink===null?actor:[]),...params));
  writes.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(c,account,'entity.'+body.action+'/'+id));
  if(changedLink!==null)writes.push(db.prepare(`UPDATE scene_move_receipts SET status='cancelled'
    WHERE campaign=? AND link_id=? AND status='pending' AND changes()=1`).bind(c,changedLink));
  const results=await db.batch(writes);
  if(!results[changedLink===null?0:1].meta.changes)conflict();
  if(body.action==='instance_update'||body.action==='door_link')onSceneChanged();
  return {id};
}
