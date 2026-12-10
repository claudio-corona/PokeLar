import {useEffect,useState,useMemo} from 'react';
import {FolderOpen,Terminal,ChevronRight,ShieldCheck} from 'lucide-react';
import {SilphLogo} from './SilphLogo';
import {CampaignSessionClient,type SessionState} from '../services/campaignSession';
import {requestGsiAccessToken} from '../services/googleAuth';
import {silphSecondary} from './silphTheme';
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
  const [adminOpen,setAdminOpen]=useState(false);
  useEffect(()=>setAdminOpen(false),[state.session?.account.id,state.session?.platformRole]);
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
  return <main className={'min-h-dvh bg-[#070d1c] text-slate-100 p-4 '+(!state.selected&&!adminOpen?'flex items-center justify-center':'')}>
    <section className={'mx-auto w-full rounded-2xl border border-slate-800 bg-slate-900/95 shadow-2xl overflow-hidden '+(state.selected||adminOpen?'max-w-screen-2xl':'max-w-md')}>
      <header className="px-6 py-5 border-b border-slate-800 bg-slate-950/70 flex items-center gap-3.5"><span className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0"><SilphLogo className="w-7 h-7"/></span><div><p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Silph Corporation</p><h1 className="font-display text-lg font-bold">Terminale PokéLar</h1></div></header>
      <div className="p-4 sm:p-6 space-y-4">
      <p className="text-xs text-slate-400">Collaudo privato · schede e gestione campagna disponibili, funzionalità di gioco complete non ancora attive.</p>
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {!state.session?<button className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-cyan-500/15 transition-colors cursor-pointer" disabled={busy} onClick={()=>void run(()=>client.login(async()=>(await requestGsiAccessToken({prompt:'select_account'})).accessToken))}>Accedi con Google</button>:<>
        <p className="text-sm break-words">{state.session.account.displayName} · {state.session.account.email}</p>
        <div className="flex flex-wrap gap-2">
          <button className={silphSecondary} disabled={busy} onClick={()=>void run(()=>client.refresh())}>Aggiorna accessi</button>
          <button className={silphSecondary} onClick={()=>{if(!allowLeave())return;client.logout();setAdminOpen(false);setDirectory(null);setError('');}}>Esci</button>
        </div>
        {state.session.platformRole==='admin'&&<button className="w-full flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-left text-amber-200 font-bold" aria-expanded={adminOpen} onClick={()=>{if(!allowLeave())return;setAdminOpen(v=>!v);}}><ShieldCheck size={18}/>{adminOpen?'Chiudi Console Admin':'Console Admin'}<ChevronRight className="ml-auto" size={16}/></button>}
        {state.session.platformRole==='admin'&&adminOpen&&<PlatformCampaignConsole key={state.session.account.id} client={client}/>}
        <div hidden={adminOpen&&state.session.campaigns.length>0}>{state.selected?<div className="silph-container space-y-2">
          <h2 className="silph-titolo-container break-words">{state.selected.name}</h2>
          <p className="text-sm">{state.selected.role==='master'?'Master':'Giocatore'} · {state.selected.status==='archived'?'Sola lettura':'Attiva'}</p>
          {state.session.campaigns.length>1&&<button className="silph-tasto-menu" onClick={()=>{if(!allowLeave())return;setDirectory(null);setError('');client.select(null);}}>Cambia campagna</button>}
          <h3 className="text-xs text-slate-400">Directory di campagna (anteprima)</h3>
          <ul className="space-y-1">{peers.map(p=><li key={p.id} className="text-sm break-words">{p.name}</li>)}</ul>
          {key&&<CampaignServicesWorkspace key={key} client={scoped} membership={state.selected} onNotesDirty={setNotesDirty}/>}
          {key&&<CampaignRosterWorkspace key={key} client={scoped} membership={state.selected} onRosterChanged={()=>setRosterRevision(v=>v+1)}/>}
          {state.selected.role==='master'&&key&&<CampaignMembershipConsole key={key+':'+rosterRevision} client={scoped} readOnly={state.selected.status==='archived'}/>}
        </div>:state.session.campaigns.length===0?<p className="text-sm">Nessuna campagna accessibile. Contatta il Master per l'assegnazione.</p>:<div className="space-y-2">
          <h2 className="silph-titolo-container flex items-center gap-2"><FolderOpen size={16}/>Seleziona campagna</h2>
          {state.session.campaigns.map(m=><button key={m.campaignId} aria-label={m.name+' · '+(m.role==='master'?'Master':'Giocatore')+(m.status==='archived'?' · Sola lettura':'')} className="silph-tasto-menu w-full flex items-center gap-3 text-left break-words" onClick={()=>{setError('');client.select(m.campaignId);}}><Terminal size={18} className="shrink-0 text-cyan-300"/><span className="min-w-0 flex-1"><strong className="block">{m.name}</strong><span className={'text-xs '+(m.role==='master'?'text-amber-300':'text-cyan-200')}>{m.role==='master'?'Master':'Giocatore'}</span><span className={'text-xs ml-2 '+(m.status==='archived'?'text-slate-400':'text-emerald-300')}>{m.status==='archived'?'Sola lettura':'Attiva'}</span></span><ChevronRight size={16} className="shrink-0"/></button>)}
        </div>}</div>
      </>}
      </div>
    </section>
  </main>;
}
