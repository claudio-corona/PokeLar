import {incoming,outgoing,receipt,MAX_QUANTITY} from '../../v03/ts/distribution';
import type {Catalog,Item,ItemPresentation,Owned,Request,Operation,Delivery,Status} from '../../v03/ts/distribution';
export const OPS:Operation[]=['withdraw','deposit','purchase','sell'];
export const LABELS:Record<Operation,string>={withdraw:'Prelievo',deposit:'Deposito',purchase:'Acquisto',sell:'Vendita'};
const nat=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const object=(x:unknown):Record<string,unknown>=>{if(typeof x!=='object'||x===null||Array.isArray(x))throw Error('invalid_response');return x as Record<string,unknown>;};
export function quantity(text:string,max=MAX_QUANTITY):number {if(!/^[1-9][0-9]*$/.test(text)||!nat(Number(text),1,max))throw Error('invalid_quantity');return Number(text);}
export function amount(text:string):number {if(!/^(0|[1-9][0-9]*)$/.test(text)||!nat(Number(text)))throw Error('invalid_amount');return Number(text);}
export function stockLabel(stock:number|null):string{return stock===null?'Illimitata':String(stock);}
function presentation(x:Record<string,unknown>):ItemPresentation{const safe:ItemPresentation={};for(const k of ['category','description','effect','imageUrl'] as const)if(typeof x[k]==='string')safe[k]=x[k];return safe;}
/** Strict read projection: never retain unrecognized server properties, even if adapter leaks them. */
export function decodeCatalog(raw:unknown,stationId:number):Catalog {
 const r=object(raw);if(r.ok!==true||r.stationId!==stationId||!nat(stationId,1)||!Array.isArray(r.items))throw Error('invalid_catalog');
 const op=object(r.operations);const operations={} as Catalog['operations'];
 for(const k of OPS){const m=op[k];if(m!=='free'&&m!=='request'&&m!=='disabled')throw Error('invalid_catalog');operations[k]=m;}
 const ids=new Set<number>(), itemIds=new Set<number>();const items:Item[]=r.items.map(value=>{const x=object(value);if(!nat(x.id,1)||!nat(x.itemId,1)||ids.has(x.id)||itemIds.has(x.itemId)||!(x.stock===null||nat(x.stock,0,MAX_QUANTITY))||!Array.isArray(x.deliveries)||x.deliveries.some(d=>d!=='bag'&&d!=='consume')||new Set(x.deliveries).size!==x.deliveries.length)throw Error('invalid_catalog');ids.add(x.id);itemIds.add(x.itemId);const row:Item={id:x.id,itemId:x.itemId,stock:x.stock,deliveries:[...x.deliveries],...presentation(x)};if(typeof x.name==='string')row.name=x.name;for(const k of ['buyPrice','sellPrice'] as const){if(x[k]!==undefined){if(!nat(x[k]))throw Error('invalid_catalog');row[k]=x[k];}}return row;});
 return {stationId,operations,items};
}
export type Scope={sessionKey:string;campaignId:string;trainerId:number;stationId:number;contextRevision:string};
/** sessionKey is a non-secret host identifier, NOT the Bearer token. Include CAM membership and selected PG. */
export function actorKey(s:Scope):string{return JSON.stringify([s.sessionKey,s.campaignId,s.trainerId]);}
export function scopeKey(s:Scope):string{return JSON.stringify([actorKey(s),s.stationId,s.contextRevision]);}
const journalKey=(s:Scope)=>JSON.stringify([actorKey(s),s.stationId]);
export type OwnedRow=Owned & ItemPresentation & {name:string};
export function decodeOwned(raw:unknown):OwnedRow[]{if(!Array.isArray(raw))throw Error('invalid_inventory');const ids=new Set<number>();return raw.map(v=>{const x=object(v);if(!nat(x.inventoryId,1)||ids.has(x.inventoryId)||!nat(x.itemId,1)||!nat(x.transferableQty,0,MAX_QUANTITY)||typeof x.intact!=='boolean'||typeof x.name!=='string')throw Error('invalid_inventory');ids.add(x.inventoryId);return {inventoryId:x.inventoryId,itemId:x.itemId,transferableQty:x.transferableQty,intact:x.intact,name:x.name,...presentation(x)};});}
export type Selection={operation:Operation;id:number;quantity:string;delivery?:Delivery};
export function build(c:Catalog,owned:OwnedRow[],s:Selection,key:string):Request {
 const n=quantity(s.quantity);if(s.operation==='withdraw'||s.operation==='purchase'){const row=c.items.find(x=>x.id===s.id);if(!row)throw Error('invalid_selection');const d=s.delivery??(row.deliveries.length===1?row.deliveries[0]:undefined);if(!d)throw Error('delivery_required');return incoming(c,s.operation,s.id,n,d,key);}
 const row=owned.find(x=>x.inventoryId===s.id);if(!row)throw Error('invalid_selection');return outgoing(c,s.operation,row,n,key);
}
export type JournalEntry={request:Request;status:Status|'uncertain'|'failed';busy:boolean};
/** Host-memory retry journal, one outstanding operation per actor/station. No localStorage; clear on logout. */
export class Journal {
 private entries=new Map<string,JournalEntry>();
 get(s:Scope){const x=this.entries.get(journalKey(s));return x?{...x,request:{...x.request}}:undefined;}
 start(s:Scope,request:Request){if(this.entries.has(journalKey(s)))throw Error('outstanding_request');const e={request:{...request},status:'uncertain' as const,busy:false};this.entries.set(journalKey(s),e);}
 lock(s:Scope):Request{const e=this.entries.get(journalKey(s));if(!e||e.busy)throw Error('outstanding_request');e.busy=true;return {...e.request};}
 update(s:Scope,key:string,status:JournalEntry['status']){const e=this.entries.get(journalKey(s));if(e?.request.requestKey===key){e.status=status;e.busy=false;}}
 clearTerminal(s:Scope){const e=this.entries.get(journalKey(s));if(e&&!e.busy&&['applied','rejected','cancelled','failed'].includes(e.status))this.entries.delete(journalKey(s));}
 clearActor(s:Scope){for(const k of this.entries.keys())if(JSON.parse(k)[0]===actorKey(s))this.entries.delete(k);}
}
/** Actual host must authorize every request and bind campaign+trainer to session; do not send scope as authority. */
export interface PlayerPort {
 catalog(scope:Scope,signal:AbortSignal):Promise<unknown>;
 owned(scope:Scope,signal:AbortSignal):Promise<unknown>;
 submit(scope:Scope,request:Request):Promise<{kind:'receipt';body:unknown}|{kind:'not_applied'}>;
 // not_applied ONLY if host has definitive proof no grant and no pending receipt for this scoped key.
 // HTTP/network errors without that proof must reject (uncertain).
 refreshCanonical(scope:Scope):Promise<void>;
 /** Generate unique, stable request key via host cryptographic RNG. */
 newKey():string;
}
export type PlayerState={phase:'idle'|'loading'|'ready'|'error';catalog:null|Catalog;owned:OwnedRow[];notice:string;entry?:JournalEntry};
export class PlayerController {
 private generation=0;private abort?:AbortController;private scope?:Scope;
 private state:PlayerState={phase:'idle',catalog:null,owned:[],notice:''};
 private listeners=new Set<()=>void>();
 constructor(private port:PlayerPort,private journal:Journal){}
 snapshot=()=>this.state;
 isScope=(s:Scope)=>!!this.scope&&scopeKey(this.scope)===scopeKey(s);
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn);};};
 private set(s:PlayerState){this.state=s;this.listeners.forEach(fn=>fn());}
 private sameJournal(s:Scope){return !!this.scope&&journalKey(this.scope)===journalKey(s);}
 private current(s:Scope,g:number){return this.generation===g&&this.scope&&scopeKey(this.scope)===scopeKey(s);}
 disconnect(){this.generation++;this.abort?.abort();this.scope=undefined;this.set({phase:'idle',catalog:null,owned:[],notice:''});}
 connect(s:Scope){this.disconnect();this.scope={...s};return this.refresh();}
 async refresh(){const s=this.scope;if(!s)return;const g=++this.generation;this.abort?.abort();const a=this.abort=new AbortController();this.set({phase:'loading',catalog:null,owned:[],notice:'',entry:this.journal.get(s)});
  try{const [raw,owned]=await Promise.all([this.port.catalog(s,a.signal),this.port.owned(s,a.signal)]);const catalog=decodeCatalog(raw,s.stationId);const safeOwned=decodeOwned(owned);if(this.current(s,g))this.set({phase:'ready',catalog,owned:safeOwned,notice:'',entry:this.journal.get(s)});}
  catch{if(this.current(s,g))this.set({phase:'error',catalog:null,owned:[],notice:'Servizio non disponibile. Ricarica la vista.',entry:this.journal.get(s)});}
 }
 async submit(selection:Selection){const s=this.scope,c=this.state.catalog;if(!s||this.state.phase!=='ready'||!c||this.journal.get(s))throw Error('outstanding_request');const req=build(c,this.state.owned,selection,this.port.newKey());this.journal.start(s,req);await this.check();}
 /** Same payload/key for pending/uncertain; never create a second grant on ambiguous failure. */
 async check(){const s=this.scope;if(!s)return;const entry=this.journal.get(s);if(!entry||entry.busy||!['pending','uncertain'].includes(entry.status))return;const req=this.journal.lock(s);this.set({...this.state,entry:this.journal.get(s),notice:''});
  let result:ReturnType<typeof receipt>;
  try{const reply=await this.port.submit(s,req);if(reply.kind==='not_applied'){this.journal.update(s,req.requestKey,'failed');if(this.sameJournal(s))this.set({...this.state,entry:this.journal.get(s),notice:'Operazione non eseguita.'});return;}result=receipt(req,reply.body);}catch{this.journal.update(s,req.requestKey,'uncertain');if(this.sameJournal(s))this.set({...this.state,entry:this.journal.get(s),notice:'Esito non verificato: controlla la stessa richiesta.'});return;}
  this.journal.update(s,req.requestKey,result.status);
  if(result.refresh){try{await this.port.refreshCanonical(s);}catch{if(this.sameJournal(s))this.set({phase:'error',catalog:null,owned:[],entry:this.journal.get(s),notice:'Operazione completata; aggiornamento dati non riuscito.'});return;}}
  if(this.sameJournal(s)){if(result.refresh)await this.refresh();else this.set({...this.state,entry:this.journal.get(s),notice:result.message});}
  // When scope changed, journal retains outcome for original actor/station only; no stale view write.
 }
 acknowledge(){const s=this.scope;if(!s)return;this.journal.clearTerminal(s);this.set({...this.state,entry:this.journal.get(s)});}
}
