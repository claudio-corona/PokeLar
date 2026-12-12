import {useEffect,useMemo,useRef,useState} from 'react';
import {MapPin,RadioTower} from 'lucide-react';
import type {BoundCampaignClient} from '../../../services/campaignSession';
import {SceneSync,sameScene} from '../../../services/sceneSync';
import {silphMasterAction} from '../../silphTheme';
import type {PlayerScene} from '../ts/contracts';
import {PlayerLocationMap} from './PlayerLocationMap';

type Status={
 ready:boolean;active:boolean;revision:string;presentation:string;
 locationId?:number; mapId?:number; locationName?:string; mapName?:string;
};
type BroadcastAction='share'|'present'|'stop';
const masterPath='/api/admin/location-live/broadcast';
const livePath='/api/locations/silph-live';

function useLiveRead<T>(client:BoundCampaignClient|undefined,path:string,enabled=true){
 const sync=useMemo(()=>new SceneSync(),[client,path]);
 const [snapshot,setSnapshot]=useState<{client:BoundCampaignClient;value:T}|null>(null);
 const [failed,setFailed]=useState(false);
 const loading=useRef(false);
 useEffect(()=>{
  if(!client||!enabled)return;
  sync.activate();
  const read=()=>{
   if(loading.current||document.visibilityState!=='visible')return;
   void sync.read(()=>client.scoped<T>(path),value=>{
    setFailed(false);
    setSnapshot(old=>old?.client===client?sameScene(old,{client,value}):{client,value});
   },()=>{setFailed(true);setSnapshot(null);});
  };
  read();
  const interval=window.setInterval(read,3000);
  document.addEventListener('visibilitychange',read);
  return()=>{sync.dispose();window.clearInterval(interval);document.removeEventListener('visibilitychange',read);};
 },[client,path,sync,enabled]);
 return {
  data:enabled&&snapshot?.client===client?snapshot?.value:null,failed,sync,loading,
  write:(value:T)=>{if(client&&sync.isActive()){setFailed(false);setSnapshot({client,value});}},
 };
}

export function SilphLiveMaster({client,locationId,mapId,readOnly}:{client:BoundCampaignClient;locationId:number|null;mapId:number|null;readOnly:boolean}){
 const {data:status,failed,sync,loading,write}=useLiveRead<Status>(client,masterPath);
 const [automatic,setAutomatic]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const different=status?.active&&(status.locationId!==locationId||status.mapId!==mapId);
 const canShare=locationId!==null&&mapId!==null;
 const lastAutomatic=useRef('');
 async function send(action:BroadcastAction){
  if(readOnly||!status?.ready||loading.current||(action==='share'&&!canShare))return;
  loading.current=true;sync.invalidate();setBusy(true);setError('');
  try{
   write(await client.scoped<Status>(masterPath,'POST',{
    action,expectedRevision:status.revision,...(action==='share'?{locationId,mapId}:{}),
   }));
  }catch(e){if(sync.isActive())setError(e instanceof Error?e.message:'Trasmissione non aggiornata.');}
  finally{loading.current=false;if(sync.isActive())setBusy(false);}
 }
 useEffect(()=>{
  if(!status?.active){lastAutomatic.current='';return;}
  if(!different){lastAutomatic.current='';return;}
  const stamp=JSON.stringify([locationId,mapId,status.revision]);
  if(automatic&&different&&canShare&&!busy&&!readOnly&&stamp!==lastAutomatic.current){
   const timer=window.setTimeout(()=>{lastAutomatic.current=stamp;void send('share');},250);
   return()=>window.clearTimeout(timer);
  }
 },[automatic,different,locationId,mapId,canShare,busy,readOnly,status?.active,status?.revision,client]);
 return <div className="shrink-0">
  <details className="rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1">
   <summary className="cursor-pointer select-none font-mono text-xs text-cyan-200">
    <RadioTower className="mx-1 inline size-4"/>SILPH LIVE
    {status?.active?<span className="ml-2 text-emerald-300">● IN DIRETTA</span>:<span className="ml-2 text-slate-400">Inattivo</span>}
    {different&&<span className="ml-2 text-amber-300">Vista diversa</span>}
   </summary>
   <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
    {status?.active&&<p className="basis-full text-slate-300">{status.locationName} · {status.mapName}</p>}
    {status?.ready===false&&<p className="text-amber-300">SILPH LIVE richiede la migrazione 03_silph_live.sql.</p>}
    {failed&&<p role="status" className="text-amber-300">Stato della trasmissione non disponibile.</p>}
    {error&&<p role="alert" className="basis-full text-amber-300">{error}</p>}
    <button type="button" className={silphMasterAction} disabled={readOnly||busy||!status?.ready||!canShare} onClick={()=>void send('share')}>Condividi scena</button>
    <button type="button" className={silphMasterAction} disabled={readOnly||busy||!status?.active} onClick={()=>void send('present')}>Mostra a tutti</button>
    <button type="button" className={silphMasterAction} disabled={readOnly||busy||!status?.active} onClick={()=>{setAutomatic(false);void send('stop');}}>Interrompi condivisione</button>
    <label className="inline-flex items-center gap-1.5 text-slate-300"><input className="accent-emerald-500" type="checkbox" checked={automatic} disabled={readOnly||!status?.ready} onChange={e=>setAutomatic(e.target.checked)}/>Segui automaticamente il Master</label>
   </div>
  </details>
 </div>;
}

