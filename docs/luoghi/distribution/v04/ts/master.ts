import {OPS,amount} from './player';
import {MAX_QUANTITY} from '../../v03/ts/distribution';
import type {Operation,Mode,Delivery,Request,Status} from '../../v03/ts/distribution';
export type MasterScope={sessionKey:string;campaignId:string;membershipRevision:string};
export type Station={id:number;revision:string;name:string;locationLabel:string;available:boolean;acceptUnlisted:boolean;operations:Record<Operation,Mode>};
export type StockRow={id:number;itemId:number;name:string;stock:number|null;available:boolean;buyPrice:number|null;sellPrice:number|null;deliveries:Delivery[]};
export type Snapshot={station:Station;rows:StockRow[]};
export type Pending={trainerId:number;trainerName:string;itemName:string;request:Request};
export type History={id:string;trainerName:string;itemName:string;operation:Operation;quantity:number;campaignDay:number|null;moneyDelta:number;delivery?:Delivery|null};
export type Draft={name:string;available:boolean;acceptUnlisted:boolean;operations:Record<Operation,Mode>};
export type RowDraft={itemId:number;available:boolean;unlimited:boolean;stock:string;buyPrice:string;sellPrice:string;deliveries:Delivery[]};
export const draft=(s:Station):Draft=>({name:s.name,available:s.available,acceptUnlisted:s.acceptUnlisted,operations:{...s.operations}});
export const rowDraft=(r:StockRow):RowDraft=>({itemId:r.itemId,available:r.available,unlimited:r.stock===null,stock:r.stock===null?'0':String(r.stock),buyPrice:r.buyPrice===null?'':String(r.buyPrice),sellPrice:r.sellPrice===null?'':String(r.sellPrice),deliveries:[...r.deliveries]});
export type Command=
 | {type:'configure';stationId:number;expectedRevision:string;config:Draft}
 | {type:'save_row';stationId:number;expectedRevision:string;rowId:number|null;row:{itemId:number;available:boolean;stock:number|null;buyPrice:number|null;sellPrice:number|null;deliveries:Delivery[]}}
 | {type:'duplicate';stationId:number;expectedRevision:string;name:string;targetPoiId:number}
 | {type:'resolve';trainerId:number;requestKey:string;decision:'approve'|'reject'|'cancel'};
