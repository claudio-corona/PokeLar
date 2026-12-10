/** H1-H16 client candidate. Server validates every operation. No optimistic mutations. */
export const MAX_QUANTITY = 2147483647;
export type Operation = 'withdraw'|'deposit'|'purchase'|'sell';
export type Mode = 'disabled'|'free'|'request';
export type Delivery = 'bag'|'consume';
export type ItemPresentation = {category?:string;description?:string;effect?:string;imageUrl?:string};
export type Item = ItemPresentation & {id:number;itemId:number;stock:number|null;name?:string;buyPrice?:number;sellPrice?:number;deliveries:Delivery[]};
export type Catalog = {stationId:number;operations:Record<Operation,Mode>;items:Item[]};
export type Owned = {inventoryId:number;itemId:number;transferableQty:number;intact:boolean};
export type Common = {requestKey:string;stationId:number;quantity:number;expectedUnitPrice:number};
export type Request = Common & ({operation:'withdraw'|'purchase';rowId:number;delivery:Delivery}|{operation:'deposit'|'sell';inventoryId:number});
export type Status='pending'|'applied'|'rejected'|'cancelled';
const whole=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
function guard(v:unknown,reason='invalid_selection'):asserts v {if(!v)throw new Error(reason);}
function common(c:Catalog,operation:Operation,quantity:number,key:string,unit:unknown):Common{
  guard(whole(c.stationId,1)&&whole(quantity,1,MAX_QUANTITY)&&/^[A-Za-z0-9_-]{16,64}$/.test(key));
  guard(c.operations[operation]==='free'||c.operations[operation]==='request','operation_disabled');
  guard(whole(unit)&&whole(unit*quantity),'price_invalid');
  return {requestKey:key,stationId:c.stationId,quantity,expectedUnitPrice:unit};
}
export function maxIncoming(row:Item):number{if(row.stock===null)return MAX_QUANTITY;return whole(row.stock,0,MAX_QUANTITY)?row.stock:0;}
export function incoming(c:Catalog,operation:'withdraw'|'purchase',rowId:number,q:number,delivery:Delivery,key:string):Request{
  const row=c.items.find(r=>r.id===rowId);guard(row&&whole(row.id,1)&&whole(row.itemId,1));
  guard(whole(q,1,maxIncoming(row)),'insufficient_stock');guard((delivery==='bag'||delivery==='consume')&&row.deliveries.includes(delivery),'delivery_disabled');
  return {...common(c,operation,q,key,operation==='purchase'?row.buyPrice:0),operation,rowId,delivery};
}
export function outgoing(c:Catalog,operation:'deposit'|'sell',owned:Owned,q:number,key:string):Request{
  guard(whole(owned.inventoryId,1)&&whole(owned.itemId,1)&&owned.intact===true&&whole(owned.transferableQty,0,MAX_QUANTITY)&&whole(q,1,owned.transferableQty),'invalid_inventory');
  // Unlisted deposit eligibility is server-side; never infer from a hidden/absent catalog row.
  const matches=c.items.filter(r=>r.itemId===owned.itemId);
  if(operation==='sell')guard(matches.length===1,'sale_unavailable');
  return {...common(c,operation,q,key,operation==='sell'?matches[0].sellPrice:0),operation,inventoryId:owned.inventoryId};
}
export function receipt(request:Request,response:unknown):{status:Status;refresh:boolean;message:string}{
  guard(typeof response==='object'&&response!==null,'invalid_receipt');const r=response as {ok?:unknown;requestKey?:unknown;status?:unknown};
  guard(r.ok===true&&r.requestKey===request.requestKey&&typeof r.status==='string'&&['pending','applied','rejected','cancelled'].includes(r.status),'invalid_receipt');
  const status=r.status as Status;return {status,refresh:status==='applied',message:{pending:'In attesa del Master',applied:'Operazione completata',rejected:'Richiesta rifiutata',cancelled:'Richiesta annullata'}[status]};
}
// Caller retains original request on ambiguous network failure; new keys only for new actions.
// On applied, refresh canonical inventory, balance, effects and authorized station view; on context loss, clear view.
