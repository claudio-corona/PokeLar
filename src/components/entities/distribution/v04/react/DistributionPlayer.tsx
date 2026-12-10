import {useEffect,useState,useSyncExternalStore} from 'react';
import type {FormEvent} from 'react';
import {LABELS,OPS,scopeKey,stockLabel,build} from '../ts/player';
import type {PlayerController,Scope,Selection} from '../ts/player';
import type {Delivery,Operation} from '../../v03/ts/distribution';
import './distribution.css';
export function DistributionPlayer({controller,scope,title,onClose}:{controller:PlayerController;scope:Scope;title:string;onClose:()=>void}){
 const key=scopeKey(scope);const state=useSyncExternalStore(controller.subscribe,controller.snapshot,controller.snapshot);
 useEffect(()=>{void controller.connect(scope);return ()=>controller.disconnect();},[controller,key]);
 return <section className="dist-panel" aria-label="Distribuzione"><header className="dist-bar"><h2>{title}</h2><button onClick={onClose}>Chiudi</button></header>{!controller.isScope(scope)?<p>Caricamento…</p>:<PlayerBody key={key} controller={controller} state={state}/>}</section>;
}
function PlayerBody({controller,state}:{controller:PlayerController;state:ReturnType<PlayerController['snapshot']>}){
 const [op,setOp]=useState<Operation>('withdraw'),[id,setId]=useState(0),[q,setQ]=useState('1'),[delivery,setDelivery]=useState<Delivery|undefined>(),[error,setError]=useState(''),[query,setQuery]=useState('');
 const matches=(name:string)=>name.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'));
 const c=state.catalog,e=state.entry,blocked=!!e||state.phase!=='ready';const inwards=op==='withdraw'||op==='purchase';
 const row=c?.items.find(x=>x.id===id);const owned=state.owned.find(x=>x.inventoryId===id);const price=op==='purchase'?row?.buyPrice:op==='sell'?c?.items.find(x=>x.itemId===owned?.itemId)?.sellPrice:0;
 let preview:ReturnType<typeof build>|null=null;
 if(c)try{preview=build(c,state.owned,{operation:op,id,quantity:q,delivery},'preview_only_0001');}catch{/* incomplete/invalid selection */}
 function selectOperation(x:Operation){setOp(x);setId(0);setQ('1');setDelivery(undefined);setError('');}
 function selectItem(x:number){setId(x);setQ('1');setDelivery(undefined);setError('');}
 async function submit(event:FormEvent){event.preventDefault();setError('');try{const selection:Selection={operation:op,id,quantity:q,delivery};await controller.submit(selection);}catch{setError('Selezione non valida o richiesta già in corso.');}}
 return <>
 <div className="dist-bar"><button disabled={e?.busy||state.phase==='loading'} onClick={()=>void controller.refresh()}>Aggiorna</button><span role="status">{state.notice|| (state.phase==='loading'?'Caricamento…':'')}</span></div>
 {e&&<aside className="dist-notice" aria-live="polite"><strong>{LABELS[e.request.operation]} · {e.request.quantity} unità</strong><p>{e.status==='pending'?'In attesa del Master':e.status==='uncertain'?'Esito da verificare':e.status==='applied'?'Operazione completata':e.status==='failed'?'Operazione non eseguita':e.status==='cancelled'?'Richiesta annullata':'Richiesta rifiutata'}</p>{['pending','uncertain'].includes(e.status)?<button disabled={e.busy} onClick={()=>void controller.check()}>{e.busy?'Verifica in corso…':'Controlla la stessa richiesta'}</button>:<button onClick={()=>controller.acknowledge()}>Continua</button>}</aside>}
 {c&&<form onSubmit={submit}><fieldset disabled={blocked}><legend>Operazione</legend><div className="dist-actions">{OPS.map(x=><button type="button" key={x} aria-pressed={x===op} disabled={c.operations[x]==='disabled'} onClick={()=>selectOperation(x)}>{LABELS[x]}</button>)}</div>
 <p>{c.operations[op]==='request'?'Richiede autorizzazione Master':c.operations[op]==='free'?'Operazione libera':'Operazione non disponibile'}</p>
 <label>Cerca articolo<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <label>Articolo<select value={id} onChange={event=>selectItem(Number(event.target.value))}><option value={0}>Seleziona</option>{inwards?c.items.filter(x=>x.id===id||matches(x.name??`Articolo ${x.itemId}`)).map(x=><option key={x.id} value={x.id} disabled={x.stock===0}>{x.name??`Articolo ${x.itemId}`} · {stockLabel(x.stock)}</option>):state.owned.filter(x=>x.intact&&x.transferableQty>0&&(x.inventoryId===id||matches(x.name))).map(x=><option key={x.inventoryId} value={x.inventoryId}>{x.name} · {x.transferableQty}</option>)}</select></label>
 {inwards&&row&&<p>Scorta disponibile: {stockLabel(row.stock)}</p>}
 <div className="dist-quantity"><button type="button" aria-label="Diminuisci quantità" disabled={!/^\d+$/.test(q)||Number(q)<=1} onClick={()=>setQ(String(Number(q)-1))}>−</button><label>Quantità<input type="text" inputMode="numeric" value={q} onChange={event=>setQ(event.target.value)}/></label><button type="button" aria-label="Aumenta quantità" disabled={!/^\d+$/.test(q)||!Number.isSafeInteger(Number(q)+1)||Number(q)>=2147483647} onClick={()=>setQ(String(Number(q)+1))}>+</button></div>
 {inwards&&row&&row.deliveries.length>1&&<fieldset><legend>Consegna</legend>{row.deliveries.map(d=><label className="dist-inline" key={d}><input type="radio" name="delivery" checked={delivery===d} onChange={()=>setDelivery(d)}/>{d==='bag'?'Aggiungi alla Borsa':'Consuma immediatamente'}</label>)}</fieldset>}
 {inwards&&row?.deliveries.length===1&&<p>{row.deliveries[0]==='bag'?'Consegna in Borsa':'Consumo immediato'}</p>}
 {price!==undefined&&price!==null&&<p>Prezzo unitario: {price} ₽ {preview&&`· Totale: ${preview.expectedUnitPrice*preview.quantity} ₽`}</p>}
 {inwards&&<div className="dist-scroll"><table><caption>Scorte della struttura</caption><thead><tr><th>Articolo</th><th>Scorta</th><th>Acquisto</th><th>Vendita</th></tr></thead><tbody>{c.items.map(x=><tr key={x.id}><td>{x.name??`Articolo ${x.itemId}`}</td><td>{stockLabel(x.stock)}</td><td>{x.buyPrice??'—'}</td><td>{x.sellPrice??'—'}</td></tr>)}</tbody></table></div>}
 <button className="dist-primary" type="submit" disabled={!preview||c.operations[op]==='disabled'}>{c.operations[op]==='request'?'Invia richiesta':LABELS[op]}</button></fieldset></form>}
 {error&&<p role="alert">{error}</p>}</>;
}
