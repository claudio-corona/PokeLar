import {visiblePoll} from '../services/visiblePoll';
import {lazy,Suspense,useEffect,useState} from 'react';
import {FolderOpen,ShieldCheck} from 'lucide-react';
import {screenLoadFailure} from './ScreenLoadFailure';
import {AccessGateScreen} from './AccessGateScreen';
import {activateCampaign,campaignSession,googleSignIn,logout} from '../services/googleAuth';
import type {AuthGateState} from '../types/pokelar';
import {silphSecondary} from './silphTheme';

const App = lazy(() => import('../App').catch(screenLoadFailure));
const PlatformCampaignConsole = lazy(() => import('./PlatformCampaignConsole').catch(screenLoadFailure));
const loading = <div role="status" className="p-4 font-mono text-cyan-300">Caricamento PokéLar…</div>;

export default function CampaignEntry(){
  const [state,setState]=useState(campaignSession.snapshot());
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [gate,setGate]=useState<AuthGateState|null>(null);
  const [adminOpen,setAdminOpen]=useState(false);
  const [restoring,setRestoring]=useState(true);
  const [contextLost,setContextLost]=useState(false);
  useEffect(()=>{
    let mountedEpoch:number|null=null;
    const update=(s:ReturnType<typeof campaignSession.snapshot>)=>{
      if(mountedEpoch!==null&&s.selectionEpoch!==mountedEpoch){
        setContextLost(true);setAdminOpen(false);
      }else if(s.selected){
        try{activateCampaign(s);mountedEpoch=s.selectionEpoch;}
        catch(e){setError(String(e));setContextLost(true);}
      }
      setState(s);
      if(s.session?.platformRole!=='admin')setAdminOpen(false);
    };
    const unsub=campaignSession.subscribe(update);update(campaignSession.snapshot());
    let active=true;
    void campaignSession.restore().catch(e=>{
      if(active)setError(e instanceof Error?e.message:String(e));
    }).finally(()=>{if(active)setRestoring(false);});
    return ()=>{active=false;unsub();};
  },[]);
  useEffect(()=>{
    if(!state.session||contextLost)return;
    return visiblePoll(async () => {
      await campaignSession.refresh().catch(e=>setError(String(e)));
    }, 15000, 15000);
  },[state.session?.account.id,contextLost]);
  const signIn=async(force=false)=>{setBusy(true);setError('');setGate(null);try{
    const r=await googleSignIn(force);setGate(r.gate);
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}};
  const changeCampaign=()=>{if(window.confirm('Cambiare campagna? Le modifiche non salvate andranno perse.'))void logout();};
  if(restoring)return loading;
  if(contextLost)return <AccessGateScreen user={null} authGate={null} authError="Contesto modificato. Ricarica PokéLar per effettuare un nuovo accesso." isLoading={false}
    onSignIn={async()=>window.location.reload()} onRecheckPending={async()=>window.location.reload()} onSignOut={logout}
    campaignContent={<button className={silphSecondary} onClick={()=>window.location.reload()}>Ricarica PokéLar</button>}/>;
  const admin=state.session?.platformRole==='admin';
  if(admin&&adminOpen)return <main className="min-h-dvh bg-slate-950 text-slate-100 p-4">
    <header className="flex items-center justify-between mb-4"><h1 className="font-display text-lg">Console Admin</h1><button className={silphSecondary} onClick={()=>setAdminOpen(false)}>Torna a PokéLar</button></header>
    <Suspense fallback={loading}><PlatformCampaignConsole client={campaignSession}/></Suspense>
  </main>;
  if(state.session&&state.selected)return <Suspense fallback={loading}><App key={state.selectionEpoch} onOpenAdmin={admin?()=>setAdminOpen(true):undefined} onChangeCampaign={state.session.campaigns.length>1?changeCampaign:undefined}/></Suspense>;
  return <AccessGateScreen user={null} authGate={gate} authError={error||null} isLoading={busy}
    onSignIn={signIn} onRecheckPending={()=>signIn()} onSignOut={logout}
    campaignContent={state.session&&<section aria-label="Selezione campagna" className="space-y-2">
      <p className="text-sm break-words">{state.session.account.displayName} · {state.session.account.email}</p>
      <h2 className="silph-titolo-container flex gap-2"><FolderOpen size={16}/>Seleziona campagna</h2>
      {state.session.campaigns.length===0&&<p className="text-sm">Nessuna campagna accessibile. Contatta il Master.</p>}
      {state.session.campaigns.map(m=><button type="button" className="silph-tasto-menu w-full text-left" key={m.campaignId}
        aria-label={m.name+' · '+(m.role==='master'?'Master':'Giocatore')} onClick={()=>campaignSession.select(m.campaignId)}>
        {m.name} · {m.role==='master'?'Master':'Giocatore'}{m.status==='archived'?' · Sola lettura':''}
      </button>)}
      {admin&&<button className={silphSecondary} onClick={()=>setAdminOpen(true)}><ShieldCheck size={16}/> Console Admin</button>}
      <button className={silphSecondary} onClick={()=>void logout()}>Esci</button>
    </section>}/>;
}
