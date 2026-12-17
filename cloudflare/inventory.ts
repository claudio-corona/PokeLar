import {applyItemProfile,type ItemEffect} from './item-effects.ts';
import type {State} from './roster.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';

type Unit={unitIndex:number;usedCount:number;maxUses:number};
type Item={
  dbId:number;id:string;itemId:number|null;quantity:number;section:string;slotIndex:number;cellLocation:string;
  availableQuantity:number;equippedTo:{pokemonId:number;name:string}[];isStackable:boolean;name:string;
  units:Unit[];usedCount:number;maxUses:number|null;
  consumable?:boolean;useRevision?:string|null;medicine?:unknown;
  useProfile?:{target:string;effects:ItemEffect[]};
};
type Bag={trainer:number;token:string;items:Item[]};
type Fields=Record<string,unknown>;
export async function bag(db:D1Database,c:string,t:string){
  const row=await db.prepare('SELECT trainer,items,token FROM bags WHERE campaign=? AND trainer=?')
    .bind(c,t).first<{trainer:number;items:string;token:string}>();
  if(!row)fail(404,'INVENTORY_NOT_AVAILABLE');
  const items:Item[]=JSON.parse(row.items);
  const reserved=await db.prepare('SELECT inventory,quantity FROM reservations WHERE campaign=? AND trainer=?')
    .bind(c,t).all<{inventory:number;quantity:number}>();
  for(const item of items){
    const held=reserved.results.find(r=>r.inventory===item.dbId)?.quantity??0;
    item.availableQuantity=Math.max(0,item.quantity-item.equippedTo.length-held);
  }
  return {...row,items};
}
function stale():never{fail(409,'INVENTORY_CHANGED','Borsa modificata. Aggiorna la scheda.');}
function order(items:Item[]){
  items.sort((a,b)=>a.section.localeCompare(b.section)||a.slotIndex-b.slotIndex||a.dbId-b.dbId);
}
function position(item:Item,slot:number){
  if(!Number.isSafeInteger(slot)||slot<1||slot>2147483647)fail(400,'INVALID_SLOT');
  item.slotIndex=slot;
  item.cellLocation='DB #'+slot;
}
export async function reorder(db:D1Database,c:string,t:string,data:Fields){
  const current=await bag(db,c,t);
  const rows=data.borsaItems;
  if(data.expectedTrainerId!==current.trainer||data.expectedInventoryToken!==current.token||
    !Array.isArray(rows)||rows.length!==current.items.length)stale();
  const ids=new Map(current.items.map(i=>[i.dbId,i]));
  const slots=new Set<string>();
  for(const entry of rows){
    const old=ids.get(entry?.dbId);
    if(!old||old.section!==entry.section)stale();
    for(const [key,value] of Object.entries(old)){
      if(key!=='slotIndex'&&key!=='cellLocation'&&key in entry&&JSON.stringify(entry[key])!==JSON.stringify(value))stale();
    }
    const key=old.section+':'+entry.slotIndex;
    if(slots.has(key))stale();
    slots.add(key);
    ids.delete(old.dbId);
    position(old,entry.slotIndex);
  }
  order(current.items);
  return current;
}
export async function snapshot(b:Bag){
  const items=JSON.stringify(b.items);
  return {items,token:await hash(JSON.stringify([b.trainer,b.items]))};
}
function ledger(i:Item){
  if(!Array.isArray(i.units)||i.units.length&&i.units.length!==i.quantity)fail(409,'INVALID_DOSES');
  if(!i.units.length&&i.usedCount){
    const maxUses=i.maxUses;
    if(!maxUses||i.usedCount>maxUses||i.quantity>10000)fail(409,'INVALID_DOSES');
    i.units=Array.from({length:i.quantity},(_,k)=>({unitIndex:k+1,maxUses,usedCount:k===0?i.usedCount:0}));
  }
}
function update(item:Item,quantity:number){
  item.availableQuantity-=item.quantity-quantity;
  item.quantity=quantity;
  item.usedCount=item.units.reduce((total,u,index)=>{
    u.unitIndex=index+1;
    return total+u.usedCount;
  },0);
}
function split(src:Bag,dst:Bag,item:Item,count:number,section:string){
  const internal=src===dst;
  if(internal&&(section===item.section||!item.isStackable&&count>1))fail(409,'INVALID_MOVE');
  const slot=dst.items.reduce((last,i)=>i.section===section?Math.max(last,i.slotIndex):last,0)+1;
  if(internal&&count===item.quantity){
    if(count>item.availableQuantity+item.equippedTo.length)fail(409,'ITEM_RESERVED');
    item.section=section;
    position(item,slot);
    return;
  }
  if(count>item.availableQuantity||count>item.quantity-item.equippedTo.length)fail(409,'ITEM_RESERVED');
  ledger(item);
  const dbId=crypto.getRandomValues(new Uint32Array(1))[0]%1000000000+1000000000;
  if(dst.items.some(i=>i.dbId===dbId))stale();
  const moved={...item,id:'db-inv-'+dbId,dbId,section,quantity:count,availableQuantity:count,equippedTo:[],units:item.units.splice(0,count)};
  position(moved,slot);
  update(moved,count);
  update(item,item.quantity-count);
  if(!item.quantity)src.items.splice(src.items.indexOf(item),1);
  dst.items.push(moved);
}
export const inventoryPath=/^\/(?:trainers\/me|admin\/trainers\/([1-9]\d*))\/inventory\/([1-9]\d*)\/(pocket|transfer)$/;
export async function inventory(db:D1Database,m:Member,account:string,path:string,req:Request){
  const [,admin,id,action]=inventoryPath.exec(path)!;
  const c=m.campaignId,t=admin??m.trainerId;
  if(!t||admin&&(m.role!=='master'||action!=='pocket'))fail(403,'ACCESS_DENIED');
  if(req.method!=='POST')fail(405,'METHOD');
  const body=await req.json<Fields>();
  const quantity=body?.quantity,internal=action==='pocket',target=body?.targetTrainerId;
  if(typeof quantity!=='number'||!Number.isSafeInteger(quantity)||quantity<1)fail(400,'INVALID_QUANTITY');
  if(internal?body.section!=='BORSA'&&body.section!=='TASCA':
    typeof target!=='number'||!Number.isSafeInteger(target)||target<1||target===Number(t))fail(400,'INVALID_DESTINATION');
  const src=await bag(db,c,t);
  const dst=internal?src:await bag(db,c,String(target));
  const item=src.items.find(i=>i.dbId===Number(id));
  if(!item||item.name==='Strumento da verificare')fail(404,'ITEM_NOT_FOUND');
  const section=internal?String(body.section):item.section;
  const grouped=body.grouped===true&&(!internal||item.isStackable);
  if(grouped&&(!item.itemId||item.section!=='TASCA'))fail(409,'INVALID_GROUP');
  const parts=grouped?src.items.filter(i=>i.itemId===item.itemId&&i.section==='TASCA'):[item];
  const whole=internal&&parts.reduce((n,i)=>n+i.quantity,0)===quantity;
  let left=quantity;
  for(const part of parts){
    const take=Math.min(left,whole?part.quantity:part.availableQuantity);
    if(take>0)split(src,dst,part,take,section);
    left-=take;
    if(!left)break;
  }
  if(left)fail(409,'ITEM_RESERVED','Disponibilità insufficiente. Verifica gli esemplari equipaggiati.');
  const bags=internal?[src]:[src,dst];
  const writes=await Promise.all(bags.map(async b=>{
    order(b.items);
    return {trainer:b.trainer,expected:b.token,...await snapshot(b)};
  }));
  // Freeze both versions before updating either side of the transfer.
  const [saved]=await db.batch([
    db.prepare(`WITH input AS MATERIALIZED (
        SELECT value->>'trainer' trainer,value->>'expected' expected,value->>'items' items,value->>'token' token FROM json_each(?)
      ), valid AS MATERIALIZED (
        SELECT count(*) n FROM bags b JOIN input i ON b.trainer=i.trainer AND b.token=i.expected WHERE b.campaign=?
      )
      UPDATE bags AS b SET items=i.items,token=i.token FROM input i
      WHERE b.campaign=? AND b.trainer=i.trainer AND (SELECT n FROM valid)=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND status='active')`)
      .bind(JSON.stringify(writes),c,c,writes.length,account,c,m.revision),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0').bind(c,account,path)
  ]);
  if(saved.meta.changes!==writes.length)stale();
  return {data:internal?{trainerId:Number(t),items:src.items}:{},tags:['master',...bags.map(b=>String(b.trainer))]};
}

