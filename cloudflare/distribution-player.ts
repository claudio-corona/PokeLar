import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';
import type {Entity} from './entities.ts';
import {appendInventory,bag,snapshot,type ComponentSnapshot} from './inventory.ts';
import {interactionContext} from './locations.ts';
import {MAX_QUANTITY} from '../src/components/entities/distribution/v03/ts/distribution.ts';

type Stock={legacy_source:string|null;id:number;item_id:number;stock_qty:number|null;available:number;delivery:string;revision:number;buy_price:number|null;sell_price:number|null};
type Input={stationId:number;requestKey:string;quantity:number;expectedUnitPrice:number}&
  ({operation:'withdraw'|'purchase';rowId:number;delivery:'bag'}|{operation:'deposit'|'sell';inventoryId:number});
type Receipt={id:number;trainer_id:number;requester:string;context_revision:string;status:string;roll_fingerprint:string;
  config_json:string;position_revision:number;entity_revision:number;location:number;request_key:string};
type CatalogData=Partial<ComponentSnapshot>&{maxUses?:number|null;description?:string|null;imageUrl?:string|null};
type PresentationMeta={slug?:string;category?:string|null;description?:string|null;effect?:string|null;imageUrl?:string|null};
type BootstrapItem={dbId:number;id?:string;imageUrl?:string|null};

