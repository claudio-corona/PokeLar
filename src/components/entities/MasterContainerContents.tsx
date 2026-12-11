import {useEffect,useState} from 'react';
import {Package,Plus,Pencil,Trash2,RefreshCw} from 'lucide-react';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {EntityItemImage,EntityItemPicker,type EntityCatalogItem} from './EntityMasterFields';
import {masterField,NumberStepper} from '../MasterRecordFields';
import {silphAction,silphSecondary} from '../silphTheme';
type Loot={id:number;poi_id:number|null;location_id:number;item_id:number|null;item_name:string;quantity:number;notes?:string|null;is_collected:number|boolean;collected_by_trainer_id?:number|null};
type Snapshot={revision:number;loot:Loot[];items?:{id:number;name:string;category?:string;image_url?:string}[]};
type Draft={id:number|null;itemId:number|null;name:string;quantity:number;notes:string;revision:number};
export function MasterContainerContents({client,entityId,poiId,locationId,items,readOnly=false,onDirty,onChanged}:{client:BoundCampaignClient;entityId:number;poiId:number;locationId:number;items?:EntityCatalogItem[];readOnly?:boolean;onDirty?:(v:boolean)=>void;onChanged?:(revision:number)=>void|Promise<void>}){
 const [data,setData]=useState<Snapshot|null>(null),[draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=async()=>{const v=await client.scoped<Snapshot>('/api/admin/location-editor');setData(v);return v;};
 useEffect(()=>{let active=true;setData(null);setDraft(null);void client.scoped<Snapshot>('/api/admin/location-editor').then(v=>{if(active)setData(v);}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[client,entityId,poiId,locationId]);
 useEffect(()=>{onDirty?.(!!draft||busy);},[draft,busy,onDirty]);
 useEffect(()=>()=>onDirty?.(false),[onDirty]);
 const catalog=items??(data?.items??[]).map(i=>({dbId:Number(i.id),name:i.name,category:i.category??'Strumenti',imageUrl:i.image_url}));
 const rows=(data?.loot??[]).filter(r=>r.poi_id!=null&&Number(r.poi_id)===poiId&&Number(r.location_id)===locationId&&!Number(r.is_collected)&&r.collected_by_trainer_id==null);
 const disabled=readOnly||busy;
 function edit(r?:Loot){if(!data||disabled)return;setError('');setDraft({id:r?Number(r.id):null,itemId:r?.item_id==null?null:Number(r.item_id),name:r?.item_name??'',quantity:Number(r?.quantity??1),notes:r?.notes??'',revision:data.revision});}
 async function mutate(remove?:Loot){
  if(disabled||!data||(!remove&&!draft))return;
  if(remove&&!window.confirm('Rimuovere '+remove.item_name+' dal contenitore?'))return;
  setBusy(true);setError('');
  try{
   const target=remove?Number(remove.id):draft!.id;
   const result=await client.scoped<{ok:true;revision:number}>('/api/admin/location-editor','POST',{kind:'loot',id:target,operation:remove?'delete':target===null?'create':'patch',expectedRevision:remove?data.revision:draft!.revision,fields:remove?{containerEntityId:entityId}:{containerEntityId:entityId,locationId,poiId,itemId:draft!.itemId,name:draft!.name.trim(),quantity:draft!.quantity,notes:draft!.notes,isCollected:false}});
   setDraft(null);
   await load();await onChanged?.(result.revision);
  }catch(e){setError(String(e));}finally{setBusy(false);}
 }
 return <section className="silph-container space-y-3"><div className="flex flex-wrap items-center gap-2"><Package className="size-5 text-cyan-300"/><div className="flex-1"><h5 className="font-mono text-xs font-bold uppercase text-cyan-200">Contenuto del contenitore</h5><p className="text-xs text-slate-400">{rows.length} articoli · {rows.reduce((n,r)=>n+Number(r.quantity),0)} oggetti</p></div><button type="button" className={silphSecondary} disabled={busy||!!draft} aria-label="Aggiorna contenuto" onClick={()=>void load().catch(e=>setError(String(e)))}><RefreshCw className="size-4"/></button><button type="button" className={silphAction} disabled={disabled||!data||!!draft} onClick={()=>edit()}><Plus className="size-4"/>Aggiungi oggetto</button></div>
 {error&&<p role="alert" className="text-xs text-amber-300">{error}</p>}
 {!data&&<p className="text-xs text-slate-400">Contenuto non disponibile o in caricamento.</p>}
 {data&&rows.length===0&&<p className="text-xs text-slate-400">Contenitore vuoto.</p>}
 {rows.map(r=><article key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2"><EntityItemImage item={catalog.find(i=>i.dbId===Number(r.item_id))??{name:r.item_name}}/><div className="min-w-0 flex-1"><strong className="block text-sm">{r.item_name}</strong><span className="text-xs font-mono text-cyan-200">× {r.quantity}</span></div><button type="button" title="Modifica" aria-label={'Modifica '+r.item_name} className={silphSecondary} disabled={disabled||!!draft} onClick={()=>edit(r)}><Pencil className="size-4"/></button><button type="button" title="Rimuovi" aria-label={'Rimuovi '+r.item_name} className={silphSecondary} disabled={disabled||!!draft} onClick={()=>void mutate(r)}><Trash2 className="size-4 text-rose-300"/></button></article>)}
 {draft&&<div className="rounded-xl border border-cyan-500/30 bg-slate-950 p-3 space-y-2"><EntityItemPicker label="Articolo" items={catalog} value={draft.itemId} disabled={disabled} onChange={itemId=>setDraft(d=>d?{...d,itemId,name:catalog.find(i=>i.dbId===itemId)?.name??d.name}:d)}/><label className="block text-xs">Nome<input className={masterField} value={draft.name} disabled={disabled} onChange={e=>setDraft(d=>d?{...d,name:e.target.value}:d)}/></label><NumberStepper label="Quantità" value={draft.quantity} min={1} max={2147483647} disabled={disabled} onChange={n=>setDraft(d=>d?{...d,quantity:Math.round(n??1)}:d)}/><label className="block text-xs">Note Master<input className={masterField} value={draft.notes} disabled={disabled} onChange={e=>setDraft(d=>d?{...d,notes:e.target.value}:d)}/></label><div className="flex flex-wrap justify-end gap-2"><button type="button" className={silphSecondary} disabled={busy} onClick={()=>setDraft(null)}>Annulla</button><button type="button" className={silphAction} disabled={disabled||!draft.name.trim()} onClick={()=>void mutate()}>Salva oggetto</button></div></div>}
 <p className="text-[11px] text-slate-400">Salvataggio separato del contenuto. Prelievo con approvazione Master; contenuto nascosto se la serratura è bloccata o il contenitore è distrutto. Le consegne rimangono nello storico Luoghi.</p></section>;
}
