import {isFixedHealingPotion} from '../src/data/healingPotions.ts';
import {campaignHealBlockExpiry,campaignHealBlockMessage} from './battle-campaign-time.ts';
import {battleHealingRule,planSpendPotion,doseMedicineFromProfile,guardedItemEffect,itemActionCategory,itemMedicine} from './battle-medicine-rules.ts';
import {berryEffects} from './item-conditions.ts';
import {applyItemProfile,loadItemTarget,type ItemEffect} from './item-effects.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';

type Unit={unitIndex:number;usedCount:number;maxUses:number};
type Item={
  dbId:number;id:string;itemId:number|null;quantity:number;section:string;slotIndex:number;cellLocation:string;
  availableQuantity:number;equippedTo:{pokemonId:number;name:string}[];isStackable:boolean;name:string;
  category?:string;description?:string;equipmentKind?:'trainerMega'|'held'|'megaStone'|null;
  units:Unit[];usedCount:number;maxUses:number|null;
  consumable?:boolean;useRevision?:string|null;medicine?:{kind:string;capacity?:number;target:string;note?:string};
  useProfile?:{target:string;rule?:string;effects?:ItemEffect[]};useAction?:string;
};
type Bag={trainer:number;token:string;items:Item[]};
type Fields=Record<string,unknown>;
export async function bag(db:D1Database,c:string,t:string){
  const row=await db.prepare('SELECT trainer,items,token FROM bags WHERE campaign=? AND trainer=?')
    .bind(c,t).first<{trainer:number;items:string;token:string}>();
  if(!row)fail(404,'INVENTORY_NOT_AVAILABLE');
  const items:Item[]=JSON.parse(row.items);
  placePotions(items);
  const reserved=await db.prepare('SELECT inventory,quantity FROM reservations WHERE campaign=? AND trainer=?')
    .bind(c,t).all<{inventory:number;quantity:number}>();
  for(const item of items){
    const held=reserved.results.find(r=>r.inventory===item.dbId)?.quantity??0;
    item.equippedTo??=[];
    item.availableQuantity=Math.max(0,item.quantity-item.equippedTo.length-held);
  }
  // In PHP il kind tenuto si deriva dal catalogo a ogni lettura (db_ops.php). Lo
  // specchio D1 è held_catalog: completiamo gli oggetti il cui JSON della borsa
  // (import più vecchi o aggiunte lato D1) non porta equipmentKind.
  const missing=items.filter(item=>item.itemId&&!item.equipmentKind);
  if(missing.length){
    const kinds=await db.prepare(`SELECT item,metadata->>'$.kind' kind FROM held_catalog
      WHERE campaign=? AND item IN (SELECT value FROM json_each(?))`)
      .bind(c,JSON.stringify(missing.map(item=>item.itemId))).all<{item:number;kind:string}>();
    const byItem=new Map(kinds.results.map(entry=>[entry.item,entry.kind]));
    for(const item of missing){
      const kind=byItem.get(item.itemId!);
      if(kind==='held'||kind==='megaStone')item.equipmentKind=kind;
    }
  }
  // Stessa logica per i metadati d'uso: le voci più vecchie (aggiunte prima della
  // copia dal catalogo o importate) non portano consumable/useProfile, quindi il
  // tasto «Mangia/Bevi/Usa» non compare e l'endpoint di consumo rifiuta. Li
  // recuperiamo dal modello del catalogo come fa adminAddItem.
  const useMissing=items.filter(item=>item.itemId&&item.consumable===undefined&&
    !item.useProfile&&!item.medicine&&!item.equipmentKind);
  if(useMissing.length){
    const {results}=await db.prepare(`SELECT id,record FROM catalog_metadata WHERE kind='items'
      AND id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(useMissing.map(item=>item.itemId))).all<{id:number;record:string}>();
    const models=new Map(results.map(entry=>[entry.id,JSON.parse(entry.record) as Record<string,unknown>]));
    for(const item of useMissing){
      const model=models.get(item.itemId!);
      if(!model||(model.consumable??model.isConsumable)!==true)continue;
      const useProfile=(model.useProfile??null) as Item['useProfile'];
      item.consumable=true;
      item.useProfile=useProfile;
      item.medicine=(doseMedicineFromProfile(useProfile)??itemMedicine(item.name)) as Item['medicine'];
      item.useAction=typeof model.useAction==='string'?model.useAction:(itemActionCategory(String(model.category??''))??'Usa');
    }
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
// Older snapshots can contain transferred bottles in either general pocket.
function placePotions(items:Item[]){
  let last=items.reduce((slot,i)=>i.section==='HEALING'?Math.max(slot,i.slotIndex):slot,0);
  for(const item of items){
    if(item.section==='HEALING'||!isFixedHealingPotion(item.name))continue;
    item.section='HEALING';
    position(item,++last);
  }
}
function rejectPotionMove():never{
  fail(409,'POTION_HEALING_ONLY','Le pozioni possono stare solo in Cura.');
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
export type ComponentSnapshot=Pick<Item,'itemId'|'name'|'section'|'isStackable'> & Partial<Item>;
export function appendInventory(current:Bag,item:ComponentSnapshot,quantity:number,maxUses:number|null){
  const dbId=crypto.getRandomValues(new Uint32Array(1))[0]%1000000000+1000000000;
  if(current.items.some(i=>i.dbId===dbId))stale();
  if(isFixedHealingPotion(item.name))item={...item,section:'HEALING'};
  const slot=current.items.reduce((last,i)=>i.section===item.section?Math.max(last,i.slotIndex):last,0)+1;
  const returned:Item={...item,slotIndex:slot,cellLocation:'DB #'+slot,id:'db-inv-'+dbId,dbId,quantity,availableQuantity:quantity,equippedTo:[],
    units:[],usedCount:0,maxUses,useRevision:crypto.randomUUID()};
  position(returned,slot);
  current.items.push(returned);
}
export function returnComponent(current:Bag,item:ComponentSnapshot){
  appendInventory(current,item,1,null);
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
  // A split changes both the source ledger and the identity of the moved copy.
  if(item.useRevision!=null){
    moved.useRevision=crypto.randomUUID();
    item.useRevision=crypto.randomUUID();
  }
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
  if(internal&&isFixedHealingPotion(item.name))rejectPotionMove();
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
  const units=body.units??1;
  if(typeof units!=='number'||!Number.isSafeInteger(units)||units<1||units>2147483647||(body.rareStat!=null&&typeof body.rareStat!=='string'))
    fail(409,'ITEM_USE_UNAVAILABLE','Questa modalità di utilizzo non è ancora disponibile su Cloudflare.');
  const c=m.campaignId,t=m.trainerId,key=requestId.toLowerCase();
  const manualWounds=body.manualWounds===true;
  const fingerprint=await hash(JSON.stringify(body.rareStat!=null?[inventoryId,revision,pokemon,manualWounds,units,body.rareStat]:units!==1?[inventoryId,revision,pokemon,manualWounds,units]:manualWounds?[inventoryId,revision,pokemon,true]:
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
  let selected=item.medicine;
  if(!selected&&profile?.effects?.length===1&&profile.effects[0].type==='healingUnits'){
    const effect=guardedItemEffect(profile.effects[0]);
    if(effect.status!=='valid')fail(409,'INVALID_DOSES');
    const dose=doseMedicineFromProfile(profile);
    if(dose)selected={...dose,target:profile.target};
  }
  const medicine=selected;
  const rare=profile?.rule==='rareCandy';
  const potion=medicine?.kind==='potion';
  const drink=medicine?.kind==='drink';
  const full=medicine?.kind==='full';
  const curative=medicine?.kind==='cure';
  if(!item.itemId||!item.consumable||medicine&&!potion&&!drink&&!full&&!curative||!medicine&&!rare&&!profile?.effects?.length)
    fail(409,'ITEM_USE_UNAVAILABLE','Questo strumento non è ancora utilizzabile su Cloudflare.');
  if(![pokemon===null?'trainer':'pokemon','either'].includes(medicine?.target??profile!.target))
    fail(409,'INVALID_ITEM_TARGET','Bersaglio incompatibile.');
  if(!potion&&units!==1)fail(409,'INVALID_ITEM_USE','Seleziona un solo utilizzo.');

  const {stateRow,state,target,records,context}=await loadItemTarget(db,c,t,pokemon,item.name,manualWounds);
  const effects=[...(profile?.effects??[])];
  if(rare){
    if(pokemon===null||typeof body.rareStat!=='string'||
      !['str','dex','vit','spe','ins','tough','cool','beauty','cute','clever','defense','specialDefense'].includes(body.rareStat))
      fail(409,'INVALID_ITEM_EFFECT','Scegli un attributo o tratto per la Caramella Rara.');
    effects.push({type:'rareCandy',stat:body.rareStat,amount:1});
  }else if(body.rareStat!=null)fail(400,'INVALID_ITEM_EFFECT');
  if(pokemon!==null&&effects.some(effect=>effect.type==='hunger')){
    const berry=berryEffects(item.name);
    if(berry.hp&&!effects.some(effect=>effect.type==='healing'))effects.push({type:'healing',amount:berry.hp,requireConscious:true});
    for(const condition of berry.conditions){
      if(!effects.some(effect=>effect.type==='cure'&&effect.condition===condition))effects.push({type:'cure',condition});
    }
  }
  if(pokemon===null&&target.hungerPercent===undefined&&effects.some(effect=>effect.type==='hunger'))target.hungerPercent=stateRow.baseline;
  let outcome:{changes:string[];scheduleChanged:boolean};
  if(potion){
    if(context.healingBlocked)fail(409,'HEAL_BLOCK','Cure bloccate per questo Pokémon.');
    if(pokemon!==null&&target.hpCurrent===0){
      if(units>2*Math.max(0,target.hpMax-context.lockedWounds))fail(409,'INVALID_DOSE','Adegua le dosi alle ferite curabili.');
      Object.assign(target,{potionStabilized:true});
      outcome={changes:['Ferite stabilizzate – il Pokémon rimane svenuto.','Il Master registra il trattamento delle ferite non rappresentate sulla scheda.'],scheduleChanged:false};
    }else if(manualWounds){
      outcome={changes:[units+' unità consumate. Il Master registra la cura delle ferite sulla scheda.'],scheduleChanged:false};
    }else{
      if(context.lockedWounds&&units>Math.max(0,target.hpMax-target.hpCurrent-context.lockedWounds))
        fail(409,'INVALID_DOSE','Adegua la dose ai PS curabili.');
      if(target.hpCurrent>=target.hpMax)fail(409,'NO_ITEM_EFFECT','Nessun effetto applicabile alla scheda.');
      outcome=applyItemProfile([{type:'healing',amount:units,requireConscious:true}],target,records,context);
    }
  }else if(full||curative){
    if(pokemon===null)fail(409,'INVALID_ITEM_TARGET','Seleziona un Pokémon.');
    const conditions=battleHealingRule(item.name).conditions;
    if(!conditions)fail(409,'ITEM_USE_UNAVAILABLE','Regola del medicinale non disponibile.');
    if(full&&context.hour===null)fail(409,'CLOCK_REQUIRED','Il Master deve prima impostare il tempo della campagna.');
    if(full&&context.healingBlocked&&!conditions.length)fail(409,'HEAL_BLOCK','Cure bloccate per questo Pokémon.');
    const treatments:ItemEffect[]=conditions.map(condition=>({type:'cure',condition}));
    if(full&&target.hpCurrent>0)treatments.unshift({type:'healing',amount:target.hpMax});
    outcome=applyItemProfile(treatments,target,records,{...context,manualWounds:false});
    if(full){
      const hour=context.hour!;
      if(!context.healingBlocked){
        const expiry=campaignHealBlockExpiry(hour);
        records.push({
          id:records.reduce((max,record)=>Math.max(max,Number(record.id)||0),0)+1,
          trainer_id:Number(t),pokemon_id:pokemon,target_name:context.name,item_name:item.name,state:'active',
          activate_hour:hour,processed_hour:hour,expire_hour:expiry,effect_json:JSON.stringify({type:'healingBlock'})
        });
        outcome.scheduleChanged=true;
        outcome.changes.push(campaignHealBlockMessage(expiry));
      }
    }
  }else if(drink){
    if(effects.some(effect=>effect.type==='hunger'||effect.type==='satiety')){
      const configured=effects.map(effect=>effect.type==='healing'?{
        ...effect,requiresRest:true,normalDamageOnly:true,outsideBattleOnly:true,requireConscious:true,delayHours:1
      }:effect);
      if(!configured.some(effect=>effect.type==='healing'))configured.push({type:'manual',note:medicine.note??''});
      outcome=applyItemProfile(configured,target,records,context);
    }else outcome={changes:[medicine.note??'Il Master risolve il riposo.'],scheduleChanged:false};
  }else outcome=applyItemProfile(effects,target,records,context);
  const {changes,scheduleChanged}=outcome;
  if(item.availableQuantity<1)fail(409,'ITEM_RESERVED','Nessuna unità libera.');
  ledger(item);
  if(potion){
    const capacity=medicine.capacity;
    if(typeof capacity!=='number'||!Number.isSafeInteger(capacity)||capacity<1||
      item.equippedTo.length||item.availableQuantity!==item.quantity)fail(409,'INVALID_DOSES');
    const spent=planSpendPotion(item,units,capacity);
    if(!spent.ok)fail(409,'ITEM_EMPTY',spent.reason);
    item.units=(spent.units??[]).map((u,i)=>({unitIndex:i+1,usedCount:u.usedCount,maxUses:spent.maxUses}));
    update(item,spent.quantity);
    item.usedCount=spent.usedCount;
    item.maxUses=spent.maxUses;
    if(!item.quantity)current.items.splice(current.items.indexOf(item),1);
  }else if(drink||full||curative){
    if(item.units.length)fail(409,'INVALID_DOSES');
    update(item,item.quantity-1);
    if(!item.quantity)current.items.splice(current.items.indexOf(item),1);
  }else if(item.units.length||item.maxUses){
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
    db.prepare('UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(JSON.stringify(state),c,t),
    ...(scheduleChanged?[db.prepare('UPDATE campaign_clock SET revision=revision+1,effects=? WHERE campaign=? AND changes()=1')
      .bind(JSON.stringify(records),c)]:[]),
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

// Admin inventory PATCH/DELETE (/admin/inventory/:id), parity with the campaign
// scope of public/api/admin_routes.php. D1 keeps rows in bags.items addressed by
// dbId (the PHP inventory id) and reservations mirror pending entity operations,
// so `assigned` below equals pokelar_inventory_reserved(). PHP's second assigned
// guard and the mega-stone locks only run for the master scope or are shadowed by
// the ledger-field guard, so they are not ported. Only the bag mutation happens
// here; the router rebuilds the trainer bundle exactly like the equip route.
const adminLedgerFields=['quantity','maxUses','usedCount','units','name','category'];
function adminLedger(quantity:unknown,maxUses:unknown,usedCount:unknown,units:unknown){
  const bad=():never=>fail(409,'INVALID_LEDGER','Registro dosi non valido.');
  const int=(value:unknown,min:number)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=min;
  const q=int(quantity,0)&&(quantity as number)<=2147483647;
  const used=int(usedCount,0);
  const max=maxUses===null?null:int(maxUses,1)?maxUses as number:null;
  if(!Array.isArray(units))bad();
  const list=units as unknown[];
  if(!q||!used||maxUses!==null&&max===null)bad();
  const doses=(usedCount as number)>0||list.length>0;
  if((quantity as number)===0&&doses||max===null&&doses)bad();
  if(!list.length){
    if(max!==null&&(usedCount as number)>=(max as number))bad();
    return;
  }
  if(list.length!==(quantity as number))fail(409,'LEDGER_COUNT','Numero esemplari e dosi incoerente.');
  let sum=0;
  for(const [index,unit] of list.entries()){
    const entry=unit as Record<string,unknown>|null;
    if(entry===null||typeof entry!=='object'||entry.unitIndex!==index+1||entry.maxUses!==max||
      !int(entry.usedCount,0)||(entry.usedCount as number)>=(max as number))bad();
    sum+=entry!.usedCount as number;
  }
  if(sum!==(usedCount as number))fail(409,'LEDGER_TOTAL','Totale dosi incoerente.');
}
export async function adminInventory(db:D1Database,m:Member,account:string,id:string,req:Request){
  if(req.method!=='PATCH'&&req.method!=='DELETE')fail(405,'METHOD');
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  let body:Record<string,unknown>={};
  const text=await req.text().catch(()=>'');
  if(text.trim()){
    let parsed:unknown=null;
    try{parsed=JSON.parse(text);}catch{fail(400,'INVALID_JSON','Payload JSON non valido.');}
    if(parsed===null||typeof parsed!=='object')fail(400,'INVALID_JSON','Payload JSON non valido.');
    body=parsed as Record<string,unknown>;
  }
  const dbId=Number(id);
  const found=await db.prepare(`SELECT trainer,items,token FROM bags WHERE campaign=?
    AND EXISTS(SELECT 1 FROM json_each(items) j WHERE CAST(j.value->>'$.dbId' AS INTEGER)=?)`)
    .bind(m.campaignId,dbId).first<{trainer:number;items:string;token:string}>();
  if(!found)fail(404,'INVENTORY_NOT_FOUND','Oggetto inventario non trovato.');
  const items=JSON.parse(found.items) as Item[];
  const item=items.find(i=>i.dbId===dbId);
  if(!item)fail(404,'INVENTORY_NOT_FOUND','Oggetto inventario non trovato.');
  const reserved=await db.prepare('SELECT inventory,quantity FROM reservations WHERE campaign=? AND trainer=?')
    .bind(m.campaignId,found.trainer).all<{inventory:number;quantity:number}>();
  const held=reserved.results.find(r=>r.inventory===dbId)?.quantity??0;
  const assigned=item.equippedTo.length+held;
  if(req.method==='DELETE'){
    if(assigned)fail(409,'ASSIGNED_DELETE','Rimuovi l’assegnazione prima di eliminare lo strumento.');
    items.splice(items.indexOf(item),1);
  }else if('quantityDelta' in body){
    const delta=body.quantityDelta;
    if(typeof delta!=='number'||!Number.isSafeInteger(delta)||Math.abs(delta)!==1)
      fail(400,'INVALID_DELTA','Variazione di quantità non valida.');
    if(delta<0&&item.quantity-assigned<1)
      fail(409,'INSUFFICIENT_FREE_QUANTITY','Quantità libera insufficiente: gli esemplari assegnati ai Pokémon restano equipaggiati.');
    if(item.quantity+delta<1||item.quantity+delta>2147483647||item.isStackable===false&&delta>0||
      item.maxUses!==null||item.usedCount!==0||item.units.length>0)
      fail(409,'QUANTITY_LOCKED','Quantità non modificabile per questo strumento.');
    item.quantity+=delta;
  }else{
    if(assigned&&adminLedgerFields.some(field=>field in body))
      fail(409,'ASSIGNED_ITEMS','Rimuovi prima gli strumenti assegnati.');
    adminLedger(body.quantity??item.quantity,'maxUses' in body?body.maxUses:item.maxUses,
      body.usedCount??item.usedCount,body.units??item.units);
    if('quantity' in body&&body.quantity!=null&&(body.quantity as number)>1&&item.itemId!==null&&!item.isStackable)
      fail(409,'NOT_STACKABLE','Strumento non impilabile.');
    if(typeof body.section==='string'&&body.section.toUpperCase()!=='HEALING'&&
      (isFixedHealingPotion(item.name)||isFixedHealingPotion(String(body.name??''))))rejectPotionMove();
    if(!isFixedHealingPotion(item.name)&&typeof body.section==='string'&&['BORSA','HEALING','TASCA'].includes(body.section.toUpperCase()))
      item.section=body.section.toUpperCase();
    if('name' in body)item.name=String(body.name??'').trim();
    if('category' in body)item.category=String(body.category??'');
    if('description' in body)item.description=String(body.description??'');
    if('quantity' in body)item.quantity=Math.max(0,Math.trunc(Number(body.quantity)));
    if('maxUses' in body)item.maxUses=body.maxUses===null?null:body.maxUses as number;
    if('usedCount' in body)item.usedCount=Math.max(0,Math.trunc(Number(body.usedCount)));
    if('units' in body)item.units=(body.units??[]) as Unit[];
  }
  if(Object.keys(body).length)placePotions(items);
  // availableQuantity is derived on every read (bag()); refresh it on both
  // PATCH paths so the stored item never contradicts quantity and assignments.
  if(req.method!=='DELETE'){
    item.equippedTo??=[];
    item.availableQuantity=Math.max(0,item.quantity-item.equippedTo.length-held);
    if(item.useRevision!=null&&('quantityDelta' in body||adminLedgerFields.some(field=>field in body)))
      item.useRevision=crypto.randomUUID();
  }
  const next=await snapshot({trainer:found.trainer,token:found.token,items});
  const result=await db.batch([
    db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND token=?')
      .bind(next.items,next.token,m.campaignId,found.trainer,found.token),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0')
      .bind(m.campaignId,account,req.method==='DELETE'?'delete_inventory':'update_inventory')
  ]);
  if(!result[0].meta.changes)stale();
  return {trainer:String(found.trainer)};
}

// POST /admin/trainers/:trainer/inventory — master adds a catalog model to the
// trainer bag, parity with the campaign scope of public/api/admin_routes.php:
// name required, section normalized, unique catalog model, stackable and ledger
// checks in PHP order. D1 keeps inventory in bags.items addressed by dbId (the
// PHP trainer_inventory id); the bag token is the row lock. Only the bag mutation
// happens here; the router checks the roster row first and rebuilds the trainer
// bundle exactly like the PATCH/DELETE route.
export async function adminAddItem(db:D1Database,m:Member,account:string,trainer:string,req:Request){
  if(req.method!=='POST')fail(405,'METHOD');
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  let body:Record<string,unknown>={};
  const text=await req.text().catch(()=>'');
  if(text.trim()){
    let parsed:unknown=null;
    try{parsed=JSON.parse(text);}catch{fail(400,'INVALID_JSON','Payload JSON non valido.');}
    if(parsed===null||typeof parsed!=='object')fail(400,'INVALID_JSON','Payload JSON non valido.');
    body=parsed as Record<string,unknown>;
  }
  const name=String(body.name??body.itemName??'').trim();
  if(!name)fail(400,'INVALID_ITEM_NAME','Nome strumento obbligatorio.');
  const section=String(body.section??'BORSA').toUpperCase();
  const current=await bag(db,m.campaignId,trainer);
  const itemId=typeof body.itemId==='number'&&Number.isSafeInteger(body.itemId)?body.itemId:null;
  const models=await db.prepare(itemId
    ?`SELECT id,record FROM catalog_metadata WHERE kind='items' AND id=?`
    :`SELECT id,record FROM catalog_metadata WHERE kind='items' AND LOWER(json_extract(record,'$.name'))=LOWER(?)`)
    .bind(itemId??name).all<{id:number;record:string}>();
  if(models.results.length!==1)fail(409,'ITEM_MODEL_NOT_UNIQUE','Seleziona un modello univoco del catalogo locale o ufficiale.');
  const model=JSON.parse(models.results[0].record) as Record<string,unknown>;
  const potion=isFixedHealingPotion(String(model.name??''));
  const sec=potion||isFixedHealingPotion(name)?'HEALING':['BORSA','HEALING','TASCA'].includes(section)?section:'BORSA';
  const quantity=body.quantity??1;
  if(model.isStackable===false&&Number(quantity)>1)fail(409,'NOT_STACKABLE','Strumento non impilabile.');
  // Uso e dosi seguono il modello del catalogo, come nelle altre vie di
  // creazione (distribuzione, foraggiamento): senza i metadati il tasto
  // «Mangia/Bevi/Usa» non compare e l'endpoint di consumo rifiuta.
  const consumable=(model.consumable??model.isConsumable)===true;
  const useProfile=(consumable?(model.useProfile??null):null) as Item['useProfile'];
  const medicine=(consumable?(model.medicine??doseMedicineFromProfile(useProfile)??itemMedicine(name)):null) as Item['medicine'];
  const useAction=consumable?(typeof model.useAction==='string'?model.useAction:(itemActionCategory(String(model.category??''))??'Usa')):undefined;
  const maxUses=(body.maxUses??(model.defaultMaxUses??model.maxUses??null)) as number|null;
  adminLedger(quantity,maxUses,body.usedCount??0,body.units??[]);
  const requested=Number(body.slotIndex);
  const slot=Number.isSafeInteger(requested)&&requested>0?requested
    :current.items.reduce((last,i)=>i.section===sec?Math.max(last,i.slotIndex):last,0)+1;
  const dbId=crypto.getRandomValues(new Uint32Array(1))[0]%1000000000+1000000000;
  if(current.items.some(i=>i.dbId===dbId))stale();
  const entry:Item={dbId,id:'db-inv-'+dbId,itemId:models.results[0].id,quantity:Math.max(0,Math.trunc(Number(quantity))),
    section:sec,slotIndex:slot,cellLocation:'DB #'+slot,availableQuantity:Math.max(0,Math.trunc(Number(quantity))),
    equippedTo:[],isStackable:model.isStackable!==false,name:potion?String(model.name):name,category:String(model.category??'Strumento Base'),
    description:String(body.description??model.description??''),units:(body.units??[]) as Unit[],
    usedCount:Math.max(0,Math.trunc(Number(body.usedCount??0))),maxUses,useRevision:crypto.randomUUID(),
    ...(consumable?{consumable:true,medicine,useProfile,useAction}:{})};
  position(entry,slot);
  current.items.push(entry);
  const next=await snapshot({trainer:current.trainer,token:current.token,items:current.items});
  const result=await db.batch([
    db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND token=?')
      .bind(next.items,next.token,m.campaignId,current.trainer,current.token),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0')
      .bind(m.campaignId,account,'add_trainer_inventory'),
  ]);
  if(!result[0].meta.changes)stale();
  return {trainer:String(current.trainer),inventoryId:dbId};
}