export async function changeEquipment(db:D1Database,c:string,t:string,pokemonId:number,inventoryId:unknown){
  if(inventoryId!==null&&(typeof inventoryId!=='number'||!Number.isSafeInteger(inventoryId)||inventoryId<1))
    fail(400,'INVALID_ITEM');
  const owner=await db.prepare('SELECT name,blocked FROM holders WHERE campaign=? AND trainer=? AND pokemon=?')
    .bind(c,t,pokemonId).first<{name:string;blocked:string|null}>();
  if(!owner)fail(404,'POKEMON_NOT_AVAILABLE');
  if(owner.blocked)fail(409,'ACTIVE_BATTLE',owner.blocked);
  const layout=await bag(db,c,t);
  for(const i of layout.items){
    const index=i.equippedTo.findIndex(a=>a.pokemonId===pokemonId);
    if(index>=0){
      i.equippedTo.splice(index,1);
      i.availableQuantity++;
    }
  }
  if(inventoryId===null)return {layout,fields:{heldInventoryId:null,heldItemId:null,heldItemName:null,heldEquipment:null}};
  const item=layout.items.find(i=>i.dbId===inventoryId);
  if(!item?.itemId)fail(404,'ITEM_NOT_FOUND');
  if(item.availableQuantity<1)fail(409,'ITEM_RESERVED','Nessun esemplare libero.');
  const model=await db.prepare('SELECT metadata FROM held_catalog WHERE campaign=? AND item=?')
    .bind(c,item.itemId).first<{metadata:string}>();
  if(!model)fail(400,'INVALID_EQUIPMENT','Strumento non equipaggiabile.');
  const equipment=JSON.parse(model.metadata);
  item.availableQuantity--;
  item.equippedTo.push({pokemonId,name:owner.name});
  return {layout,fields:{heldInventoryId:inventoryId,heldItemId:item.itemId,heldItemName:equipment.name,
    heldEquipment:{...equipment,status:'linked'}}};
}

