import {useEffect,useState,useMemo} from 'react';
import {CampaignSessionClient,type SessionState} from '../services/campaignSession';
import {requestGsiAccessToken} from '../services/googleAuth';
import {silphAction,silphSecondary} from './silphTheme';
import PlatformCampaignConsole from './PlatformCampaignConsole';
import CampaignMembershipConsole from './CampaignMembershipConsole';
import CampaignRosterWorkspace from './CampaignRosterWorkspace';
import CampaignServicesWorkspace from './CampaignServicesWorkspace';

// Isolated preview shell. It deliberately never mounts legacy App, its
// caches, polling or unconverted trainer bundle. No new design system.
export default function CampaignPreview(){
  const client=useMemo(()=>new CampaignSessionClient(),[]);
  const [state,setState]=useState<SessionState>(client.snapshot());
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [directory,setDirectory]=useState<{key:string;peers:{id:number;name:string}[]}|null>(null);
  useEffect(()=>client.subscribe(setState),[client]);
  const id=state.selected?.campaignId,rev=state.selected?.revision;
  const key=state.selected&&state.session?state.session.account.id+':'+id+':'+rev+':'+state.selectionEpoch:null;
  const scoped=useMemo(()=>client.bindSelection(state.selectionEpoch),[client,state.selectionEpoch]);
  const [rosterRevision,setRosterRevision]=useState(0);
  const [notesDirty,setNotesDirty]=useState(false);
  useEffect(()=>{setNotesDirty(false);},[key]);
  const allowLeave=()=>!notesDirty||window.confirm('Appunti non salvati. Abbandonare la bozza?');
  const peers=key&&directory?.key===key?directory.peers:[];
  useEffect(()=>{
    let live=true;setDirectory(null);
    if(key)void scoped.scoped<{peers:{id:number;name:string}[]}>('/api/trainers/peers').then(v=>{if(live)setDirectory({key,peers:v.peers});}).catch(e=>{if(live&&e.name!=='StaleCampaignResponse')setError(String(e));});
    return()=>{live=false;};
  },[scoped,key,rosterRevision]);
  useEffect(()=>{
    if(!state.session)return;
    const timer=window.setInterval(()=>{void client.refresh().catch(()=>{});},15000);
    return()=>window.clearInterval(timer);
  },[client,state.session?.account.id]);
  const run=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');try{await fn();}catch(e){setError(String(e));}finally{setBusy(false);}};
  return <main className="min-h-screen bg-slate-950 text-slate-100 p-4 font-mono">
    <section className="silph-container mx-auto max-w-xl space-y-3">
      <h1 className="silph-titolo-container">PokéLar · Accesso campagna</h1>
      <p className="text-xs text-slate-400">Collaudo privato · schede e gestione campagna disponibili, funzionalità di gioco complete non ancora attive.</p>
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {!state.session?<button className={silphAction} disabled={busy} onClick={()=>void run(()=>client.login(async()=>(await requestGsiAccessToken({prompt:'select_account'})).accessToken))}>Accedi con Google</button>:<>
        <p className="text-sm break-words">{state.session.account.displayName} · {state.session.account.email}</p>
        <div className="flex flex-wrap gap-2">
          <button className={silphSecondary} disabled={busy} onClick={()=>void run(()=>client.refresh())}>Aggiorna accessi</button>
          <button className={silphSecondary} onClick={()=>{if(!allowLeave())return;client.logout();setDirectory(null);setError('');}}>Esci</button>
        </div>
        {state.session.platformRole==='admin'&&<PlatformCampaignConsole key={state.session.account.id} client={client}/>}
        {state.selected?<div className="silph-container space-y-2">
          <h2 className="silph-titolo-container break-words">{state.selected.name}</h2>
          <p className="text-sm">{state.selected.role==='master'?'Master':'Giocatore'} · {state.selected.status==='archived'?'Sola lettura':'Attiva'}</p>
          {state.session.campaigns.length>1&&<button className="silph-tasto-menu" onClick={()=>{if(!allowLeave())return;setDirectory(null);setError('');client.select(null);}}>Cambia campagna</button>}
          <h3 className="text-xs text-slate-400">Directory di campagna (anteprima)</h3>
          <ul className="space-y-1">{peers.map(p=><li key={p.id} className="text-sm break-words">{p.name}</li>)}</ul>
          {key&&<CampaignServicesWorkspace key={key} client={scoped} membership={state.selected} onNotesDirty={setNotesDirty}/>}
          {key&&<CampaignRosterWorkspace key={key} client={scoped} membership={state.selected} onRosterChanged={()=>setRosterRevision(v=>v+1)}/>}
          {state.selected.role==='master'&&key&&<CampaignMembershipConsole key={key+':'+rosterRevision} client={scoped} readOnly={state.selected.status==='archived'}/>}
        </div>:state.session.campaigns.length===0?<p className="text-sm">Nessuna campagna accessibile. Contatta il Master per l'assegnazione.</p>:<div className="space-y-2">
          <h2 className="silph-titolo-container">Seleziona campagna</h2>
          {state.session.campaigns.map(m=><button key={m.campaignId} className="silph-tasto-menu w-full text-left break-words" onClick={()=>{setError('');client.select(m.campaignId);}}>{m.name} · {m.role==='master'?'Master':'Giocatore'}{m.status==='archived'?' · Sola lettura':''}</button>)}
        </div>}
      </>}
    </section>
  </main>;
}
