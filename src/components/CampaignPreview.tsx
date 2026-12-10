import {useEffect,useState,useMemo} from 'react';
import {FolderOpen,Terminal,ChevronRight,ShieldCheck} from 'lucide-react';
import {AccessGateScreen} from './AccessGateScreen';
import {SilphLogo} from './SilphLogo';
import type {AuthGateState} from '../types/pokelar';
import {CampaignSessionClient,CampaignSessionError,type SessionState} from '../services/campaignSession';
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
  const [authGate,setAuthGate]=useState<AuthGateState|null>(null);
  const [adminOpen,setAdminOpen]=useState(false);
  useEffect(()=>setAdminOpen(false),[state.session?.account.id,state.session?.platformRole]);
  const [directory,setDirectory]=useState<{key:string;peers:{id:number;name:string}[]}|null>(null);
  useEffect(()=>client.subscribe(setState),[client]);
  const id=state.selected?.campaignId,rev=state.selected?.revision;
  const key=state.selected&&state.session?state.session.account.id+':'+id+':'+rev+':'+state.selectionEpoch:null;
  const scoped=useMemo(()=>client.bindSelection(state.selectionEpoch),[client,state.selectionEpoch]);
  const [rosterRevision,setRosterRevision]=useState(0);
  const [servicesDirty,setServicesDirty]=useState(false);
  const [rosterDirty,setRosterDirty]=useState(false);
  useEffect(()=>{setServicesDirty(false);setRosterDirty(false);},[key]);
  const allowLeave=()=>!(servicesDirty||rosterDirty)||window.confirm('Modifiche non salvate. Abbandonare la bozza?');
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
  async function run(action:()=>Promise<void>){
    setBusy(true);
    setError('');
    setAuthGate(null);
    try {
      await action();
    } catch (failure) {
      if(failure instanceof CampaignSessionError){
        const blockedStatus={ACCOUNT_PENDING:'pending',ACCOUNT_DISABLED:'disabled',ACCOUNT_REVOKED:'revoked'} as const;
        const status=blockedStatus[failure.code as keyof typeof blockedStatus];
        if(status){
          setAuthGate({status,code:failure.code,message:failure.message});
          return;
        }
      }
      setError(failure instanceof Error?failure.message:String(failure));
    } finally {
      setBusy(false);
    }
  }

  const signIn=()=>run(()=>client.login(async()=>(await requestGsiAccessToken({prompt:'select_account'})).accessToken));
  const refresh=()=>run(()=>client.refresh());
  const signOut=async()=>{
    if(!allowLeave())return;
    client.logout();
    setAdminOpen(false);
    setDirectory(null);
    setError('');
    setAuthGate(null);
  };
  const showAdmin=()=>{
    if(allowLeave()){
      setRosterDirty(false);
      setServicesDirty(false);
      setAdminOpen(true);
    }
  };
  const isAdmin=state.session?.platformRole==='admin';
  const actions=<div className="flex flex-wrap gap-2">
    <button type="button" className={silphSecondary} disabled={busy} onClick={()=>void refresh()}>Aggiorna accessi</button>
    <button type="button" className={silphSecondary} onClick={()=>void signOut()}>Esci</button>
  </div>;
  const adminEntry=isAdmin&&<div className="border-t border-slate-800 pt-4">
    <button type="button" onClick={showAdmin} className="w-full min-h-[48px] rounded-lg border border-amber-500/40 bg-amber-950/20 hover:border-amber-400/60 hover:bg-amber-950/40 px-3 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400">
      <ShieldCheck className="h-5 w-5 shrink-0 text-amber-300"/>
      <span className="flex-1 text-sm font-bold text-amber-200">Console Admin</span>
      <ChevronRight className="h-4 w-4 shrink-0"/>
    </button>
  </div>;

  if(!state.session||(!state.selected&&!adminOpen)){
    return <AccessGateScreen
      user={null} authGate={authGate} authError={error||null} isLoading={busy}
      onSignIn={signIn} onRecheckPending={signIn} onSignOut={signOut}
      campaignContent={state.session&&<>
        <p className="break-words text-sm">{state.session.account.displayName} · {state.session.account.email}</p>
        {state.session.campaigns.length===0
          ? <p className="text-sm">Nessuna campagna accessibile. Contatta il Master per l’assegnazione.</p>
          : <section aria-labelledby="campaign-picker" className="space-y-2 border-t border-slate-800 pt-4">
              <h2 id="campaign-picker" className="silph-titolo-container justify-start gap-2 text-xs font-mono font-bold uppercase text-cyan-400"><FolderOpen className="h-4 w-4"/>Seleziona campagna</h2>
              {state.session.campaigns.map(m=>{
                const role=m.role==='master'?'Master':'Giocatore';
                const archived=m.status==='archived';
                return <button key={m.campaignId} type="button" aria-label={m.name+' · '+role+(archived?' · Sola lettura':'')}
                  className="w-full min-h-[48px] rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-500/50 hover:bg-slate-800 px-3 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
                  onClick={()=>{setError('');client.select(m.campaignId);}}>
                  <Terminal className="h-5 w-5 shrink-0 text-cyan-300"/>
                  <span className="min-w-0 flex-1">
                    <strong className="block break-words text-sm text-slate-100">{m.name}</strong>
                    <span className={'text-xs font-mono '+(m.role==='master'?'text-amber-300':'text-cyan-200')}>{role}</span>
                    <span className={'ml-2 text-xs font-mono '+(archived?'text-slate-400':'text-emerald-300')}>{archived?'Sola lettura':'Attiva'}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0"/>
                </button>;
              })}
            </section>}
        {adminEntry}
        {actions}
      </>}
    />;
  }

  return <main className="min-h-dvh bg-[#070d1c] text-slate-100">
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <SilphLogo size={32} variant="white" glow/>
          <div className="min-w-0">
            <div className="font-display text-sm font-semibold uppercase tracking-wider">PokéLar</div>
            <h1 className="break-words text-xs font-mono text-slate-300">{adminOpen?'Console Admin':state.selected?.name}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {adminOpen
            ? <button type="button" className={silphSecondary} onClick={()=>setAdminOpen(false)}>Torna alla campagna</button>
            : state.session.campaigns.length>1&&<button type="button" className={silphSecondary} onClick={()=>{if(!allowLeave())return;setError('');client.select(null);}}>Cambia campagna</button>}
          {actions}
        </div>
      </div>
    </header>
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {isAdmin&&adminOpen
        ? <PlatformCampaignConsole key={state.session.account.id} client={client}/>
        : state.selected&&key&&<>
            <section aria-label="Campagna selezionata" className="silph-container space-y-2">
              <p className="text-sm">{state.selected.role==='master'?'Master':'Giocatore'} · {state.selected.status==='archived'?'Sola lettura':'Attiva'}</p>
              {peers.length>0&&<ul aria-label="Allenatori della campagna" className="space-y-1">
                {peers.map(p=><li key={p.id} className="break-words text-sm">{p.name}</li>)}
              </ul>}
              {adminEntry}
            </section>
            <CampaignServicesWorkspace key={key} client={scoped} membership={state.selected} onNotesDirty={setServicesDirty}/>
            <CampaignRosterWorkspace key={key} client={scoped} membership={state.selected} onRosterChanged={()=>setRosterRevision(v=>v+1)} onDirty={setRosterDirty}/>
            {state.selected.role==='master'&&<CampaignMembershipConsole key={key+':'+rosterRevision} client={scoped} readOnly={state.selected.status==='archived'}/>}
          </>}
    </div>
  </main>;
}