function safeItemImage(value:unknown):string|undefined{
  if(typeof value!=='string')return undefined;
  const url=value.trim();
  if(!url)return undefined;
  if(/^\/api\/media\/(?:item|asset)\/[1-9]\d{0,14}$/.test(url))return url;
  if(/^\/assets\//.test(url))return url;
  if(/^https?:\/\//i.test(url))return url;
  return undefined;
}

function cleanText(value:unknown):string|undefined{
  return typeof value==='string'&&value.trim()?value:undefined;
}

async function legacyBootstrapIcons(db:D1Database,media:R2Bucket|undefined,m:Member,account:string){
  const out=new Map<number,BootstrapItem>();
  if(!media)return out;
  const key=await db.prepare("SELECT object_key FROM resources WHERE campaign=? AND account=? AND context=? AND route='/master/bootstrap'")
    .bind(m.campaignId,account,m.revision).first<string>('object_key');
  if(!key)return out;
  const obj=await media.get(key);
  if(!obj)return out;
  const data=await obj.json<{encyclopedias?:{items?:BootstrapItem[]}}>().catch(()=>null);
  for(const item of data?.encyclopedias?.items??[]){
    if(item&&typeof item.dbId==='number')out.set(item.dbId,item);
  }
  return out;
}

function itemPresentation(
  meta:PresentationMeta|undefined,
  fallback:{category?:string|null;description?:string|null;imageUrl?:string|null},
  legacy?:BootstrapItem
){
  const category=cleanText(fallback.category)??cleanText(meta?.category);
  const description=cleanText(meta?.description)??cleanText(fallback.description);
  const effect=cleanText(meta?.effect);
  const legacyUrl=legacy&&(!meta?.slug||legacy.id===meta.slug)?safeItemImage(legacy.imageUrl):undefined;
  const imageUrl=safeItemImage(meta?.imageUrl)??safeItemImage(fallback.imageUrl)??legacyUrl;
  return {
    ...(category?{category}:{}),
    ...(description?{description}:{}),
    ...(effect?{effect}:{}),
    ...(imageUrl?{imageUrl}:{})
  };
}

async function catalogMetadataById(db:D1Database,ids:number[]){
  const unique=[...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
  const out=new Map<number,PresentationMeta>();
  if(!unique.length)return out;
  const {results}=await db.prepare(`SELECT id,
      record->>'$.id' slug,
      record->>'$.category' category,
      record->>'$.description' description,
      record->>'$.effect' effect,
      record->>'$.imageUrl' imageUrl
    FROM catalog_metadata WHERE kind='items' AND id IN (SELECT CAST(value AS INTEGER) FROM json_each(?))`)
    .bind(JSON.stringify(unique)).all<PresentationMeta&{id:number}>();
  for(const row of results)out.set(Number(row.id),row);
  return out;
}
const denied=()=>fail(409,'DISTRIBUTION_NOT_AVAILABLE','Distribuzione o scorta non disponibile.');
const membership=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role=?
  AND (role='master' OR trainerId=?) AND status='active' AND revision=?)`;
const identity=(m:Member,account:string)=>[m.campaignId,account,m.role,m.trainerId,m.revision];
const keyValid=(key:unknown):key is string=>typeof key==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(key);
const publicReceipt=(row:Receipt)=>({id:row.id,status:row.status,requestKey:row.request_key});

async function stationContext(db:D1Database,m:Member,id:number){
  const c=m.campaignId,t=m.trainerId;
  const station=await db.prepare(`SELECT s.revision,s.operations_json,s.accept_unlisted,i.record
    FROM scene_distribution_stations s JOIN scene_entity_instances i ON i.campaign=s.campaign AND i.entity=s.entity_id
    WHERE s.campaign=? AND s.entity_id=? AND s.legacy_source IS NULL`).bind(c,id)
    .first<{revision:number;operations_json:string;accept_unlisted:number;record:string}>();
  if(!station)fail(404,'DISTRIBUTION_NOT_FOUND');
  const entity=JSON.parse(station.record) as Entity;
  if(entity.category!=='distribution'||!entity.poi_id||entity.state.power!=='on'||entity.state.access!=='free'||
    entity.state.integrity==='destroyed')denied();
  const context=await interactionContext(db,m,entity.poi_id!,id);
  const guard=`EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)
    AND EXISTS(SELECT 1 FROM scene_distribution_stations WHERE campaign=? AND entity_id=? AND revision=?)
    AND EXISTS(SELECT 1 FROM scene_positions p JOIN scene_master_state s USING(campaign)
      JOIN trainers t ON t.campaign=p.campaign AND t.id=p.trainer
      WHERE p.campaign=? AND p.trainer=? AND p.location=? AND p.revision=? AND s.data=?
      AND t.powered=1 AND t.trainerType='PG'
      AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a ON a.campaign=b.campaign AND a.battle=b.id
        WHERE b.campaign=p.campaign AND a.trainer=p.trainer AND b.status IN ('active','paused')))`;
  const args=[c,id,station.record,c,id,station.revision,c,t,context.location,context.revision,context.snapshot];
  if(!await db.prepare(`SELECT 1 WHERE ${guard}`).bind(...args).first())denied();
  const configured=JSON.parse(station.operations_json);
  const operations={withdraw:configured.withdraw,deposit:configured.deposit,purchase:configured.purchase,sell:configured.sell};
  return {entity,context,station,guard,args,operations};
}

async function ownedStock(db:D1Database,m:Member,current:Awaited<ReturnType<typeof bag>>){
  const reserved=await db.prepare('SELECT inventory FROM reservations WHERE campaign=? AND trainer=?')
    .bind(m.campaignId,m.trainerId).all<{inventory:number}>();
  const blocked=new Set(reserved.results.map(row=>row.inventory));
  const device=await db.prepare('SELECT device FROM team_settings WHERE campaign=? AND trainer=?')
    .bind(m.campaignId,m.trainerId).first<number>('device');
  const models=await db.prepare(`SELECT i.item,i.inventory FROM scene_loot_catalog i
    WHERE i.item IN (SELECT value FROM json_each(?))
      AND NOT EXISTS(SELECT 1 FROM held_catalog h WHERE campaign=? AND item=i.item AND metadata->>'$.kind'='megaStone')`)
    .bind(JSON.stringify([...new Set(current.items.map(item=>item.itemId).filter(entityId))]),m.campaignId)
    .all<{item:number;inventory:string|null}>();
  const capacities=new Map(models.results.map(row=>[row.item,(JSON.parse(row.inventory??'{}') as CatalogData).maxUses??null]));
  return current.items.filter(item=>item.itemId!==null&&capacities.has(item.itemId)&&item.quantity>0&&
    item.availableQuantity===item.quantity&&!blocked.has(item.dbId)&&item.dbId!==device&&
    !item.usedCount&&!item.units.length&&item.maxUses===capacities.get(item.itemId));
}

async function selection(db:D1Database,m:Member,input:Input,access:Awaited<ReturnType<typeof stationContext>>){
  const c=m.campaignId,t=m.trainerId!;
  const current=await bag(db,c,t);
  const withdrawn='rowId' in input;
  const owned='inventoryId' in input?(await ownedStock(db,m,current)).find(item=>item.dbId===input.inventoryId):null;
  if(!withdrawn&&(!owned||owned.quantity<input.quantity))denied();
  const row=await db.prepare(`SELECT * FROM scene_distribution_stock WHERE campaign=? AND entity_id=?
    AND ${withdrawn?'id':'item_id'}=?`).bind(c,input.stationId,'rowId' in input?input.rowId:owned!.itemId).first<Stock>();
  if(row&&(row.legacy_source!==null||!row.available||row.delivery==='consume'&&withdrawn)||
    !row&&(input.operation!=='deposit'||!access.station.accept_unlisted))denied();
  const itemId=row?.item_id??owned!.itemId!;
  const model=await db.prepare('SELECT name,category,inventory FROM scene_loot_catalog WHERE item=?')
    .bind(itemId).first<{name:string;category:string|null;inventory:string|null}>();
  if(!model)denied();
  const stock=row?row.stock_qty:0;
  const next=stock===null?null:stock+(withdrawn?-input.quantity:input.quantity);
  if(next!==null&&(next<0||next>MAX_QUANTITY))denied();
  const unitPrice=input.operation==='purchase'?row?.buy_price:input.operation==='sell'?row?.sell_price:0;
  if(unitPrice==null||unitPrice!==input.expectedUnitPrice)fail(409,'DISTRIBUTION_PRICE_CHANGED');
  const totalPrice=unitPrice*input.quantity;
  if(!Number.isSafeInteger(totalPrice))fail(400,'INVALID_DISTRIBUTION_PRICE');
  let balance:{before:number;after:number}|null=null;
  if(input.operation==='purchase'||input.operation==='sell'){
    const before=await db.prepare('SELECT pokedollars FROM trainer_balances WHERE campaign=? AND trainer=?')
      .bind(c,t).first<number>('pokedollars');
    if(before===null)fail(409,'TRAINER_BALANCE_NOT_IMPORTED');
    const after=before+(input.operation==='purchase'?-totalPrice:totalPrice);
    if(!Number.isSafeInteger(after)||after<0)fail(409,input.operation==='purchase'?'INSUFFICIENT_FUNDS':'BALANCE_OVERFLOW');
    balance={before,after};
  }
  const binding=await hash(JSON.stringify([row?.id,row?.delivery,row?.available,model,owned]));
  const info=JSON.parse(model!.inventory??'{}') as CatalogData;
  if(withdrawn){
    const meta=await db.prepare(`SELECT record->>'$.description' description,record->>'$.imageUrl' imageUrl
      FROM catalog_metadata WHERE kind='items' AND id=?`).bind(itemId)
      .first<{description:string|null;imageUrl:string|null}>();
    const description=cleanText(meta?.description)??cleanText(info.description);
    const imageUrl=safeItemImage(meta?.imageUrl)??safeItemImage(info.imageUrl);
    appendInventory(current,{...info,itemId,name:model!.name,section:'BORSA',isStackable:info.isStackable??true,
      ...(description?{description}:{}),...(imageUrl?{imageUrl}:{}),...{category:model!.category??'Strumento',isFromItemCatalog:true}},input.quantity,info.maxUses??null);
  }
  else{
    owned!.quantity-=input.quantity;
    owned!.availableQuantity-=input.quantity;
    owned!.useRevision=crypto.randomUUID();
    if(!owned!.quantity)current.items.splice(current.items.indexOf(owned!),1);
  }
  const slotsGuard=row?
    'EXISTS(SELECT 1 FROM scene_distribution_stock WHERE campaign=? AND id=? AND revision=?)':
    'NOT EXISTS(SELECT 1 FROM scene_distribution_stock WHERE campaign=? AND entity_id=? AND item_id=?)';
  const transferGuard=owned?`AND NOT EXISTS(SELECT 1 FROM team_settings WHERE campaign=? AND trainer=? AND device=?)
    AND NOT EXISTS(SELECT 1 FROM held_catalog WHERE campaign=? AND item=? AND metadata->>'$.kind'='megaStone')`:'';
  const args=[c,t,current.token,c,...(row?[row.id,row.revision]:[input.stationId,itemId]),
    ...(owned?[c,t,owned.dbId,c,itemId]:[]),...(balance?[c,t,balance.before]:[])];
  const guard=`EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?) AND ${slotsGuard} ${transferGuard}
    ${balance?'AND EXISTS(SELECT 1 FROM trainer_balances WHERE campaign=? AND trainer=? AND pokedollars=?)':''}`;
  return {row,itemId,stock,next,balance,unitPrice,totalPrice,binding,guard,args,bag:await snapshot(current)};
}

function applyTransaction(db:D1Database,m:Member,account:string,input:Input,plan:Awaited<ReturnType<typeof selection>>,receipt:D1PreparedStatement){
  const c=m.campaignId,t=m.trainerId;
  const stock=plan.row?db.prepare(`UPDATE scene_distribution_stock SET stock_qty=?,revision=revision+1
    WHERE campaign=? AND entity_id=? AND id=? AND changes()=1`).bind(plan.next,c,input.stationId,plan.row.id):
    db.prepare(`INSERT INTO scene_distribution_stock(id,campaign,entity_id,item_id,stock_qty,available)
      SELECT ?,?,?,?,?,1
      WHERE changes()=1`).bind(crypto.getRandomValues(new Uint32Array(1))[0]+4294967296,c,input.stationId,plan.itemId,plan.next);
  return db.batch([receipt,stock,
    db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(plan.bag.items,plan.bag.token,c,t),
    ...(plan.balance?[db.prepare('UPDATE trainer_balances SET pokedollars=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(plan.balance.after,c,t)]:[]),
    db.prepare(`INSERT INTO scene_distribution_history(campaign,id,entity_id,actor_user_id,action,event,created_at)
      SELECT ?,coalesce((SELECT max(id) FROM scene_distribution_history WHERE campaign=?),0)+1,?,?,?,?,datetime('now')
      WHERE changes()=1`).bind(c,c,input.stationId,account,'distribution.'+input.operation,JSON.stringify({
      operation:input.operation,stationId:input.stationId,trainerId:Number(t),itemId:plan.itemId,
      quantity:input.quantity,before:plan.stock,after:plan.next,unitPrice:plan.unitPrice,totalPrice:plan.totalPrice,...(plan.balance?{moneyBefore:plan.balance.before,moneyAfter:plan.balance.after,moneyDelta:plan.balance.after-plan.balance.before}:{})
    }))]);
}

export async function playerDistribution(db:D1Database,m:Member,account:string,req:Request,onInventoryChanged:(trainerId:string)=>void,media?:R2Bucket){
  if(m.role!=='trainer'||!m.trainerId||m.status!=='active')fail(403,'TRAINER_REQUIRED');
  if(req.method!=='POST')fail(405,'METHOD');
  const body:unknown=await req.json().catch(()=>null);
  if(!entityRecord(body))fail(400,'INVALID_DISTRIBUTION');
  const {action,stationId,requestKey,quantity,expectedUnitPrice,operation}=body;
  const c=m.campaignId,t=m.trainerId;
  const read=(key:string)=>db.prepare("SELECT * FROM scene_entity_operations WHERE campaign=? AND trainer_id=? AND request_key=?")
    .bind(c,t,key).first<Receipt&{interaction_type:string}>();
  if(action==='receipt'){
    if(!keyValid(requestKey))fail(400,'INVALID_DISTRIBUTION_RECEIPT');
    const receipt=await read(requestKey);
    if(receipt&&(receipt.requester!==account||receipt.context_revision!==m.revision||receipt.interaction_type!=='distribution'))
      fail(403,'ACTION_DENIED');
    return {requestKey,status:receipt?.status??null};
  }
  if(!entityId(stationId))fail(400,'INVALID_DISTRIBUTION_ID');
  if(action==='catalog'||action==='owned'){
    const access=await stationContext(db,m,stationId);
    if(action==='owned'){
      const owned=await ownedStock(db,m,await bag(db,c,t));
      const meta=await catalogMetadataById(db,owned.map(item=>Number(item.itemId)));
      const bagImage=(item:typeof owned[number])=>safeItemImage((item as {imageUrl?:unknown}).imageUrl);
      const needsLegacy=owned.some(item=>!safeItemImage(meta.get(Number(item.itemId))?.imageUrl)&&!bagImage(item));
      const legacy=needsLegacy?await legacyBootstrapIcons(db,media,m,account):new Map<number,BootstrapItem>();
      return {owned:owned.map(item=>{
        const id=Number(item.itemId);
        return {
          inventoryId:item.dbId,itemId:item.itemId,name:item.name,intact:true,transferableQty:item.quantity,
          ...itemPresentation(meta.get(id),{category:item.category,description:item.description,imageUrl:bagImage(item)},legacy.get(id))
        };
      })};
    }
    const rows=await db.prepare(`SELECT s.id,s.item_id itemId,s.stock_qty stock,s.delivery,s.buy_price buyPrice,s.sell_price sellPrice,i.name,i.category,
      cm.record->>'$.id' slug,cm.record->>'$.category' metaCategory,cm.record->>'$.description' description,
      cm.record->>'$.effect' effect,cm.record->>'$.imageUrl' imageUrl
      FROM scene_distribution_stock s
      JOIN scene_loot_catalog i ON i.item=s.item_id
      LEFT JOIN catalog_metadata cm ON cm.kind='items' AND cm.id=s.item_id
      WHERE s.campaign=? AND s.entity_id=? AND s.available=1 AND s.legacy_source IS NULL ORDER BY s.id`)
      .bind(c,stationId).all<{id:number;itemId:number;stock:number|null;delivery:string;buyPrice:number|null;sellPrice:number|null;
        name:string;category:string|null;slug:string|null;metaCategory:string|null;description:string|null;effect:string|null;imageUrl:string|null}>();
    const needsLegacy=rows.results.some(row=>!safeItemImage(row.imageUrl));
    const legacy=needsLegacy?await legacyBootstrapIcons(db,media,m,account):new Map<number,BootstrapItem>();
    return {stationId,operations:access.operations,items:rows.results.map(({delivery,buyPrice,sellPrice,slug,metaCategory,description,effect,imageUrl,category,...item})=>({
      ...item,
      ...itemPresentation({slug:slug??undefined,category:metaCategory,description,effect,imageUrl},{category},legacy.get(Number(item.itemId))),
      ...(buyPrice===null?{}:{buyPrice}),
      ...(sellPrice===null?{}:{sellPrice}),
      deliveries:delivery==='consume'?[]:['bag']
    }))};
  }
  if(action!=='submit'||!keyValid(requestKey)||!entityId(quantity)||quantity>MAX_QUANTITY||
    typeof expectedUnitPrice!=='number'||!Number.isSafeInteger(expectedUnitPrice)||expectedUnitPrice<0)
    fail(400,'INVALID_DISTRIBUTION_REQUEST');
  const base={stationId,requestKey,quantity,expectedUnitPrice};
  const input:Input=(operation==='withdraw'||operation==='purchase')&&entityId(body.rowId)&&body.delivery==='bag'?
    {...base,operation,rowId:body.rowId,delivery:'bag'}:(operation==='deposit'||operation==='sell')&&entityId(body.inventoryId)?
    {...base,operation,inventoryId:body.inventoryId}:fail(400,'INVALID_DISTRIBUTION_REQUEST');
  const fingerprint=await hash(JSON.stringify(input));
  const duplicate=(row:NonNullable<Awaited<ReturnType<typeof read>>>)=>{
    if(row.requester!==account||row.context_revision!==m.revision||row.interaction_type!=='distribution'||row.roll_fingerprint!==fingerprint)
      fail(409,'REQUEST_KEY_CONFLICT');
    return publicReceipt(row);
  };
  const existing=await read(requestKey);
  if(existing)return duplicate(existing);
  const access=await stationContext(db,m,stationId);
  const mode=access.operations[operation as Input['operation']];
  if(mode!=='free'&&mode!=='request')denied();
  const plan=await selection(db,m,input,access);
  const config=JSON.stringify({receipt:{input,itemId:plan.itemId,binding:plan.binding,policyRevision:access.station.revision}});
  const insert=db.prepare(`INSERT INTO scene_entity_operations(campaign,entity_id,trainer_id,requester,context_revision,
    request_key,interaction_type,entity_revision,location,position_revision,config_json,roll_fingerprint,status)
    SELECT ?,?,?,?,?,?,'distribution',?,?,?,?,?,? WHERE ${access.guard} AND ${membership} AND ${plan.guard}
    ON CONFLICT DO NOTHING`).bind(c,stationId,t,account,m.revision,requestKey,access.entity.revision,access.context.location,
      access.context.revision,config,fingerprint,mode==='free'?'applied':'pending',...access.args,...identity(m,account),...plan.args);
  if(mode==='free'){
    const [changed]=await applyTransaction(db,m,account,input,plan,insert);
    if(changed.meta.changes)onInventoryChanged(t);
  }else await insert.run();
  const saved=await read(requestKey);
  if(!saved)fail(409,'DISTRIBUTION_CHANGED');
  return duplicate(saved);
}

export async function resolveDistribution(db:D1Database,m:Member,account:string,body:Record<string,unknown>,onInventoryChanged:(trainerId:string)=>void){
  const {id,decision}=body;
  if(m.role!=='master'||body.action!=='resolve'||!entityId(id)||(decision!=='approve'&&decision!=='reject'&&decision!=='cancel')||
    body.consume||body.install||Array.isArray(body.effects)&&body.effects.length)fail(400,'INVALID_DISTRIBUTION_DECISION');
  const c=m.campaignId;
  const read=()=>db.prepare("SELECT * FROM scene_entity_operations WHERE campaign=? AND id=? AND interaction_type='distribution'")
    .bind(c,id).first<Receipt>();
  const row=await read();
  if(!row)fail(404,'DISTRIBUTION_REQUEST_NOT_FOUND');
  if(row.status!=='pending')return publicReceipt(row);
  const finish=async(status:'cancelled'|'rejected')=>{
    await db.prepare(`UPDATE scene_entity_operations SET status=? WHERE campaign=? AND id=? AND status='pending' AND ${membership}`)
      .bind(status,c,id,...identity(m,account)).run();
    return publicReceipt((await read())!);
  };
  if(decision!=='approve')return finish(decision==='reject'?'rejected':'cancelled');
  const viewer:Member={...m,role:'trainer',trainerId:String(row.trainer_id),revision:row.context_revision};
  if(!await db.prepare(`SELECT 1 WHERE ${membership}`).bind(...identity(viewer,row.requester)).first())return finish('cancelled');
  const {receipt}=JSON.parse(row.config_json) as {receipt:{input:Input;binding:string;policyRevision:number}};
  const {input}=receipt;
  try{
    const access=await stationContext(db,viewer,input.stationId);
    if(access.context.location!==row.location||access.context.revision!==row.position_revision||
      access.station.revision!==receipt.policyRevision||Number(access.entity.revision)!==row.entity_revision||
      access.operations[input.operation]!=='request')return finish('cancelled');
    const plan=await selection(db,viewer,input,access);
    if(plan.binding!==receipt.binding)return finish('cancelled');
    const update=db.prepare(`UPDATE scene_entity_operations SET status='applied' WHERE campaign=? AND id=? AND status='pending'
      AND ${access.guard} AND ${membership} AND ${membership} AND ${plan.guard}`)
      .bind(c,id,...access.args,...identity(m,account),...identity(viewer,row.requester),...plan.args);
    const [changed]=await applyTransaction(db,viewer,account,input,plan,update);
    if(changed.meta.changes)onInventoryChanged(viewer.trainerId!);
  }catch(error){
    if(error instanceof Response&&[403,404,409].includes(error.status))return finish('cancelled');
    throw error;
  }
  const saved=(await read())!;
  if(saved.status==='pending')fail(409,'DISTRIBUTION_CHANGED');
  return publicReceipt(saved);
}