const positive=(n:number)=>Number.isSafeInteger(n)&&n>0;
function base(s:Station){if(!positive(s.id)||!s.revision)throw Error('invalid_revision');return {stationId:s.id,expectedRevision:s.revision};}
function name(s:string){const n=s.trim();if(!n||n.length>160)throw Error('invalid_name');return n;}
export function configure(s:Station,d:Draft):Command {const operations={} as Draft['operations'];for(const op of OPS){const m=d.operations[op];if(!['free','request','disabled'].includes(m))throw Error('invalid_mode');operations[op]=m;}if(typeof d.available!=='boolean'||typeof d.acceptUnlisted!=='boolean')throw Error('invalid_config');return {type:'configure',...base(s),config:{name:name(d.name),available:d.available,acceptUnlisted:d.acceptUnlisted,operations}};}
export function saveRow(s:Station,id:number|null,d:RowDraft):Command {if((id!==null&&!positive(id))||!positive(d.itemId)||typeof d.available!=='boolean'||typeof d.unlimited!=='boolean'||d.deliveries.some(x=>x!=='bag'&&x!=='consume')||new Set(d.deliveries).size!==d.deliveries.length)throw Error('invalid_row');const stock=d.unlimited?null:amount(d.stock);if(stock!==null&&stock>MAX_QUANTITY)throw Error('invalid_stock');return {type:'save_row',...base(s),rowId:id,row:{itemId:d.itemId,available:d.available,stock,buyPrice:d.buyPrice===''?null:amount(d.buyPrice),sellPrice:d.sellPrice===''?null:amount(d.sellPrice),deliveries:[...d.deliveries]}};}
export function duplicate(s:Station,n:string,poi:number):Command {if(!positive(poi))throw Error('invalid_poi');return {type:'duplicate',...base(s),name:name(n),targetPoiId:poi};}
export function resolve(p:Pending,decision:'approve'|'reject'|'cancel'):Command {if(!positive(p.trainerId)||!/^[A-Za-z0-9_-]{16,64}$/.test(p.request.requestKey)||!['approve','reject','cancel'].includes(decision))throw Error('invalid_request');return {type:'resolve',trainerId:p.trainerId,requestKey:p.request.requestKey,decision};}
export function dayLabel(d:number|null){if(d===null)return 'Non impostato';if(!Number.isSafeInteger(d)||d<0)throw Error('invalid_day');return `Giorno ${d}`;}
export function historyFilter(rows:History[],q:string,op:Operation|'all'):History[]{const term=q.trim().toLocaleLowerCase('it');return rows.filter(r=>(op==='all'||r.operation===op)&&(!term||`${r.trainerName} ${r.itemName}`.toLocaleLowerCase('it').includes(term)));}
/** Host uses the existing Master queue/registry, membership + campaign ACL, revision and canonical writers. No new endpoint assumed. */
export interface MasterPort {
 list(scope:MasterScope,signal:AbortSignal):Promise<Station[]>;
 load(scope:MasterScope,id:number,signal:AbortSignal):Promise<Snapshot>;
 pending(scope:MasterScope,id:number,signal:AbortSignal):Promise<Pending[]>;
 history(scope:MasterScope,id:number,cursor:string|null,signal:AbortSignal):Promise<{rows:History[];nextCursor:string|null}>;
 command(scope:MasterScope,command:Command,key:string):Promise<{ok:true;stationId?:number;status?:Status}|{ok:false;notApplied:true}>; // ok:false only if definite no mutation/receipt; conflicts after replay reconciliation
 newKey():string;
}
export function masterKey(s:MasterScope):string{return JSON.stringify([s.sessionKey,s.campaignId,s.membershipRevision]);}
export type MasterState={phase:'idle'|'loading'|'ready'|'error';stations:Station[];selected:number|null;data:Snapshot|null;pending:Pending[];history:History[];nextCursor:string|null;busy:boolean;notice:string;uncertain:boolean};
export class MasterController {
 private generation=0;private scope?:MasterScope;private abort?:AbortController;
 private flights=new Map<string,{command:Command;key:string;busy:boolean}>();
 private state:MasterState={phase:'idle',stations:[],selected:null,data:null,pending:[],history:[],nextCursor:null,busy:false,notice:'',uncertain:false};
 private listeners=new Set<()=>void>();
 constructor(private port:MasterPort){}
 snapshot=()=>this.state;
 isScope=(s:MasterScope)=>!!this.scope&&masterKey(this.scope)===masterKey(s);
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn);};};
 private set(s:MasterState){this.state=s;this.listeners.forEach(fn=>fn());}
 private current(s:MasterScope,g:number){return this.generation===g&&this.scope&&masterKey(this.scope)===masterKey(s);}
 disconnect(){this.generation++;this.abort?.abort();this.scope=undefined;this.set({phase:'idle',stations:[],selected:null,data:null,pending:[],history:[],nextCursor:null,busy:false,notice:'',uncertain:false});}
 connect(s:MasterScope){this.disconnect();this.scope={...s};return this.reload();}
 /** Retain ambiguous command in memory only for this exact membership scope; host owns durable audit. */
 async reload(id:number|null=this.state.selected){const s=this.scope;if(!s)return;const g=++this.generation;this.abort?.abort();const a=this.abort=new AbortController();const flight=this.flights.get(masterKey(s));this.set({phase:'loading',stations:[],selected:id,data:null,pending:[],history:[],nextCursor:null,busy:!!flight?.busy,notice:'',uncertain:!!flight&&!flight.busy});
  try{const stations=await this.port.list(s,a.signal);if(!this.current(s,g))return;const selected=stations.some(x=>x.id===id)?id:stations[0]?.id??null;if(selected===null){this.set({...this.state,phase:'ready',stations,selected:null});return;}const [data,pending,history]=await Promise.all([this.port.load(s,selected,a.signal),this.port.pending(s,selected,a.signal),this.port.history(s,selected,null,a.signal)]);if(data.station.id!==selected)throw Error('invalid_station');if(this.current(s,g))this.set({...this.state,phase:'ready',stations,selected,data,pending,history:history.rows,nextCursor:history.nextCursor});}
  catch{if(this.current(s,g))this.set({...this.state,phase:'error',data:null,pending:[],history:[],nextCursor:null,notice:'Impossibile caricare dati autorizzati.'});}
 }
 async more(){const s=this.scope, cursor=this.state.nextCursor,id=this.state.selected;if(!s||id===null||cursor===null||this.state.phase!=='ready'||this.state.busy)return;const g=this.generation;const a=this.abort;if(!a)return;this.set({...this.state,busy:true});try{const page=await this.port.history(s,id,cursor,a.signal);if(this.current(s,g)){const seen=new Set(this.state.history.map(h=>h.id));this.set({...this.state,history:[...this.state.history,...page.rows.filter(h=>{if(seen.has(h.id))return false;seen.add(h.id);return true;})],nextCursor:page.nextCursor===cursor?null:page.nextCursor,busy:false});}}catch{if(this.current(s,g))this.set({...this.state,busy:false,notice:'Storico non aggiornato.'});}}
 async submit(cmd:Command){const s=this.scope;if(!s||this.state.phase!=='ready'||this.state.busy||this.flights.has(masterKey(s)))throw Error('command_pending');if(cmd.type!=='resolve'&&(cmd.stationId!==this.state.selected||cmd.expectedRevision!==this.state.data?.station.revision))throw Error('stale_revision');if(cmd.type==='resolve'&&!this.state.pending.some(p=>p.trainerId===cmd.trainerId&&p.request.requestKey===cmd.requestKey))throw Error('stale_request');this.flights.set(masterKey(s),{command:structuredClone(cmd),key:this.port.newKey(),busy:false});await this.retry();}
 async retry(){const s=this.scope;if(!s)return;const f=this.flights.get(masterKey(s));if(!f||f.busy)return;f.busy=true;this.set({...this.state,busy:true,uncertain:false,notice:''});try{const result=await this.port.command(s,f.command,f.key);if(result.ok!==true&&!(result.ok===false&&result.notApplied===true))throw Error('invalid_result');if(this.flights.get(masterKey(s))===f)this.flights.delete(masterKey(s));if(this.isScope(s)){this.set({...this.state,busy:false,uncertain:false});await this.reload(result.ok&&f.command.type==='duplicate'&&result.stationId?result.stationId:this.state.selected);if(!result.ok&&this.scope&&masterKey(this.scope)===masterKey(s))this.set({...this.state,notice:'Comando non applicato. Dati ricaricati.'});}}
  catch{f.busy=false;if(this.isScope(s))this.set({...this.state,busy:false,uncertain:true,notice:'Esito non verificato. Riprova lo stesso comando, senza modificarlo.'});}}
 /** Host must discard the whole controller on logout; uncertain writes stay scoped, never silently re-submit for another membership. */
}
