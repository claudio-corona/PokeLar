import {useEffect,lazy,Suspense,useState} from 'react';
import {createPortal} from 'react-dom';
import type {BoundCampaignClient} from '../services/campaignSession';
const Studio=lazy(()=>import('./Studio'));
export type StudioProps={client:BoundCampaignClient;location:number;master?:boolean;template?:number;refresh?:()=>void};
export function StudioButton(props:StudioProps){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="rounded border border-cyan-800 bg-cyan-950 px-3 py-1 text-xs text-cyan-200" onClick={()=>setOpen(true)}>{props.template===0?'+ Nuova mappa':props.template?'Modifica':props.master?'Esplora':'Mappa 2D / 3D'}</button>
    {open&&createPortal(<div className="fixed inset-0 z-[9999] flex flex-col bg-slate-950 text-white" role="dialog" aria-modal aria-label="Map Studio">
      <Suspense fallback="Caricamento Map Studio…"><Studio {...props} onClose={()=>{setOpen(false);props.refresh?.()}}/></Suspense>
    </div>,document.body)}</>;
}

type Entry={id:number;revision:number;name:string;cols:number;rows:number;biome:string};
type Scene={mapRevision:number;map:null|{name:string};published:boolean};
const action='rounded-lg border border-cyan-800 bg-cyan-950 px-3 py-2 text-sm text-cyan-100 disabled:opacity-40';
const path='/api/studio-maps';

export function StudioArchive({client,readOnly}:{client:BoundCampaignClient;readOnly:boolean}){
  const [maps,setMaps]=useState<Entry[]>(),[error,setError]=useState(''),[query,search]=useState('');
  function refresh(){
    setError('');
    void client.scoped<{maps:Entry[]}>(path).then(r=>setMaps(r.maps)).catch(e=>setError(String(e)));
  }
  useEffect(refresh,[client]);
  const list=maps?.filter(m=>m.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-950 p-4">
    <header className="flex flex-wrap items-center gap-3">
      <h2 className="mr-auto text-lg font-bold text-cyan-200">Map Studio</h2>
      <input aria-label="Cerca mappa" className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-sm" placeholder="Cerca mappa…" value={query} onChange={e=>search(e.target.value)}/>
      {!readOnly&&<StudioButton client={client} location={0} master template={0} refresh={refresh}/>}
    </header>
    <p className="text-sm text-slate-400">Crea la mappa qui. In Regia Luoghi scegli «Mappa 2D / 3D» per inserirne una copia e condividerla con il gruppo.</p>
    {error?<p role="alert">{error}</p>:!list?'Caricamento…':!list.length?'Nessuna mappa trovata.':
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map(m=><article key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 p-4">
      <div className="min-w-0"><h3 className="truncate font-bold">{m.name}</h3><span className="font-mono text-xs text-slate-400">{m.cols} × {m.rows} · v{m.revision}</span></div>
      {!readOnly&&<StudioButton client={client} location={0} master template={m.id} refresh={refresh}/>}
    </article>)}</div>}
  </section>;
}

export function StudioPicker({client,location}:StudioProps){
  const [open,show]=useState(false),[scene,setScene]=useState<Scene>(),[maps,setMaps]=useState<Entry[]>([]);
  const [error,setError]=useState(''),[busy,wait]=useState(false),[choice,select]=useState('');
  const endpoint='/api/studio/'+location;
  async function load(body?:object){
    wait(true);setError('');
    try{
      if(body)await client.scoped(endpoint,'POST',{...body,mapRevision:scene?.mapRevision});
      const [current,entries]=await Promise.all([client.scoped<Scene>(endpoint),client.scoped<{maps:Entry[]}>(path)]);
      setScene(current);setMaps(entries.maps);select('');
    }catch(e){setError(String(e))}finally{wait(false)}
  }
  const picked=maps.find(m=>String(m.id)===choice);
  return <div className="relative">
    <button className={action} type="button" aria-expanded={open} onClick={()=>{if(!open)void load();show(!open)}}>Mappa 2D / 3D</button>
    {open&&<section className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[85vw] space-y-3 rounded-xl border border-cyan-800 bg-slate-950 p-4 shadow-xl">
      <button className="float-right" type="button" aria-label="Chiudi" onClick={()=>show(false)}>✕</button>
      <h4 className="font-bold">{scene?.map?.name??'Inserisci da Map Studio'}</h4>
      {scene?.map&&<div className="flex flex-wrap gap-2">
        <StudioButton client={client} location={location} master/>
        <button type="button" className={action} disabled={busy} onClick={()=>load({publish:!scene.published})}>{scene.published?'Rendi privata':'Condividi nel luogo'}</button>
      </div>}
      <select aria-label="Mappe di Map Studio" className="w-full rounded bg-slate-900 p-2" value={choice} onChange={e=>select(e.target.value)}>
        <option value="">{maps.length?'Seleziona mappa…':'Crea una mappa in Map Studio'}</option>
        {maps.map(m=><option key={m.id} value={m.id}>{m.name} · #{m.id}</option>)}
      </select>
      <button type="button" disabled={busy||!picked||!scene} className={action} onClick={()=>{
        if(picked&&(!scene?.map||confirm('Sostituire la mappa 2D / 3D del luogo e riportare i personaggi al punto iniziale? La nuova copia sarà privata.')))
          void load({templateId:picked.id,templateRevision:picked.revision});
      }}>Inserisci copia privata</button>
      <p className="text-xs text-slate-400">La planimetria del luogo resta invariata.</p>
      {error&&<p role="alert">{error}</p>}
    </section>}
  </div>;
}
