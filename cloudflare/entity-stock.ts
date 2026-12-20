import {fail} from './auth.ts';
import {bag,snapshot} from './inventory.ts';

type Inventory=Awaited<ReturnType<typeof bag>>;
type Item=Inventory['items'][number];

function matches(item:Item,id:number){
  return item.itemId===id&&item.maxUses==null&&!item.usedCount&&!item.units?.length;
}

export function entityComponents(current:Inventory,id:number,quantity:number){
  return current.items.filter(item=>matches(item,id)&&item.availableQuantity>=quantity)
    .map(item=>({id:item.dbId,name:item.name,free:item.availableQuantity}));
}

export async function terminalItems(db:D1Database,c:string,t:string,id:number){
  return entityComponents(await bag(db,c,t),id,1).map(({id,name})=>({id,name}));
}

export async function entityStock(db:D1Database,c:string,t:string,id:number,itemId:number,quantity:number,options:{reserved?:boolean;consume?:boolean;install?:boolean}={}){
  const current=await bag(db,c,t);
  const item=current.items.find(row=>row.dbId===id);
  if(!item||!matches(item,itemId)||item.quantity-item.equippedTo.length<quantity||!options.reserved&&item.availableQuantity<quantity)
    fail(409,'TERMINAL_ITEM_NOT_AVAILABLE','Oggetto richiesto non disponibile in Borsa.');
  const token=current.token;
  if(!options.consume&&!options.install)return {token,next:null,item};
  if((!options.install&&!item.consumable)||await db.prepare(`SELECT 1 FROM held_catalog WHERE campaign=? AND item=? AND metadata->>'$.kind'='megaStone'`)
    .bind(c,itemId).first())fail(409,'TERMINAL_ITEM_NOT_CONSUMABLE','Oggetto non consumabile.');
  if(options.install&&await db.prepare('SELECT 1 FROM team_settings WHERE campaign=? AND trainer=? AND device=?')
    .bind(c,t,id).first())fail(409,'MACHINE_MEGA_COMPONENT');
  const original={...item};
  item.quantity-=quantity;
  if(item.quantity===0)current.items.splice(current.items.indexOf(item),1);
  // Releasing and consuming the same reservation leaves the free count unchanged.
  item.useRevision=crypto.randomUUID();
  return {token,next:await snapshot(current),item:original};
}
