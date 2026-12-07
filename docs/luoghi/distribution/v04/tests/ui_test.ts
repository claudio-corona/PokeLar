import {decodeCatalog,decodeOwned,quantity,amount,stockLabel,build,actorKey,scopeKey,Journal,PlayerController} from '../ts/player';
import type {PlayerPort,Scope} from '../ts/player';
import {configure,saveRow,duplicate,resolve,draft,rowDraft,dayLabel,historyFilter,MasterController} from '../ts/master';
import type {Station,StockRow,Pending,History,MasterPort,MasterScope,Command} from '../ts/master';
import type {Request} from '../../v03/ts/distribution';
let count=0;
function eq(a:unknown,b:unknown){count++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error(`Assertion ${count}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);}
function yes(x:unknown){eq(!!x,true);}
function fail(f:()=>unknown){let threw=false;try{f();}catch{threw=true;}yes(threw);}
async function reject(f:()=>Promise<unknown>){let threw=false;try{await f();}catch{threw=true;}yes(threw);}
function deferred<T>(){let resolve!:(x:T)=>void;let reject!:(e:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const scope:Scope={sessionKey:'demo-session',campaignId:'demo-a',trainerId:1,stationId:21,contextRevision:'rev-1'};
const scope2:Scope={...scope,campaignId:'demo-b'};
const raw=(id=21)=>({ok:true,stationId:id,operations:{withdraw:'free',deposit:'request',purchase:'free',sell:'free'},items:[{id:31,itemId:10,name:'Prodotto A',stock:4,buyPrice:5,sellPrice:2,deliveries:['bag','consume'],masterNotes:'hidden'},{id:32,itemId:11,name:'Prodotto B',stock:null,deliveries:['bag']}],privateNote:'hidden'});
const owned=[{inventoryId:51,itemId:10,name:'Prodotto A',transferableQty:3,intact:true,secret:'hidden'}];
const key='synthetic_key_00001';
const selection={operation:'withdraw' as const,id:31,quantity:'2',delivery:'bag' as const};
const c=decodeCatalog(raw(),21);const own=decodeOwned(owned);
eq(c.items[0].stock,4);eq(c.items[1].stock,null);eq(c.items[0].name,'Prodotto A');eq('privateNote'in c,false);eq('masterNotes'in c.items[0],false);eq('secret'in own[0],false);
for(const bad of [{...raw(),ok:false},{...raw(),stationId:22},{...raw(),operations:{withdraw:'free'}},{...raw(),items:[...raw().items,raw().items[0]]},{...raw(),items:[{...raw().items[0],stock:-1}]},{...raw(),items:[{...raw().items[0],stock:undefined}]},{...raw(),items:[{...raw().items[0],deliveries:['bag','bag']}]},{...raw(),items:[{...raw().items[0],buyPrice:0.1}]}])fail(()=>decodeCatalog(bad,21));
fail(()=>decodeOwned([{...owned[0],transferableQty:-1}]));fail(()=>decodeOwned([...owned,...owned]));fail(()=>decodeOwned([{...owned[0],intact:'true'}]));
for(const s of ['0','-1','1.2','2e2','01',' 2','2147483648','Infinity',''])fail(()=>quantity(s));eq(quantity('2147483647'),2147483647);eq(quantity('100'),100);eq(amount('0'),0);fail(()=>amount('-1'));eq(stockLabel(null),'Illimitata');eq(stockLabel(0),'0');
const request=build(c,own,selection,key);eq(request,{requestKey:key,stationId:21,quantity:2,expectedUnitPrice:0,operation:'withdraw',rowId:31,delivery:'bag'});
eq(build(c,own,{operation:'purchase',id:31,quantity:'1',delivery:'consume'},key).expectedUnitPrice,5);
eq(build(c,own,{operation:'deposit',id:51,quantity:'3'},key).expectedUnitPrice,0);
eq(build(c,own,{operation:'sell',id:51,quantity:'3'},key).expectedUnitPrice,2);
eq(build(c,own,{operation:'withdraw',id:32,quantity:'1000'},key).quantity,1000);
fail(()=>build(c,own,{...selection,delivery:undefined},key));fail(()=>build(c,own,{...selection,quantity:'5'},key));fail(()=>build(c,own,{operation:'sell',id:51,quantity:'4'},key));fail(()=>build(c,[{...own[0],intact:false}],{operation:'deposit',id:51,quantity:'1'},key));
yes(actorKey(scope)!==actorKey(scope2));yes(scopeKey(scope)!==scopeKey({...scope,contextRevision:'rev-2'}));
const journal=new Journal();journal.start(scope,request);eq(journal.get(scope2),undefined);eq(journal.get({...scope,stationId:22}),undefined);fail(()=>journal.start(scope,request));eq(journal.lock(scope),request);fail(()=>journal.lock(scope));journal.update(scope,key,'pending');journal.clearTerminal(scope);eq(journal.get(scope)?.status,'pending');journal.update(scope,key,'applied');journal.clearTerminal(scope);eq(journal.get(scope),undefined);journal.start(scope,request);journal.start(scope2,request);journal.clearActor(scope);eq(journal.get(scope),undefined);yes(journal.get(scope2));
async function playerTests(){
 let submits:Request[]=[], refreshes=0, keys=0, mode:'pending'|'applied'|'rejected'|'cancelled'|'error'|'failed'='pending';let readDelay:ReturnType<typeof deferred<unknown>>|null=null;let writeDelay:ReturnType<typeof deferred<unknown>>|null=null;let deny=false;let refreshFail=false;
 const port:PlayerPort={catalog:async(s)=>{if(deny)throw Error('403');return readDelay?readDelay.promise:raw(s.stationId);},owned:async()=>owned,submit:async(s,r)=>{submits.push({...r});if(writeDelay)return {kind:'receipt',body:await writeDelay.promise};if(mode==='error')throw Error('network');if(mode==='failed')return {kind:'not_applied'};return {kind:'receipt',body:{ok:true,requestKey:r.requestKey,status:mode}};},refreshCanonical:async()=>{refreshes++;if(refreshFail)throw Error('network');},newKey:()=>`synthetic_key_${String(++keys).padStart(6,'0')}`};
 const j=new Journal(),p=new PlayerController(port,j);let notifications=0;const unsub=p.subscribe(()=>notifications++);
 await p.connect(scope);eq(p.snapshot().phase,'ready');yes(p.isScope(scope));eq(p.isScope(scope2),false);eq(p.snapshot().catalog?.items.length,2);
 await p.submit(selection);eq(p.snapshot().entry?.status,'pending');eq(refreshes,0);eq(p.snapshot().catalog?.items[0].stock,4);await reject(()=>p.submit(selection));
 mode='applied';await p.check();eq(submits[0],submits[1]);eq(keys,1);eq(refreshes,1);eq(p.snapshot().entry?.status,'applied');p.acknowledge();eq(p.snapshot().entry,undefined);
 mode='error';await p.submit(selection);eq(p.snapshot().entry?.status,'uncertain');const uncertain=p.snapshot().entry?.request;mode='rejected';await p.check();eq(submits.at(-1),uncertain);eq(p.snapshot().entry?.status,'rejected');p.acknowledge();
 mode='failed';await p.submit(selection);eq(p.snapshot().entry?.status,'failed');p.acknowledge();eq(p.snapshot().entry,undefined);
 mode='applied';refreshFail=true;await p.submit(selection);eq(p.snapshot().phase,'error');eq(p.snapshot().catalog,null);eq(p.snapshot().entry?.status,'applied');p.acknowledge();refreshFail=false;await p.refresh();eq(p.snapshot().phase,'ready');
 // Read race: original station/campaign reply after newer context must be ignored.
 const old=deferred<unknown>();readDelay=old;const reading=p.connect(scope);eq(p.snapshot().catalog,null);readDelay=null;await p.connect({...scope2,stationId:22});old.resolve(raw());await reading;eq(p.snapshot().catalog?.stationId,22);yes(p.isScope({...scope2,stationId:22}));
 // Write race: completion stored for original actor, not rendered for new campaign.
 await p.connect(scope);const d=deferred<unknown>();writeDelay=d;const writing=p.submit(selection);const original=j.get(scope)?.request;yes(j.get(scope)?.busy);await p.connect(scope2);eq(p.snapshot().entry,undefined);writeDelay=null;d.resolve({ok:true,requestKey:original?.requestKey,status:'pending'});await writing;eq(p.snapshot().entry,undefined);eq(j.get(scope)?.status,'pending');await p.connect(scope);eq(p.snapshot().entry?.status,'pending');mode='cancelled';await p.check();eq(p.snapshot().entry?.status,'cancelled');p.acknowledge();
 // On authorization failure clear all service data; no stale stock.
 deny=true;await p.refresh();eq(p.snapshot().phase,'error');eq(p.snapshot().catalog,null);eq(p.snapshot().owned,[]);p.disconnect();eq(p.snapshot().entry,undefined);eq(p.isScope(scope),false);yes(notifications>20);unsub();
}
const station:Station={id:21,revision:'r1',name:'Servizio A',locationLabel:'Stanza A',available:true,acceptUnlisted:false,operations:{withdraw:'request',deposit:'free',purchase:'disabled',sell:'free'}};
const row:StockRow={id:31,itemId:10,name:'Prodotto A',stock:4,available:true,buyPrice:0,sellPrice:null,deliveries:['bag']};
const pend:Pending={trainerId:1,trainerName:'PG A',itemName:'Prodotto A',request};
const h:History={id:'h1',trainerName:'PG A',itemName:'Prodotto A',operation:'withdraw',quantity:2,campaignDay:0,moneyDelta:0};
const md=draft(station);md.operations.withdraw='free';eq(station.operations.withdraw,'request');eq(configure(station,md),{type:'configure',stationId:21,expectedRevision:'r1',config:md});
fail(()=>configure(station,{...md,name:' '}));fail(()=>configure({...station,revision:''},md));const rd=rowDraft(row);rd.deliveries.push('consume');eq(row.deliveries,['bag']);
eq(saveRow(station,31,{...rd,unlimited:true,stock:'bogus'}),{type:'save_row',stationId:21,expectedRevision:'r1',rowId:31,row:{itemId:10,available:true,stock:null,buyPrice:0,sellPrice:null,deliveries:['bag','consume']}});
eq((saveRow(station,null,{...rd,stock:'0'}) as Extract<Command,{type:'save_row'}>).row.stock,0);fail(()=>saveRow(station,31,{...rd,stock:'2147483648'}));fail(()=>saveRow(station,31,{...rd,buyPrice:'2.5'}));fail(()=>saveRow(station,null,{...rd,itemId:0}));fail(()=>saveRow(station,31,{...rd,deliveries:['bag','bag']}));
eq(duplicate(station,'Copia A',99),{type:'duplicate',stationId:21,expectedRevision:'r1',name:'Copia A',targetPoiId:99});fail(()=>duplicate(station,'Copia A',0));eq(resolve(pend,'approve'),{type:'resolve',trainerId:1,requestKey:key,decision:'approve'});eq('quantity'in resolve(pend,'approve'),false);eq(dayLabel(0),'Giorno 0');eq(dayLabel(null),'Non impostato');fail(()=>dayLabel(-1));eq(historyFilter([h],'prodotto','withdraw'),[h]);eq(historyFilter([h],'pg','sell'),[]);
async function masterTests(){const s:MasterScope={sessionKey:'master-session',campaignId:'demo-a',membershipRevision:'1'};const s2={...s,campaignId:'demo-b'};let cmds:{cmd:Command;key:string}[]=[],keys=0,mode:'ok'|'error'|'failed'='ok',more=false;let delay:ReturnType<typeof deferred<Station[]>>|null=null;let commandDelay:ReturnType<typeof deferred<{ok:true}>>|null=null;
 const port:MasterPort={list:async()=>delay?delay.promise:[station],load:async(_,id)=>({station:{...station,id},rows:[row]}),pending:async()=>[pend],history:async(_,id,cursor)=>cursor?{rows:[h,{...h,id:'h2',campaignDay:null},{...h,id:'h2',campaignDay:null}],nextCursor:null}:{rows:[h],nextCursor:'c1'},command:async(_,cmd,k)=>{cmds.push({cmd:structuredClone(cmd),key:k});if(commandDelay)return commandDelay.promise;if(mode==='error')throw Error('network');return mode==='failed'?{ok:false,notApplied:true}:{ok:true};},newKey:()=>`master_key_${String(++keys).padStart(6,'0')}`};
 const p=new MasterController(port);await p.connect(s);eq(p.snapshot().phase,'ready');eq(p.snapshot().selected,21);eq(p.snapshot().pending.length,1);await p.more();eq(p.snapshot().history.map(x=>x.id),['h1','h2']);eq(p.snapshot().nextCursor,null);
 await reject(()=>p.submit(configure({...station,revision:'stale'},md)));await reject(()=>p.submit(resolve({...pend,trainerId:2},'approve')));eq(cmds.length,0);
 mode='error';await p.submit(configure(station,md));eq(p.snapshot().uncertain,true);await reject(()=>p.submit(duplicate(station,'Copia',99)));mode='ok';await p.retry();eq(cmds[0],cmds[1]);eq(keys,1);eq(p.snapshot().uncertain,false);
 mode='failed';await p.submit(resolve(pend,'reject'));eq(p.snapshot().uncertain,false);yes(p.snapshot().notice.includes('non applicato'));eq(p.snapshot().phase,'ready');
 const old=deferred<Station[]>();delay=old;const reading=p.connect(s);delay=null;await p.connect(s2);old.resolve([{...station,id:99}]);await reading;eq(p.snapshot().selected,21);yes(p.isScope(s2));eq(p.isScope(s),false);p.disconnect();eq(p.snapshot().data,null);eq(p.snapshot().history,[]);eq(p.snapshot().pending,[]);
 // A response from a Master command in campaign A cannot populate campaign B.
 await p.connect(s);mode='ok';const deferredCommand=deferred<{ok:true}>();commandDelay=deferredCommand;const command=p.submit(resolve(pend,'approve'));yes(p.snapshot().busy);await reject(()=>p.submit(resolve(pend,'reject')));await p.connect(s2);eq(p.snapshot().busy,false);commandDelay=null;deferredCommand.resolve({ok:true});await command;yes(p.isScope(s2));eq(p.snapshot().uncertain,false);eq(p.snapshot().selected,21);
 // On returning to the original scope a finished command is not retried.
 await p.connect(s);const last=cmds.length;await p.retry();eq(cmds.length,last);
 mode='error';await p.submit(configure(station,md));eq(p.snapshot().uncertain,true);const prior=cmds.at(-1);await p.connect(s2);eq(p.snapshot().uncertain,false);mode='ok';await p.connect(s);eq(p.snapshot().uncertain,true);await p.retry();eq(cmds.at(-1),prior);eq(p.snapshot().uncertain,false);
}
(async()=>{await playerTests();await masterTests();console.log(`Distribution v0.4 UI state/client: ${count} assertions passed`);})().catch(e=>{console.error(e);throw e;});
