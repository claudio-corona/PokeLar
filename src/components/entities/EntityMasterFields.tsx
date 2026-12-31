import {useEffect,useState} from 'react';
import {Package,Monitor,Cog,Nfc,Boxes,Vault,Search} from 'lucide-react';
import {CatalogPicker} from '../MasterPokemonFields';
import {ProtectedImage} from '../ProtectedImage';
import {SilphDialog} from '../SilphTransferDialog';
import {silphSecondary} from '../silphTheme';
import {masterField} from '../MasterRecordFields';
import {resolveMergedItemImageUrl} from '../../services/pokeApiItemService';
export type EntityCatalogItem={dbId:number;name:string;category:string;description?:string;effect?:string;imageUrl?:string|null};
export const entityIcon=(category:string)=>category==='distribution'?Package:category==='terminal'?Monitor:category==='machine'?Cog:category==='door'?Nfc:category==='container'?Vault:Boxes;
export function EntitySegments({label,value,options,onChange,disabled=false}:{label:string;value:string;options:readonly (readonly [string,string])[];onChange:(value:string)=>void;disabled?:boolean}){
 return <fieldset disabled={disabled} className="space-y-1 min-w-0"><legend className="text-xs font-mono text-slate-400">{label}</legend><div className="flex flex-wrap gap-1" role="group" aria-label={label}>{options.map(([id,text])=><button type="button" key={id} aria-pressed={value===id} className={'silph-tasto-menu min-h-8 '+(value===id?'silph-tasto-menu-attivo':'')} onClick={()=>onChange(id)}>{text}</button>)}</div></fieldset>;
}
export function EntityItemImage({item}:{item:Pick<EntityCatalogItem,'name'|'imageUrl'>}){
 const src=resolveMergedItemImageUrl(item.name,item.imageUrl??undefined);const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[src]);
 return <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 p-1">{src&&!failed?<ProtectedImage src={src} alt="" className="size-full object-contain" onError={()=>setFailed(true)}/>:<Package className="size-5 text-slate-500"/>}</span>;
}
export function EntityItemPicker({label,items,value,onChange,disabled=false,clearable=true,openInitially=false,onClose}:{label:string;items:EntityCatalogItem[];value:number|null;onChange:(id:number|null)=>void;disabled?:boolean;clearable?:boolean;openInitially?:boolean;onClose?:()=>void}){
 const [open,setOpen]=useState(openInitially),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[limit,setLimit]=useState(24);
 const selected=items.find(i=>i.dbId===value),categories=[...new Set(items.map(i=>i.category))].sort();
 const rows=items.filter(i=>(!category||i.category===category)&&[i.name,i.category,i.description,i.effect].join(' ').toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it')));
 return <div className="space-y-2 min-w-0"><span className="text-xs font-mono text-slate-400">{label}</span><div className="flex items-center gap-2">{selected&&<EntityItemImage item={selected}/>}<button type="button" disabled={disabled} className={silphSecondary} onClick={()=>setOpen(true)}>{selected?.name??(value?'Articolo assegnato non disponibile':'Scegli articolo')}</button>{value!==null&&clearable&&<button type="button" disabled={disabled} className={silphSecondary} onClick={()=>onChange(null)}>Rimuovi</button>}</div>
 {open&&<SilphDialog icon={Package} title={label} subtitle="Enciclopedia Strumenti · SILPH" wide onClose={()=>{setOpen(false);onClose?.();}}><div className="grid gap-2 sm:grid-cols-[1fr_auto]"><label className="text-xs"><Search className="inline size-3.5 mr-1"/>Cerca articolo<input type="search" className={masterField} value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}} placeholder="Nome, categoria, descrizione o effetto"/></label><label className="text-xs">Categoria<select className={masterField} value={category} onChange={e=>{setCategory(e.target.value);setLimit(24);}}><option value="">Tutte</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div>
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{rows.slice(0,limit).map(i=><button type="button" key={i.dbId} disabled={disabled} className={'rounded-xl border p-3 text-left space-y-2 '+(value===i.dbId?'border-cyan-400 bg-cyan-950/30':'border-slate-700 bg-slate-900 hover:border-cyan-500')} onClick={()=>{onChange(i.dbId);setOpen(false);}}><span className="flex items-center gap-2"><EntityItemImage item={i}/><span><strong className="block text-sm">{i.name}</strong><span className="text-[10px] font-mono text-cyan-300">{i.category}</span></span></span>{i.description&&<p className="text-xs text-slate-300">{i.description}</p>}{i.effect&&<p className="text-xs text-emerald-200">{i.effect}</p>}</button>)}</div>{!rows.length&&<p className="text-xs text-slate-400">Nessun articolo disponibile.</p>}{rows.length>limit&&<button type="button" className={silphSecondary} onClick={()=>setLimit(n=>n+24)}>Mostra altri articoli</button>}</SilphDialog>}
 </div>;
}
// Numeric references remain internal; reuse the existing searchable selector.
export {CatalogPicker};
