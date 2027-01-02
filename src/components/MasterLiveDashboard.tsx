import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Clock, Star, Settings, Wrench, Dice5, NotebookPen } from 'lucide-react';
import { CampaignTimePanel } from './CampaignTime';
import {MasterFreeRoll,MasterPrivateNotes,type PrivateRequest} from './MasterPrivateWorkspace';
import { masterField } from './MasterRecordFields';
import { silphMasterAction } from './silphTheme';
import type { MasterRecordRef, MasterRecordLoader } from './MasterQuickView';
import { recordKey, recordName, pokemonSpecies } from './MasterQuickView';

export const masterLivePages=['Dashboard','Campagna','Allenatori','Pokémon','Pokémon Selvatici','Combattimenti','Moduli','COM','ARCHIVE','DEX','Archivio Luoghi','Entità'] as const;
export const masterControlPages=['Centro richieste','Regia Luoghi','Map Studio','Regia Attività'] as const;
export const masterActivityPages=['Crafting e cucina','Foraging','Riparazioni','Allenamento Pokémon'] as const;
export const masterAdminPages=['Regole','Account'] as const;
export const masterCatalogPages=['Specie','Nature','Mosse','Abilità','Strumenti','Legenda mosse'] as const;
const availablePages=[...masterLivePages.filter(p=>p!=='Dashboard'),...masterControlPages,...masterActivityPages,...masterAdminPages,...masterCatalogPages];
const widgets=['Tempo','Regia Attività','Strumenti','Preferiti','Tiri','Appunti'] as const;
type Widget=typeof widgets[number];
type Prefs={order:Widget[];hidden:Widget[];shortcuts:string[];pins:MasterRecordRef[]};
const initial=():Prefs=>({order:[...widgets],hidden:[],shortcuts:['Allenatori','Pokémon','Combattimenti','COM','ARCHIVE','DEX'],pins:[]});
function parsePrefs(raw:string|null):Prefs{
  const fallback=initial();
  if(!raw)return fallback;
  try{
    const p=JSON.parse(raw);
    const order=Array.isArray(p.order)?p.order.filter((x:Widget)=>widgets.includes(x)):fallback.order;
    const hidden=Array.isArray(p.hidden)?p.hidden.filter((x:Widget)=>widgets.includes(x)):[];
    const shortcuts=Array.isArray(p.shortcuts)?p.shortcuts.map((x:string)=>x==='Luoghi'?'Regia Luoghi':x==='Attività Secondarie'?'Regia Attività':['Regia Istanze','Regia Entità'].includes(x)?'Entità':x).filter((x:string)=>availablePages.some(page=>page===x)):fallback.shortcuts;
    const pins:MasterRecordRef[]=Array.isArray(p.pins)?p.pins.filter((x:MasterRecordRef)=>x&&['trainer','pokemon'].includes(x.kind)&&Number.isSafeInteger(x.id)&&x.id>0).slice(0,12):[];
    return {order:[...new Set<Widget>([...order,...widgets])],hidden:[...new Set<Widget>(hidden)],shortcuts:[...new Set<string>(shortcuts)],pins:[...new Map(pins.map(x=>[recordKey(x),x])).values()]};
  }catch{return fallback;}
}
export function useMasterDashboardPrefs(accountScope:string){
  const key='pokelar.master.dashboard.v1:'+accountScope;
  const [prefs,setPrefs]=useState<Prefs>(()=>{try{return parsePrefs(localStorage.getItem(key));}catch{return initial();}});
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(prefs));}catch{/* Preferences are optional. */}},[key,prefs]);
  const favorite=(record:MasterRecordRef)=>prefs.pins.some(p=>recordKey(p)===recordKey(record));
  const toggle=(record:MasterRecordRef)=>setPrefs(p=>({...p,pins:p.pins.some(x=>recordKey(x)===recordKey(record))?p.pins.filter(x=>recordKey(x)!==recordKey(record)):p.pins.length<12?[...p.pins,record]:p.pins}));
  return {prefs,setPrefs,favorite,toggle};
}
export function MasterLiveDashboard({settings,load,onOpen,onPage,onChanged,clock,activityControls,allowedPages=availablePages,privateRequest,readOnly=false,onNotesDirty}:{settings:ReturnType<typeof useMasterDashboardPrefs>;load:MasterRecordLoader;onOpen:(r:MasterRecordRef)=>void;onPage:(page:string)=>void;onChanged?:()=>Promise<void>|void;clock?:ReactNode;activityControls?:ReactNode;allowedPages?:readonly string[];privateRequest?:PrivateRequest;readOnly?:boolean;onNotesDirty?:(dirty:boolean)=>void}){
  const {prefs,setPrefs,toggle}=settings;
  const [customize,setCustomize]=useState(false),[shortcut,setShortcut]=useState(''),[query,setQuery]=useState('');
  const [names,setNames]=useState<Record<string,string>>({});
  const pinSignature=prefs.pins.map(recordKey).join('|');
  useEffect(()=>{let active=true;setNames({});void Promise.all(prefs.pins.map(async p=>{try{const d=await load(p);return [recordKey(p),recordName(d)+(d.kind==='pokemon'?' · '+pokemonSpecies(d.pokemon):'')] as const;}catch{return [recordKey(p),'Indisponibile'] as const;}})).then(rows=>{if(active)setNames(Object.fromEntries(rows));});return()=>{active=false;};},[pinSignature,load]);
  function move(w:Widget,delta:number){setPrefs(p=>{const order=[...p.order],i=order.indexOf(w),j=i+delta;if(j<0||j>=order.length)return p;[order[i],order[j]]=[order[j],order[i]];return {...p,order};});}
  const icons={Tempo:Clock,'Regia Attività':Clock,Strumenti:Wrench,Preferiti:Star,Tiri:Dice5,Appunti:NotebookPen};
  return <div className="space-y-3">
    <button type="button" className={silphMasterAction} aria-expanded={customize} onClick={()=>setCustomize(!customize)}><Settings size={14}/> {customize?'Fine':'Personalizza dashboard'}</button>
    {customize&&<section className="silph-container space-y-2"><h4 className="silph-titolo-container">Riquadri e scorciatoie</h4>
      {prefs.order.map((w,i)=><div key={w} className="flex flex-wrap items-center gap-2 text-xs"><label className="flex flex-1 items-center gap-2"><input type="checkbox" checked={!prefs.hidden.includes(w)} onChange={()=>setPrefs(p=>({...p,hidden:p.hidden.includes(w)?p.hidden.filter(x=>x!==w):[...p.hidden,w]}))}/>{w}</label>
        <button type="button" aria-label={'Sposta '+w+' su'} className={silphMasterAction} disabled={i===0} onClick={()=>move(w,-1)}><ArrowUp size={14}/></button><button type="button" aria-label={'Sposta '+w+' giù'} className={silphMasterAction} disabled={i===prefs.order.length-1} onClick={()=>move(w,1)}><ArrowDown size={14}/></button></div>)}
      <label className="block text-xs">Aggiungi scorciatoia<select className={masterField} value={shortcut} onChange={e=>setShortcut(e.target.value)}><option value="">Scegli una sezione</option>{allowedPages.filter(p=>!prefs.shortcuts.includes(p)).map(p=><option key={p} value={p}>{p==='Archivio Luoghi'?'Luoghi':p}</option>)}</select></label>
      <button type="button" className={silphMasterAction} disabled={!shortcut} onClick={()=>{setPrefs(p=>({...p,shortcuts:[...p.shortcuts,shortcut]}));setShortcut('');}}>Aggiungi</button>
      <button type="button" className={silphMasterAction} onClick={()=>setPrefs(p=>({...initial(),pins:p.pins}))}>Ripristina disposizione</button>
    </section>}
    <div className="grid items-start gap-3 xl:grid-cols-2">
      {prefs.order.map(w=>{const Icon=icons[w];return <section hidden={prefs.hidden.includes(w)} className="silph-container min-w-0 space-y-3" key={w}><div className="silph-titolo-container"><h4 className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-cyan-200"><Icon size={15}/>{w}</h4></div>
        {w==='Tempo'&&(clock??<CampaignTimePanel onChanged={onChanged}/>)}
        {w==='Regia Attività'&&(activityControls??<button type="button" className={silphMasterAction} onClick={()=>onPage('Regia Attività')}>Apri Regia Attività</button>)}
        {w==='Tiri'&&<MasterFreeRoll request={privateRequest} readOnly={readOnly}/>}
        {w==='Appunti'&&<MasterPrivateNotes request={privateRequest} readOnly={readOnly} onDirty={onNotesDirty}/>}
        {w==='Strumenti'&&<div className="flex flex-wrap gap-2">{prefs.shortcuts.filter(p=>allowedPages.includes(p)).map(p=><div className="flex gap-1" key={p}><button type="button" className="silph-tasto-menu flex items-center gap-1" onClick={()=>onPage(p)}><Wrench size={12}/>{p==='Archivio Luoghi'?'Luoghi':p}</button>{customize&&<button type="button" className={silphMasterAction} aria-label={'Rimuovi '+p} onClick={()=>setPrefs(old=>({...old,shortcuts:old.shortcuts.filter(x=>x!==p)}))}>×</button>}</div>)}</div>}
        {w==='Preferiti'&&<><label className="block text-xs">Cerca preferiti<input type="search" className={masterField} value={query} onChange={e=>setQuery(e.target.value)}/></label>
          {!prefs.pins.length&&<p className="text-xs text-slate-400">Apri una scheda rapida e aggiungila ai preferiti. Massimo 12 schede.</p>}
          {prefs.pins.filter(p=>(names[recordKey(p)]??'').toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))).map(p=><div key={recordKey(p)} className="flex gap-2"><button type="button" className="silph-tasto-menu flex-1 text-left" onClick={()=>onOpen(p)}>{names[recordKey(p)]??'Caricamento…'}</button><button type="button" className={silphMasterAction} aria-label={'Rimuovi preferito '+(names[recordKey(p)]??p.id)} onClick={()=>toggle(p)}>×</button></div>)}</>}
      </section>})}
    </div>
  </div>;
}
