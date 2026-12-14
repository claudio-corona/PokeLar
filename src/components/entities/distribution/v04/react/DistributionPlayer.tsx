import {itemThumbnail} from '../../../../../services/itemThumbnail';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ArrowDownToLine,ArrowUpFromLine,Backpack,CheckCircle2,Package,Plus,Minus,RefreshCw,Search,ShoppingCart,Wallet} from 'lucide-react';
import {SilphDialog,SilphTransferChoice} from '../../../../SilphTransferDialog';
import {ProtectedImage} from '../../../../ProtectedImage';
import {silphAction,silphSecondary} from '../../../../silphTheme';
import {resolveMergedItemImageUrl} from '../../../../../services/pokeApiItemService';
import {LABELS,OPS,scopeKey,stockLabel,build} from '../ts/player';
import type {PlayerController,Scope,Selection} from '../ts/player';
import {MAX_QUANTITY} from '../../v03/ts/distribution';
import type {Delivery,Operation,ItemPresentation} from '../../v03/ts/distribution';

const icons={withdraw:ArrowDownToLine,deposit:ArrowUpFromLine,purchase:ShoppingCart,sell:Wallet};
type Card=ItemPresentation&{id:number;name:string;stock:number|null;price?:number;disabled:boolean};
const field='w-full min-w-0 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60 disabled:opacity-50';

function ItemImage({item}:{item:Card}){
 const src=resolveMergedItemImageUrl(item.name,item.imageUrl);
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[src]);
 return <span className="flex size-14 sm:size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-slate-900 p-1">
   {src&&!failed?<ProtectedImage src={itemThumbnail(src)} alt={item.name} referrerPolicy="no-referrer" loading="lazy" className="size-full object-contain drop-shadow-sm" style={{imageRendering:src.startsWith('/assets/aistudio/')?'auto':'pixelated'}} onError={()=>setFailed(true)}/>:<Package className="size-6 text-slate-500" aria-hidden="true"/>}
 </span>;
}

export function DistributionPlayer({controller,scope,title,onClose}:{controller:PlayerController;scope:Scope;title:string;onClose:()=>void}){
 const key=scopeKey(scope);const state=useSyncExternalStore(controller.subscribe,controller.snapshot,controller.snapshot);
 useEffect(()=>{void controller.connect(scope);return ()=>controller.disconnect();},[controller,key]);
 return <SilphDialog icon={Package} title={title} subtitle="DISTRIBUZIONE SILPH · Scorte e inventario" wide onClose={onClose}>
   <section aria-label="Distribuzione" className="space-y-3">
    {!controller.isScope(scope)?<p role="status" className="text-xs text-slate-400">Caricamento…</p>:<PlayerBody key={key} controller={controller} state={state}/>}
   </section>
 </SilphDialog>;
}

