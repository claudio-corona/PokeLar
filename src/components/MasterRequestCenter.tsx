import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Bell,BellRing,Inbox,MapPin,Box,Leaf,Hammer,Wrench,Swords,Check,X,Clock,RefreshCw,Search,ChevronRight,ClipboardCheck} from 'lucide-react';
import type {BoundCampaignClient} from '../services/campaignSession';
import {silphAction,silphSecondary,silphMasterAction} from './silphTheme';
import {masterField} from './MasterRecordFields';
import {SilphDialog,SilphDialogHeader} from './SilphTransferDialog';
import {EntityOperationQueue} from './EntityOperationQueue';
import {ApprovalForm,TrainingReconcile} from './TrainingWorkspace';
import {Reconcile} from './RepairWorkspace';
import {ProgressionPanel} from './ProgressionPanel';
import type {ComponentProps} from 'react';

type Source='location'|'entity'|'cf'|'training'|'legacy-training'|'repair';
type RequestState='pending'|'running'|'closed';
type RequestRow={key:string;source:Source;id:string;category:string;state:RequestState;actor:string;title:string;detail:string;status:string;revision?:string};
type Snapshot={rows:RequestRow[];unavailable:string[]};
type Detail={row:RequestRow;decision?:boolean};
const stateLabels:Record<string,string>={pending:'Da valutare',running:'In esecuzione',closed:'Conclusa',approved:'Approvata',applied:'Applicata',rejected:'Rifiutata',declined:'Rifiutata',cancelled:'Annullata',failed:'Fallita',succeeded:'Completata',complete:'Completata',consumed:'Utilizzata',used:'Utilizzata',expired:'Scaduta',stale:'Da aggiornare',requested:'Da autorizzare',started:'In corso'};
const categoryIcons:Record<string,typeof Bell>={'Luoghi':MapPin,'Entità':Box,'Foraging':Leaf,'Crafting e cucina':Hammer,'Riparazioni':Wrench,'Allenamento':Swords};
const categoryColors:Record<string,string>={'Luoghi':'text-cyan-300','Entità':'text-violet-300','Foraging':'text-emerald-300','Crafting e cucina':'text-orange-300','Riparazioni':'text-sky-300','Allenamento':'text-amber-300'};
const labels:Record<string,string>={collection:'Raccolta',extraction:'Estrazione',recovery:'Recupero',distribution:'Distribuzione'};
const label=(v:string)=>labels[v.toLowerCase()]??v;
const changedEvent='pokelar:master-requests-changed';
export function useMasterRequests(client?:BoundCampaignClient,scope?:string){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState<string|null>(null),[detail,setDetail]=useState<Detail|null>(null),[toast,setToast]=useState<RequestRow|null>(null);
 const active=useRef(0),reading=useRef<Promise<void>|null>(null),writing=useRef(false),previous=useRef<Set<string>|null>(null);
 const refresh=useCallback(async(fresh=false):Promise<void>=>{
   if(!client)return;
   const epoch=active.current;
   if(reading.current){await reading.current;if(!fresh||active.current!==epoch)return;if(reading.current){await reading.current;return;}}
   setLoading(true);
   const request=(async()=>{
     try{
       const v=await client.scoped<Snapshot>('/api/admin/requests');
       if(active.current!==epoch)return;
       const keys=new Set(v.rows.filter(r=>r.state==='pending').map(r=>r.key));
       if(previous.current){const next=v.rows.find(r=>r.state==='pending'&&!previous.current!.has(r.key));if(next)setToast(next);}
       previous.current=keys;setSnapshot(v);setError('');
     }catch(e){if(active.current===epoch)setError('Aggiornamento richieste non disponibile: '+String(e));}
     finally{if(active.current===epoch){reading.current=null;setLoading(false);}}
   })();
   reading.current=request;await request;
 },[client,scope]);
 useEffect(()=>{
   ++active.current;reading.current=null;writing.current=false;previous.current=null;setSnapshot(null);setError('');setBusy(null);setDetail(null);setToast(null);
   if(!client)return;
   const tick=()=>{if(document.visibilityState==='visible'&&!writing.current)void refresh();};
   void refresh();const timer=window.setInterval(tick,6000);
   document.addEventListener('visibilitychange',tick);
   return()=>{++active.current;window.clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
 },[client,scope,refresh]);
 useEffect(()=>{if(!toast)return;const id=window.setTimeout(()=>setToast(null),5500);return()=>window.clearTimeout(id);},[toast]);
 const resolved=useCallback(async()=>{await refresh(true);window.dispatchEvent(new Event(changedEvent));},[refresh]);
 async function decide(row:RequestRow,approve:boolean){
   if(!client||writing.current||error||row.state!=='pending'||row.source!=='location')return;
   if(!snapshot?.rows.some(r=>r.key===row.key&&r.state==='pending'))return;
   const epoch=active.current;writing.current=true;setBusy(row.key);
   try{await client.scoped('/api/admin/location-live/requests/'+row.id,'PATCH',{decision:approve?'approve':'reject'});if(active.current===epoch)await resolved();}
   catch(e){if(active.current===epoch){await refresh();setError('Decisione non confermata: '+String(e));}}
   finally{if(active.current===epoch){writing.current=false;setBusy(null);}}
 }
 const rows=snapshot?.rows??[];
 return {rows,loaded:!!snapshot,unavailable:snapshot?.unavailable??[],error,loading,busy,detail,setDetail,toast,setToast,refresh,resolved,decide,pendingCount:rows.filter(r=>r.state==='pending').length,runningCount:rows.filter(r=>r.state==='running').length,closedCount:rows.filter(r=>r.state==='closed').length};
}
type Model=ReturnType<typeof useMasterRequests>;
function RequestCard({r,model,readOnly,compact=false}:{r:RequestRow;model:Model;readOnly:boolean;compact?:boolean}){
 const Icon=categoryIcons[r.category]??ClipboardCheck,canWrite=!readOnly&&!model.error&&!model.busy;
 return <article className={'rounded-lg border border-slate-800 bg-slate-900 p-2.5 space-y-2 '+(compact?'':'min-w-0')}>
   <div className="flex items-start gap-2"><span className={'flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 '+(categoryColors[r.category]??'text-cyan-300')}><Icon className="size-5"/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-1"><span className={'font-mono text-[10px] uppercase '+(categoryColors[r.category]??'text-cyan-300')}>{r.category}</span><span className={'text-[10px] font-mono '+(r.state==='pending'?'text-amber-300':r.state==='running'?'text-cyan-300':'text-slate-400')}>{r.state==='closed'?(stateLabels[r.status]??r.status):stateLabels[r.state]}</span></div><strong className="block text-sm break-words">{r.actor}</strong><p className="text-xs break-words">{label(r.title)}</p>{r.detail&&<p className="text-[11px] text-slate-400 break-words">{r.detail}</p>}</div></div>
   {r.state==='pending'&&<div className="flex flex-wrap justify-end gap-1">
    {r.source==='location'||r.source==='cf'?<><button type="button" className={silphSecondary+' !px-2 !py-1 !text-xs'} disabled={!canWrite} onClick={()=>r.source==='location'?void model.decide(r,false):model.setDetail({row:r,decision:false})}><X className="size-4 text-rose-300"/> Rifiuta</button><button type="button" className={silphAction+' !px-2 !py-1 !text-xs'} disabled={!canWrite} onClick={()=>r.source==='location'?void model.decide(r,true):model.setDetail({row:r,decision:true})}><Check className="size-4"/> Approva</button></>:<button type="button" className={silphAction+' !px-2 !py-1 !text-xs'} disabled={readOnly} onClick={()=>model.setDetail({row:r})}>Valuta <ChevronRight className="size-4"/></button>}
   </div>}
   {r.state==='running'&&['entity','training','legacy-training','repair'].includes(r.source)&&<button type="button" className={silphMasterAction} onClick={()=>model.setDetail({row:r})}>Segui attività <ChevronRight className="size-3.5"/></button>}
 </article>;
}
function RequestNotice({model}:{model:Model}){
 return <>{model.error&&<p role="alert" className="text-xs text-amber-300 break-words">{model.error}</p>}{model.unavailable.length>0&&<p className="text-xs text-amber-300">Registri non disponibili: {model.unavailable.join(', ')}.</p>}{!model.loaded&&!model.error&&<p className="text-xs text-slate-400">Caricamento richieste…</p>}</>;
}
export function MasterRequestNotifications({model,readOnly,onOpenCenter}:{model:Model;readOnly:boolean;onOpenCenter:()=>void}){
 const [open,setOpen]=useState(false);const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);}};document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};},[open]);
 const pending=model.rows.filter(r=>r.state==='pending'),toast=model.toast;
 return <div ref={root} className="relative">
  <button type="button" aria-label={'Centro notifiche: '+(model.loaded?model.pendingCount:'—')+' richieste da valutare'} aria-expanded={open} title="Centro notifiche" className={silphMasterAction+' relative !p-2'} onClick={()=>{setOpen(v=>!v);model.setToast(null);void model.refresh();}}><Bell className="size-5"/>{model.pendingCount>0&&<span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-amber-400 px-1 text-center text-[10px] font-bold text-slate-950">{model.pendingCount}</span>}{(model.error||model.unavailable.length>0)&&<span className="absolute -left-1 -top-1 size-2 rounded-full bg-rose-400"/>}</button>
  {open&&<section aria-label="Centro notifiche" className="fixed right-2 top-14 z-[55] flex w-[min(26rem,calc(100vw-1rem))] max-h-[calc(100dvh-4rem)] flex-col rounded-xl border border-cyan-500/40 bg-slate-950 p-3 shadow-2xl"><header className="flex items-center gap-2 border-b border-slate-800 pb-2"><BellRing className="size-5 text-cyan-300"/><div className="flex-1"><strong className="block text-sm">Centro notifiche</strong><span className="text-xs text-slate-400">{model.pendingCount} da valutare · {model.runningCount} in esecuzione</span></div><button type="button" aria-label="Aggiorna richieste" className={silphMasterAction} disabled={model.loading} onClick={()=>void model.refresh()}><RefreshCw className="size-4"/></button><button type="button" aria-label="Chiudi notifiche" className={silphMasterAction} onClick={()=>setOpen(false)}><X className="size-4"/></button></header>
   <div className="min-h-0 flex-1 space-y-2 overflow-y-auto py-2 [scrollbar-color:#155e75_#020617]"><RequestNotice model={model}/>{model.loaded&&!pending.length&&!model.error&&<p className="p-3 text-center text-xs text-slate-400">Nessuna richiesta da valutare nei registri disponibili.</p>}{pending.map(r=><RequestCard key={r.key} r={r} model={model} readOnly={readOnly} compact/>)}{model.runningCount>0&&<details className="space-y-2"><summary className="cursor-pointer text-xs text-cyan-200">In esecuzione ({model.runningCount})</summary>{model.rows.filter(r=>r.state==='running').map(r=><RequestCard key={r.key} r={r} model={model} readOnly={readOnly} compact/>)}</details>}</div>
   <button type="button" className={silphAction+' w-full'} onClick={()=>{setOpen(false);onOpenCenter();}}>Apri centro richieste <ChevronRight className="size-4"/></button></section>}
  {!open&&toast&&!model.detail&&<div role="status" className="fixed right-2 top-14 z-[54] w-[min(23rem,calc(100vw-1rem))] rounded-xl border border-amber-500/40 bg-slate-950 p-3 shadow-xl"><div className="flex items-center gap-2"><BellRing className="size-5 text-amber-300"/><strong className="flex-1 text-xs text-amber-300">Nuova richiesta</strong><button type="button" className={silphMasterAction} aria-label="Nascondi notifica" onClick={()=>model.setToast(null)}><X className="size-4"/></button></div><p className="mt-1 text-sm">{toast.actor} · {label(toast.title)}</p><button type="button" className={silphMasterAction+' mt-2'} onClick={()=>{setOpen(true);model.setToast(null);}}>Visualizza richieste</button></div>}
 </div>;
}
export function MasterRequestCenter({model,readOnly}:{model:Model;readOnly:boolean}){
 const [state,setState]=useState<RequestState|'all'>('pending'),[category,setCategory]=useState('Tutte'),[query,setQuery]=useState('');
 const categories=['Tutte',...Object.keys(categoryIcons)],q=query.trim().toLocaleLowerCase('it');
 const rows=model.rows.filter(r=>(state==='all'||r.state===state)&&(category==='Tutte'||r.category===category)&&[r.actor,r.title,r.detail,r.category].join(' ').toLocaleLowerCase('it').includes(q));
 return <section className="space-y-3"><header className="flex flex-wrap items-center gap-2"><Inbox className="size-5 text-cyan-300"/><p className="flex-1 text-xs text-slate-400">Registro operativo unificato · aggiornamento automatico</p><button type="button" className={silphSecondary} disabled={model.loading} onClick={()=>void model.refresh()}><RefreshCw className="size-4"/>Aggiorna</button></header><RequestNotice model={model}/>
 <div className="grid grid-cols-3 gap-2">{([['pending','Da valutare',model.pendingCount,ClipboardCheck,'text-amber-300'],['running','In esecuzione',model.runningCount,Clock,'text-cyan-300'],['closed','Storico recente',model.closedCount,Check,'text-emerald-300']] as const).map(([v,title,n,Icon,color])=><button type="button" key={v} aria-pressed={state===v} onClick={()=>setState(state===v?'all':v)} className={'rounded-xl border p-3 text-left '+(state===v?'border-cyan-500 bg-cyan-950/30':'border-slate-800 bg-slate-950')}><span className="flex items-center gap-1 text-xs"><Icon className={'size-4 '+color}/>{title}</span><strong className={'block text-2xl font-mono '+color}>{model.loaded?n:'—'}</strong></button>)}</div>
 <div className="flex flex-wrap gap-1">{categories.map(c=><button type="button" key={c} className={'silph-tasto-menu '+(category===c?'silph-tasto-menu-attivo':'')} onClick={()=>setCategory(c)}>{c}</button>)}</div>
 <label className="relative block"><Search className="absolute left-2 top-2.5 size-4 text-slate-400"/><input type="search" aria-label="Cerca richieste" placeholder="Cerca giocatore, luogo o attività…" className={masterField+' !pl-8'} value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <div className="grid items-start gap-2 lg:grid-cols-2 2xl:grid-cols-3">{rows.map(r=><RequestCard key={r.key} r={r} model={model} readOnly={readOnly}/>)}{model.loaded&&!rows.length&&<p className="text-xs text-slate-400">Nessuna richiesta corrispondente nei registri disponibili.</p>}</div></section>;
}
type EntityTargets=Pick<ComponentProps<typeof EntityOperationQueue>,'instances'|'dimensions'>;
type TrainingEntry=ComponentProps<typeof ApprovalForm>['entry'];
type RepairSession=ComponentProps<typeof Reconcile>['s'];
type Review={id:string;revision:string;status:string;trainerName:string;summary:Record<string,unknown>;command:unknown};
function FocusedEntity({client,row,readOnly,done,close}:{client:BoundCampaignClient;row:RequestRow;readOnly:boolean;done:()=>Promise<void>;close:()=>void}){
 const [targets,setTargets]=useState<EntityTargets|null>(null),[error,setError]=useState('');
 const load=async()=>{setTargets(await client.scoped<EntityTargets>('/api/admin/entities'));};
 useEffect(()=>{let active=true;void client.scoped<EntityTargets>('/api/admin/entities').then(v=>{if(active)setTargets(v);}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[client,row.id]);
 if(!targets)return <SilphDialog icon={Box} title={row.title} onClose={close}><p className="text-xs">{error||'Caricamento valutazione…'}</p></SilphDialog>;
 return <EntityOperationQueue client={client} instances={targets.instances} dimensions={targets.dimensions} readOnly={readOnly} focusId={Number(row.id)} onFocusClose={close} onChanged={async()=>{await done();await load();}}/>;
}
// Independent detail window, not a nested form. The underlying scene remains mounted.
function RequestDetailDialog({title,subtitle,close,busy,children}:{title:string;subtitle:string;close:()=>void;busy:boolean;children:ReactNode}){
 const ref=useRef<HTMLDivElement>(null),closeRef=useRef(close);closeRef.current=close;
 useEffect(()=>{const previous=document.activeElement;ref.current?.focus();return()=>{if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
 return createPortal(<div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3"><section ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl flex-col rounded-xl border border-cyan-500/40 bg-slate-950 shadow-xl outline-none" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();closeRef.current();}if(e.key==='Tab'){const nodes=[...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(n=>n.getClientRects().length>0);if(nodes.length&&((!e.shiftKey&&document.activeElement===nodes.at(-1))||(e.shiftKey&&(document.activeElement===nodes[0]||document.activeElement===e.currentTarget)))){e.preventDefault();(e.shiftKey?nodes.at(-1):nodes[0])?.focus();}}}}><SilphDialogHeader master icon={ClipboardCheck} title={title} subtitle={subtitle} busy={busy} onClose={close}/><div className="min-h-0 overflow-y-auto space-y-3 p-4 [scrollbar-color:#155e75_#020617]">{children}</div></section></div>,document.body);
}
function OtherDetail({client,detail,readOnly,done,close}:{client:BoundCampaignClient;detail:Detail;readOnly:boolean;done:()=>Promise<void>;close:()=>void}){
 const {row}=detail,[data,setData]=useState<{review?:Review;training?:TrainingEntry;repair?:RepairSession;writable?:boolean}|null>(null),[error,setError]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{let live=true;async function load(){
   try{
     if(row.source==='cf'){const v=await client.scoped<{reviews:Review[];writable:boolean}>('/api/admin/activities/cf/reviews');if(live)setData({review:v.reviews.find(r=>r.id===row.id),writable:v.writable});}
     else if(row.source==='training'){const v=await client.scoped<{entries:TrainingEntry[];writable:boolean}>('/api/admin/activities/training');if(live)setData({training:v.entries.find(r=>r.id===row.id),writable:v.writable});}
     else if(row.source==='repair'){const v=await client.scoped<{sessions:RepairSession[];writable:boolean}>('/api/admin/activities/repair');if(live)setData({repair:v.sessions.find(r=>r.id===row.id),writable:v.writable});}
   }catch(e){if(live)setError(String(e));}
 }void load();return()=>{live=false;};},[client,row.source,row.id]);
 const dismiss=()=>{if(lock.current)return;if(note.trim()&&!window.confirm('Abbandonare la motivazione non salvata?'))return;close();};
 async function save(path:string,body:unknown){if(lock.current||readOnly||!data?.writable)return;lock.current=true;setBusy(true);setError('');try{await client.scoped(path,'POST',body);await done();if(alive.current)close();}catch(e){if(alive.current)setError('Decisione non confermata: '+String(e));}finally{lock.current=false;if(alive.current)setBusy(false);}}
 const disabled=readOnly||busy||!data?.writable,review=data?.review,t=data?.training,r=data?.repair;
 return <RequestDetailDialog title={label(row.title)} subtitle={row.actor+' · '+row.category} close={dismiss} busy={busy}>
  {error&&<p role="alert" className="text-xs text-amber-300">{error}</p>}
  {row.source==='legacy-training'?readOnly?<p className="text-xs">Campagna in sola lettura.</p>:<ProgressionPanel client={client} pokemonId={Number(row.id)} master trainingOnly title={row.title} onChanged={done}/>:<>
  {!data&&!error&&<p className="text-xs text-slate-400">Caricamento dettaglio…</p>}
  {data&&!review&&!t&&!r&&<p className="text-xs text-slate-400">Richiesta non più disponibile.</p>}
  {review&&<><div className="grid gap-2 sm:grid-cols-2">{Object.entries(review.summary).filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=><div key={k} className="rounded-lg border border-slate-800 bg-slate-900 p-2"><p className="text-[10px] font-mono text-cyan-200">{({label:'Attività',costUT:'UT richieste',pool:'Riserva dadi',mode:'Modalità',inputs:'Materiali',allocation:'Allocazione',support:'Supporto',target:'Bersaglio',evidence:'Evidenza',notes:'Note'} as Record<string,string>)[k]??k}</p><p className="text-xs break-words whitespace-pre-wrap">{typeof v==='object'?JSON.stringify(v):label(String(v))}</p></div>)}</div><details><summary className="cursor-pointer text-xs text-slate-400">Comando esatto</summary><pre className="text-xs whitespace-pre-wrap break-all">{JSON.stringify(review.command,null,2)}</pre></details>
  {review.status==='pending'?<><label className="block text-xs">Motivazione obbligatoria · capacità e compatibilità verificate<textarea className={masterField} value={note} maxLength={1000} disabled={disabled} onChange={e=>setNote(e.target.value)}/></label><div className="flex justify-end gap-2"><button type="button" className={silphSecondary} disabled={disabled||!note.trim()} onClick={()=>void save('/api/admin/activities/cf/decide-review',{id:review.id,revision:review.revision,approve:false,note})}>Rifiuta</button><button type="button" autoFocus={detail.decision===true} className={silphAction} disabled={disabled||!note.trim()} onClick={()=>void save('/api/admin/activities/cf/decide-review',{id:review.id,revision:review.revision,approve:true,note})}>Autorizza</button></div></>:<p className="text-xs">Richiesta già valutata.</p>}</>}
  {t&&<><p className="text-sm break-words">{t.description}</p>{t.status==='requested'&&<ApprovalForm key={t.id+':'+t.revision} entry={t} disabled={disabled} save={approval=>void save('/api/admin/activities/training/decide',{entryId:t.id,revision:t.revision,approval})}/>}
  {t.session&&<><p className="text-xs text-slate-300">{stateLabels[t.session.status]??t.session.status} · {t.session.result.phase==='pokemon'?'Prova Pokémon':'Prova allenatore'} · {t.session.result.pool} D6</p>{t.session.result.rolls.map((v,i)=><p key={i} className="text-xs">{v.phase==='pokemon'?'Pokémon':'Allenatore'} · {v.successes} successi{v.dice?' · '+v.dice.join(', '):''}</p>)}{t.session.status==='started'&&t.session.suspended&&<TrainingReconcile s={t.session} disabled={disabled} save={command=>void save('/api/admin/activities/training/reconcile',{sessionId:t.session!.id,requestKey:crypto.randomUUID(),command})}/>}</>}</>}
  {r&&<><p className="text-xs">{r.name} · {r.costUT} UT</p>{r.status==='started'&&r.suspended?<Reconcile s={r} disabled={disabled} save={body=>void save('/api/admin/activities/repair/reconcile',body)}/>:<p className="text-xs">Sessione {stateLabels[r.status]??r.status}.</p>}</>}
  </>}
 </RequestDetailDialog>;
}
export function MasterRequestDetail({client,model,readOnly}:{client:BoundCampaignClient;model:Model;readOnly:boolean}){
 if(!model.detail)return null;
 const close=()=>model.setDetail(null),detail=model.detail;
 return detail.row.source==='entity'?<FocusedEntity key={detail.row.key} client={client} row={detail.row} readOnly={readOnly} close={close} done={model.resolved}/>:<OtherDetail key={detail.row.key} client={client} detail={detail} readOnly={readOnly} close={close} done={model.resolved}/>;
}