function savePreference(key:string,value:string){
 try{localStorage.setItem(key,value);}catch{/* Session state also works without storage. */}
}
function readPreference(key:string){
 try{return localStorage.getItem(key);}catch{return null;}
}

export function useSilphLivePlayer(client:BoundCampaignClient|undefined,scope:string,locationsOpen:boolean){
 const {data:status}=useLiveRead<Status>(client,livePath+'/status');
 const key='pokelar.silph-live:'+scope;
 const [choice,setChoice]=useState<{key:string;following:boolean}|null>(null);
 const [seen,setSeen]=useState<{key:string;value:string}|null>(null);
 const following=choice?.key===key?choice.following:!!status?.active&&readPreference(key)==='1';
 const lastPresentation=seen?.key===key?seen.value:readPreference(key+':presentation');
 const pending=!!status?.active&&status.presentation!=='0'&&status.presentation!==lastPresentation;
 const previous=useRef<{key:string;active:boolean}|null>(null);
 const select=(value:boolean)=>{
  setChoice({key,following:value});
  savePreference(key,value?'1':'0');
  if(status?.presentation){
   setSeen({key,value:status.presentation});
   savePreference(key+':presentation',status.presentation);
  }
 };
 useEffect(()=>{
  if(!status)return;
  if(!status.active&&previous.current?.key===key&&previous.current.active)select(false);
  previous.current={key,active:status.active};
  if(locationsOpen&&pending)select(true);
 },[status,key,pending,locationsOpen]);
 return {status,following:following||(locationsOpen&&pending),pending,select};
}

export function SilphLiveObserver({client,active}:{client:BoundCampaignClient;active:boolean}){
 const {data,failed}=useLiveRead<{scene:PlayerScene|null}>(client,livePath,active);
 const scene=data?.scene;
 const [selection,setSelection]=useState<string|null>(null);
 useEffect(()=>setSelection(null),[scene?.map?.id]);
 if(!active)return <p className="silph-container text-sm text-slate-400">Nessuna scena attualmente condivisa dal Master.</p>;
 if(!scene)return <p role="status" className="silph-container text-sm text-slate-400">{failed?'Scena condivisa non disponibile.':data?'Nessuna scena attualmente condivisa dal Master.':'Caricamento scena condivisa…'}</p>;
 const presence=scene.presences.find(p=>p.publicKey===selection);
 const poi=scene.pois.find(p=>'poi'+p.id===selection);
 return <section className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden" aria-label="Scena condivisa">
  <header className="silph-container flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
   <div><p className="font-mono text-xs text-emerald-300"><RadioTower className="mr-1 inline size-4"/>SILPH LIVE · IN DIRETTA</p><h3 className="font-semibold">{scene.location?.name}{scene.map?.name&&' · '+scene.map.name}</h3></div>
   <p className="text-xs text-slate-400"><MapPin className="mr-1 inline size-3.5"/>Il tuo personaggio si trova: {scene.physicalLocation??'Posizione non disponibile'}</p>
  </header>
  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden lg:flex-row">
   <PlayerLocationMap client={client} scene={scene} selection={selection} onSelect={setSelection} fill observer/>
   <aside className="silph-container max-h-[28%] shrink-0 overflow-y-auto overscroll-contain [scrollbar-color:#155e75_#020617] lg:max-h-none lg:w-64" aria-label="Elementi visibili">
    {presence&&<p className="mb-2 text-sm font-semibold text-cyan-200">{presence.label}</p>}
    {poi&&<div className="mb-2 text-sm"><strong className="text-cyan-200">{poi.name}</strong>{poi.stateLabel&&<p>{poi.stateLabel}</p>}{poi.description&&<p className="whitespace-pre-wrap text-slate-400">{poi.description}</p>}</div>}
    <div className="flex flex-wrap gap-1">
     {scene.presences.map(p=><button type="button" key={p.publicKey} className="silph-tasto-menu" aria-pressed={p.publicKey===selection} onClick={()=>setSelection(p.publicKey)}>{p.label}</button>)}
     {scene.pois.map(p=><button type="button" key={p.id} className="silph-tasto-menu" aria-pressed={'poi'+p.id===selection} onClick={()=>setSelection('poi'+p.id)}>{p.name}</button>)}
     {!scene.presences.length&&!scene.pois.length&&<p className="text-xs text-slate-400">Nessun elemento visibile.</p>}
    </div>
   </aside>
  </div>
 </section>;
}