export async function useItem(db:D1Database,m:Member,actor:string,req:Request,notify:(tags:string[])=>void){
  if(m.role!=='trainer'||!m.trainerId)fail(403,'TRAINER_REQUIRED');
  if(req.method!=='POST')fail(405,'METHOD');
  const body=await req.json<Fields>();
  const {inventoryId,pokemonId,requestId,revision}=body??{};
  if(typeof inventoryId!=='number'||!Number.isSafeInteger(inventoryId)||inventoryId<1||
    typeof requestId!=='string'||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId)||
    typeof revision!=='string')fail(400,'INVALID_ITEM_USE');
  if(pokemonId!=null&&(typeof pokemonId!=='number'||!Number.isSafeInteger(pokemonId)||pokemonId<1))
    fail(400,'INVALID_ITEM_TARGET');
  const pokemon=typeof pokemonId==='number'?pokemonId:null;
  if((body.units??1)!==1||body.rareStat!=null)
    fail(409,'ITEM_USE_UNAVAILABLE','Questa modalità di utilizzo non è ancora disponibile su Cloudflare.');
  const c=m.campaignId,t=m.trainerId,key=requestId.toLowerCase();
  const manualWounds=body.manualWounds===true;
  const fingerprint=await hash(JSON.stringify(manualWounds?[inventoryId,revision,pokemon,true]:
    pokemon===null?[inventoryId,revision]:[inventoryId,revision,pokemon]));
  const loadReceipt=()=>db.prepare('SELECT actor,fingerprint,result FROM worker_item_use_receipts WHERE campaign=? AND trainer=? AND request=?')
    .bind(c,t,key).first<{actor:string;fingerprint:string;result:string}>();
  const replay=async(receipt:{actor:string;fingerprint:string;result:string})=>{
    if(receipt.actor!==actor||receipt.fingerprint!==fingerprint)fail(409,'ITEM_REQUEST_REUSED','Richiesta già utilizzata.');
    return {changes:JSON.parse(receipt.result),items:(await bag(db,c,t)).items};
  };
  const existing=await loadReceipt();
  if(existing)return replay(existing);

  const current=await bag(db,c,t);
  const item=current.items.find(entry=>entry.dbId===inventoryId);
  if(!item||item.useRevision!==revision)stale();
  const profile=item.useProfile;
  if(!item.itemId||!item.consumable||item.medicine||!profile||!profile.effects?.length)
    fail(409,'ITEM_USE_UNAVAILABLE','Questo strumento non è ancora utilizzabile su Cloudflare.');
  if(![pokemon===null?'trainer':'pokemon','either'].includes(profile.target))
    fail(409,'INVALID_ITEM_TARGET','Bersaglio incompatibile.');
  // The legacy berry table can add healing and condition effects to the food profile.
  if(pokemon!==null&&profile.effects.some(effect=>effect.type==='hunger')&&/^bacca/i.test(item.name.trim()))
    fail(409,'ITEM_USE_UNAVAILABLE','Le bacche con effetti aggiuntivi richiedono ancora la migrazione.');

  const stateRow=await db.prepare(`SELECT r.state,r.revision,k.hour,k.effects,k.revision clockRevision,
    h.hunger baseline,p.name pokemonName,t.name trainerName,
    (SELECT coalesce(sum(w.amount),0) FROM locked_wounds w WHERE w.campaign=r.campaign AND w.pokemon=p.pokemon
      AND (k.hour IS NULL OR w.expires>k.hour)) lockedWounds FROM roster r JOIN campaign_clock k USING(campaign)
    JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
    LEFT JOIN trainer_hunger_baseline h USING(campaign,trainer)
    LEFT JOIN holders p ON p.campaign=r.campaign AND p.trainer=r.trainer AND p.pokemon=?
    WHERE r.campaign=? AND r.trainer=?`).bind(pokemon,c,t)
    .first<{state:string;revision:number;hour:number|null;effects:string;clockRevision:number;baseline:number|null;pokemonName:string|null;trainerName:string;lockedWounds:number}>();
  if(!stateRow)fail(409,'ITEM_TARGET_UNAVAILABLE');
  const state:State=JSON.parse(stateRow.state);
  const target=pokemon===null?state.trainer:state.pokemon.find(entry=>entry.values.dbId===pokemon)?.values;
  if(!target||pokemon!==null&&!stateRow.pokemonName)fail(409,'ITEM_TARGET_UNAVAILABLE');
  if(pokemon===null&&target.hungerPercent===undefined&&profile.effects.some(effect=>effect.type==='hunger'))target.hungerPercent=stateRow.baseline;
  const records=JSON.parse(stateRow.effects);
  const {changes,scheduleChanged}=applyItemProfile(profile.effects,target,records,{
    hour:stateRow.hour,trainer:Number(t),pokemon,name:stateRow.pokemonName??stateRow.trainerName,item:item.name,
    lockedWounds:stateRow.lockedWounds,manualWounds,
    healingBlocked:pokemon!==null&&records.some((record:Record<string,unknown>)=>
      Number(record.pokemon_id)===pokemon&&record.state==='active'&&
      (stateRow.hour===null||Number(record.expire_hour)>stateRow.hour)&&
      JSON.parse(String(record.effect_json)).type==='healingBlock')
  });
  if(item.availableQuantity<1)fail(409,'ITEM_RESERVED','Nessuna unità libera.');
  ledger(item);
  if(item.units.length||item.maxUses){
    if(item.equippedTo.length||item.availableQuantity!==item.quantity)
      fail(409,'ITEM_RESERVED','Rimuovi l’assegnazione prima di consumare dosi da questa riga.');
    if(!item.units.length){
      if(item.quantity>10000)fail(409,'INVALID_DOSES');
      item.units=Array.from({length:item.quantity},(_,index)=>({unitIndex:index+1,usedCount:0,maxUses:item.maxUses!}));
    }
    const dose=item.units.find(unit=>unit.usedCount<unit.maxUses);
    if(!dose)fail(409,'ITEM_EMPTY','Dosi esaurite.');
    dose.usedCount++;
    item.usedCount=item.units[0].usedCount;
  }else{
    update(item,item.quantity-1);
    if(item.quantity===0)current.items.splice(current.items.indexOf(item),1);
  }
  item.useRevision=crypto.randomUUID();
  const next=await snapshot(current);

  const result=await db.batch([
    db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND token=?
      AND EXISTS(SELECT 1 FROM campaign_clock WHERE campaign=? AND revision=?)
      AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
      AND NOT EXISTS(SELECT 1 FROM worker_item_use_receipts WHERE campaign=? AND trainer=? AND request=?)
      AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants p
        ON p.campaign=b.campaign AND p.battle=b.id
        WHERE b.campaign=? AND p.trainer=? AND b.status IN ('active','paused'))`)
      .bind(next.items,next.token,c,t,current.token,c,stateRow.clockRevision,c,t,stateRow.revision,c,t,key,c,t),
    ...(scheduleChanged?[db.prepare('UPDATE campaign_clock SET revision=revision+1,effects=? WHERE campaign=? AND changes()=1')
      .bind(JSON.stringify(records),c)]:[]),
    db.prepare('UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(JSON.stringify(state),c,t),
    db.prepare(`INSERT INTO worker_item_use_receipts SELECT ?,?,?,?,?,? WHERE changes()=1`)
      .bind(c,t,key,actor,fingerprint,JSON.stringify(changes))
  ]);
  if(!result[0].meta.changes){
    const raced=await loadReceipt();
    if(raced)return replay(raced);
    fail(409,'ITEM_USE_CONFLICT','Aggiorna la Borsa e verifica che il tempo di campagna sia impostato e che il PG non sia in lotta.');
  }
  notify(['master',t]);
  return {changes,items:(await bag(db,c,t)).items};
}