function PlayerBody({controller,state}:{controller:PlayerController;state:ReturnType<PlayerController['snapshot']>}){
 const [op,setOp]=useState<Operation>('withdraw'),[id,setId]=useState(0),[q,setQ]=useState('1'),[delivery,setDelivery]=useState<Delivery|undefined>(),[error,setError]=useState(''),[query,setQuery]=useState('');
 const c=state.catalog,e=state.entry,blocked=!!e||state.phase!=='ready';
 const inwards=op==='withdraw'||op==='purchase';
 const row=c?.items.find(x=>x.id===id);
 useEffect(()=>{
   if(c&&c.operations[op]==='disabled'){
     const first=OPS.find(x=>c.operations[x]!=='disabled');
     if(first){setOp(first);setId(0);setQ('1');setDelivery(undefined);}
   }
 },[c,op]);
 const cards:Card[]=inwards?(c?.items??[]).map(x=>({...x,name:x.name??'Articolo '+x.itemId,price:op==='purchase'?x.buyPrice:undefined,disabled:x.stock===0||!x.deliveries.length||(op==='purchase'&&x.buyPrice===undefined)})):
 state.owned.filter(x=>x.intact&&x.transferableQty>0).map(x=>{
   const listed=c?.items.find(r=>r.itemId===x.itemId);
   return {...x,id:x.inventoryId,stock:x.transferableQty,price:op==='sell'?listed?.sellPrice:undefined,disabled:op==='sell'&&listed?.sellPrice===undefined};
 });
 const selected=cards.find(x=>x.id===id);
 const summary=useRef<HTMLDivElement>(null);
 const visible=cards.filter(x=>[x.name,x.category,x.description,x.effect].some(v=>v?.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))));
 let preview:ReturnType<typeof build>|null=null;
 if(c)try{preview=build(c,state.owned,{operation:op,id,quantity:q,delivery},'preview_only_0001');}catch{/* incomplete/invalid selection */}
 const max=Math.min(MAX_QUANTITY,selected?.stock??MAX_QUANTITY);
 const qty=Number(q),validQty=/^[1-9][0-9]*$/.test(q)&&Number.isSafeInteger(qty);
 function selectOperation(x:Operation){setOp(x);setId(0);setQ('1');setDelivery(undefined);setError('');setQuery('');}
 function selectItem(x:number){setId(x);setQ('1');setDelivery(undefined);setError('');if(window.matchMedia('(max-width: 1023px)').matches)requestAnimationFrame(()=>summary.current?.scrollIntoView({block:'nearest'}));}
 async function submit(){setError('');try{const selection:Selection={operation:op,id,quantity:q,delivery};await controller.submit(selection);}catch{setError('Selezione non valida o richiesta già in corso.');}}
 return <>
   <div className="flex flex-wrap items-center justify-between gap-2">
     <span role="status" className="text-xs font-mono text-slate-300">{state.notice||(state.phase==='loading'?'Caricamento scorte…':c?cards.length+' articoli':'')}</span>
     <button type="button" className="silph-tasto-menu ml-auto" disabled={e?.busy||state.phase==='loading'} onClick={()=>void controller.refresh()}><RefreshCw className="size-3"/>Aggiorna</button>
   </div>
   {e&&<aside className="silph-container space-y-2 border-emerald-500/40" aria-live="polite">
     <strong className="text-xs font-mono text-emerald-300">{LABELS[e.request.operation]} · {e.request.quantity} unità</strong>
     <p className="text-sm">{e.status==='pending'?'In attesa del Master':e.status==='uncertain'?'Esito da verificare':e.status==='applied'?'Operazione completata':e.status==='failed'?'Operazione non eseguita':e.status==='cancelled'?'Richiesta annullata':'Richiesta rifiutata'}</p>
     {['pending','uncertain'].includes(e.status)?<button type="button" className={silphSecondary} disabled={e.busy} onClick={()=>void controller.check()}>{e.busy?'Verifica in corso…':'Controlla la stessa richiesta'}</button>:<button type="button" className={silphAction} onClick={()=>controller.acknowledge()}>Continua</button>}
   </aside>}
   {c&&<fieldset disabled={blocked} className="min-w-0 space-y-3">
     <legend className="sr-only">Operazione</legend>
     <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
       {OPS.map(x=>{const Icon=icons[x];return <button type="button" key={x} aria-pressed={x===op} disabled={c.operations[x]==='disabled'} className={'flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-mono font-bold transition-colors disabled:opacity-35 disabled:cursor-not-allowed '+(x===op?'border-emerald-400/70 bg-emerald-950/60 text-emerald-200':'border-slate-800 bg-slate-900 text-slate-300 hover:border-emerald-500/40')} onClick={()=>selectOperation(x)}><Icon className="size-4 shrink-0"/>{LABELS[x]}</button>;})}
     </div>
     <p className="text-xs font-mono text-slate-400">{c.operations[op]==='request'?'Richiede autorizzazione Master':c.operations[op]==='free'?'Operazione libera':'Operazione non disponibile'}</p>
     <div className="grid gap-3 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] items-start">
       <div className="silph-container min-w-0 space-y-2">
         <div className="silph-titolo-container"><h3 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-emerald-300"><Package className="size-4"/>{inwards?'Articoli disponibili':'Oggetti nella Borsa'}</h3></div>
         <label className="relative block"><span className="sr-only">Cerca articolo</span><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-500"/><input type="search" className={field+' pl-8'} placeholder="Cerca per nome, categoria o effetto…" value={query} onChange={event=>setQuery(event.target.value)}/></label>
         {!visible.length&&<p className="py-3 text-xs text-slate-400">Nessun articolo disponibile.</p>}
         <div className="space-y-2" role="group" aria-label="Selezione articolo">
           {visible.map(x=><button type="button" key={x.id} aria-pressed={x.id===id} disabled={x.disabled||c.operations[op]==='disabled'} onClick={()=>selectItem(x.id)} className={'w-full flex items-start gap-2.5 p-2.5 rounded-xl border text-left min-w-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed '+(x.id===id?'bg-emerald-950/45 border-emerald-400/80 ring-1 ring-emerald-400/20':'bg-slate-950/80 border-slate-800 hover:border-emerald-500/50')}>
             <ItemImage item={x}/>
             <span className="flex-1 min-w-0 space-y-1">
               <span className="flex flex-wrap items-center gap-1.5"><strong className="font-mono text-xs text-slate-100 break-words">{x.name}</strong>
                 {x.category&&<span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[10px] text-slate-400">{x.category}</span>}
                 <span className={'px-1.5 py-0.5 rounded border font-mono text-[10px] '+(x.stock===0?'bg-slate-900 border-slate-700 text-slate-400':'bg-emerald-950/70 border-emerald-500/30 text-emerald-300')}>{x.stock===0?'Esaurito':(inwards?'Scorta: ':'In Borsa: ')+stockLabel(x.stock)}</span>
                 {x.price!==undefined&&<span className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-500/30 font-mono text-[10px] text-amber-300">{x.price} ₽</span>}
               </span>
               {x.description&&<span className="block text-xs leading-relaxed text-slate-300 whitespace-pre-wrap break-words">{x.description}</span>}
               {x.effect&&x.effect!==x.description&&<span className="block rounded border border-slate-800 bg-slate-900 p-1.5 text-[11px] text-slate-300 whitespace-pre-wrap break-words"><span className="block text-[10px] font-semibold uppercase text-cyan-400">Effetto e meccanica GDR</span>{x.effect}</span>}
             </span>
             {x.id===id?<CheckCircle2 className="size-4 shrink-0 text-emerald-300"/>:<span className="size-4 rounded-full border border-slate-600 shrink-0" aria-hidden="true"/>}
           </button>)}
         </div>
       </div>
       <div ref={summary} className="silph-container min-w-0 space-y-3 lg:sticky lg:top-0">
         <div className="silph-titolo-container"><h3 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-emerald-300"><Backpack className="size-4"/>Riepilogo operazione</h3></div>
         {!selected?<p className="text-xs text-slate-400">Seleziona un articolo per scegliere la quantità e confermare.</p>:<>
           <div className="flex items-center gap-3"><ItemImage item={selected}/><div className="min-w-0"><strong className="block text-sm text-slate-100 break-words">{selected.name}</strong><p className="text-xs font-mono text-emerald-300">{inwards?'Scorta disponibile: ':'In Borsa: '}{stockLabel(selected.stock)}</p></div></div>
           <label className="block font-mono text-xs text-slate-300" htmlFor="distribution-quantity">Quantità</label>
           <div className="flex items-center gap-2">
             <button type="button" aria-label="Diminuisci quantità" className={silphSecondary+' min-h-10'} disabled={!validQty||qty<=1} onClick={()=>setQ(String(qty-1))}><Minus className="size-4"/></button>
             <input id="distribution-quantity" type="text" inputMode="numeric" className={field+' text-center min-h-10'} value={q} onChange={event=>setQ(event.target.value)}/>
             <button type="button" aria-label="Aumenta quantità" className={silphSecondary+' min-h-10'} disabled={!validQty||qty>=max} onClick={()=>setQ(String(qty+1))}><Plus className="size-4"/></button>
           </div>
           {inwards&&row&&row.deliveries.length>1&&<fieldset className="space-y-2"><legend className="text-xs font-mono text-slate-300 mb-1">Consegna</legend>{row.deliveries.map(d=><SilphTransferChoice key={d} group="distribution-delivery" value={d} selected={delivery===d} onSelect={()=>setDelivery(d)} name={d==='bag'?'Aggiungi alla Borsa':'Consuma immediatamente'} disabled={blocked}/>)}</fieldset>}
           {inwards&&row?.deliveries.length===1&&<p className="text-xs text-slate-300">{row.deliveries[0]==='bag'?'Consegna in Borsa':'Consumo immediato'}</p>}
           {selected.price!==undefined&&<div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2 text-xs text-amber-300 font-mono"><p>Prezzo unitario: {selected.price} ₽</p>{preview&&<p className="font-bold mt-1">Totale: {preview.expectedUnitPrice*preview.quantity} ₽</p>}</div>}
           <button type="button" className={silphAction+' min-h-10 w-full'} disabled={!preview||selected.disabled||c.operations[op]==='disabled'} onClick={()=>void submit()}>{c.operations[op]==='request'?'Invia richiesta':op==='withdraw'&&preview?.operation==='withdraw'&&preview.delivery==='bag'?'Aggiungi alla Borsa':LABELS[op]}</button>
         </>}
       </div>
     </div>
   </fieldset>}
   {error&&<p role="alert" className="text-xs text-amber-300">{error}</p>}
 </>;
}
