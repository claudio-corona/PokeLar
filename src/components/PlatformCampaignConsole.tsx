import {useEffect,useRef,useState} from 'react';
import {CampaignSessionClient} from '../services/campaignSession';
import {silphAction,silphSecondary} from './silphTheme';
import PlatformAccountConsole from './PlatformAccountConsole';
import PlatformCatalogConsole from './PlatformCatalogConsole';

type Campaign={campaignId:string;name:string;status:'active'|'archived'|'deleting';lifecycleRevision:string;activeMasters:number;activeMemberships:number};
type Account={userId:string;email:string;displayName:string|null;status:string;platformRole:'admin'|'standard';authRevision:string;verified:boolean};
type Member={userId:string;role:'master'|'trainer';status:string;revision:string;email:string;displayName:string|null};

// Platform administration deliberately has no narrative/PG projection.
// Platform administration uses the shared campaign application.
export default function PlatformCampaignConsole({client,initialTab='campaigns',embedded=false}:{client:CampaignSessionClient;initialTab?:'campaigns'|'accounts'|'catalogue';embedded?:boolean}){
  const [campaigns,setCampaigns]=useState<Campaign[]>([]),[accounts,setAccounts]=useState<Account[]>([]);
  const [members,setMembers]=useState<Member[]>([]),[selected,setSelected]=useState('');
  const [target,setTarget]=useState(''),[confirm,setConfirm]=useState<'archive'|'reopen'|'grant'|'revoke'|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
  const generation=useRef(0),working=useRef(false);
  const selectedRef=useRef('');
  const [tab,setTab]=useState<'campaigns'|'accounts'|'catalogue'>(initialTab);
  const [query,setQuery]=useState('');
  const [newName,setNewName]=useState(''),[newMaster,setNewMaster]=useState(''),[createConfirm,setCreateConfirm]=useState(false);
  const [impact,setImpact]=useState<{campaignId:string;lifecycleRevision:string;counts:Record<string,number>;blockers:string[];deleteAllowed:false}|null>(null);
  const createKey=useRef<string|null>(null);
  const resetCreate=()=>{setCreateConfirm(false);createKey.current=null;};
  const create=async()=>{
    if(!createConfirm||!newName.trim()||working.current)return;
    const seq=generation.current;working.current=true;setBusy(true);setError('');
    try{
      // Retain the same key on ambiguous network failure; do not retry
      // automatically or create a second campaign on repeated confirmation.
      createKey.current??=crypto.randomUUID();
      const result=await client.platform<{campaignId:string}>('/api/platform/campaigns','POST',{
        name:newName.trim(),masterUserId:newMaster||null,requestKey:createKey.current
      });
      if(seq!==generation.current)return;
      setNewName('');setNewMaster('');resetCreate();
      await client.refresh();
      if(seq===generation.current)await refresh(result.campaignId);
    }catch(e){if(seq===generation.current)setError(String(e));}
    finally{working.current=false;setBusy(false);}
  };
  const campaign=campaigns.find(c=>c.campaignId===selected),account=accounts.find(a=>a.userId===target),member=members.find(m=>m.userId===target);
  const refresh=async(id:string)=>{
    const seq=++generation.current;
    setLoaded(false);setCampaigns([]);setAccounts([]);setMembers([]);setConfirm(null);setImpact(null);
    const [c,a]=await Promise.all([
      client.platform<{campaigns:Campaign[]}>('/api/platform/campaigns'),
      client.platform<{users:Account[]}>('/api/platform/users')
    ]);
    if(seq!==generation.current)return;
    const valid=c.campaigns.some(x=>x.campaignId===id)?id:'';
    const m=valid?await client.platform<{members:Member[]}>('/api/platform/campaigns/'+valid+'/masters'):{members:[]};
    if(seq!==generation.current)return;
    selectedRef.current=valid;setSelected(valid);setCampaigns(c.campaigns);setAccounts(a.users);setMembers(m.members);setLoaded(true);
  };
  useEffect(()=>{
    let live=true;void refresh('').catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;++generation.current;};
  },[client]);
  const choose=(id:string)=>{setTarget('');setError('');selectedRef.current=id;setSelected(id);void refresh(id).catch(e=>setError(String(e)));};
  const inspectDeletion=async()=>{
    if(!campaign||working.current)return;
    const seq=generation.current;working.current=true;setBusy(true);setError('');setImpact(null);
    try{
      const data=await client.platform<NonNullable<typeof impact>>('/api/platform/campaigns/'+campaign.campaignId+'/deletion-impact');
      if(seq===generation.current&&data.campaignId===campaign.campaignId&&data.lifecycleRevision===campaign.lifecycleRevision)setImpact(data);
      else if(seq===generation.current)setError('Stato campagna cambiato. Aggiorna l’elenco.');
    }catch(e){if(seq===generation.current)setError(String(e));}
    finally{working.current=false;setBusy(false);}
  };
  const action=async()=>{
    if(!campaign||!confirm||working.current)return;
    const id=campaign.campaignId,op=confirm,seq=generation.current;
    working.current=true;setBusy(true);setError('');setConfirm(null);
    try{
      const path='/api/platform/campaigns/'+id;
      if(op==='archive'||op==='reopen'){
        await client.platform(path+'/status','PATCH',{status:op==='archive'?'archived':'active',expectedLifecycleRevision:campaign.lifecycleRevision});
      }else if(account){
        await client.platform(path+'/masters/'+account.userId,op==='grant'?'PUT':'DELETE',op==='grant'?{
          expectedMembershipRevision:member?.revision??null,replaceTrainer:member?.role==='trainer'
        }:{expectedMembershipRevision:member?.revision});
      }
      if(seq!==generation.current)return;
      await client.refresh();
      if(seq===generation.current)await refresh(id);
    }catch(e){if(seq===generation.current){setError(String(e));setLoaded(false);setCampaigns([]);setAccounts([]);setMembers([]);}}
    finally{working.current=false;setBusy(false);}
  };
  return <section className="silph-container space-y-3">
    <h2 className="silph-titolo-container">Admin piattaforma</h2>
    <p className="text-xs text-slate-400">Metadati amministrativi. Nessun accesso narrativo automatico. Creazione di campagne vuote in collaudo privato. Eliminazione definitiva non ancora abilitata.</p>
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    <div className="flex flex-col gap-3 md:flex-row">{!embedded&&<nav aria-label="Console Admin" className="flex shrink-0 gap-2 overflow-auto border-b border-slate-800 bg-slate-950 p-2 md:w-48 md:flex-col md:border-b-0 md:border-r md:p-3">
      <span className="hidden text-xs font-semibold uppercase text-slate-400 md:block">Piattaforma</span>
      {([['campaigns','Campagne'],['accounts','Account'],['catalogue','Enciclopedie e stato sistema']] as const).map(([v,label])=><button key={v} type="button" className={'silph-tasto-menu shrink-0 text-left '+(tab===v?'silph-tasto-menu-attivo':'')} aria-pressed={tab===v} onClick={()=>setTab(v)}>{label}</button>)}
    </nav>}<div className="min-w-0 flex-1 space-y-3">
    <div hidden={tab!=='accounts'}><PlatformAccountConsole client={client} onChanged={()=>refresh(selectedRef.current)}/></div>
    <div hidden={tab!=='catalogue'}><PlatformCatalogConsole client={client}/></div>
    <div hidden={tab!=='campaigns'} className="space-y-3">
    <button className={silphSecondary} disabled={busy} onClick={()=>{setError('');void refresh(selectedRef.current).catch(e=>setError(String(e)));}}>Aggiorna elenco</button>
    {!loaded?<p className="text-xs">Elenco non disponibile. Aggiorna per verificare lo stato corrente.</p>:<>
      <h3 className="silph-titolo-container">Crea campagna</h3>
      <label htmlFor="cam-create-name" className="block text-xs">Nome della campagna</label>
      <input id="cam-create-name" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" maxLength={120} value={newName} disabled={busy} onChange={e=>{setNewName(e.target.value);resetCreate();}}/>
      <label htmlFor="cam-create-master" className="block text-xs">Master iniziale (facoltativo)</label>
      <select id="cam-create-master" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={newMaster} onChange={e=>{setNewMaster(e.target.value);resetCreate();}}>
        <option value="">Nomina in seguito</option>
        {accounts.filter(a=>a.verified&&a.status==='active').map(a=><option key={a.userId} value={a.userId}>{a.email}</option>)}
      </select>
      <button className={silphAction} disabled={busy||!newName.trim()} onClick={()=>setCreateConfirm(true)}>Crea campagna vuota</button>
      {createConfirm&&<div className="silph-container space-y-2" role="group" aria-label="Conferma creazione">
        <p className="text-sm break-words">Creare {newName.trim()} senza copiare personaggi, luoghi, scorte o altri dati? {newMaster?'Il Master selezionato riceverà accesso.':'Nessun accesso di gioco fino alla nomina di un Master.'}</p>
        <div className="flex flex-wrap gap-2"><button className={silphAction} disabled={busy} onClick={()=>void create()}>Conferma creazione</button><button className={silphSecondary} disabled={busy} onClick={()=>setCreateConfirm(false)}>Annulla</button></div>
      </div>}
      <h3 className="silph-titolo-container">Campagne</h3>
      <label className="block text-xs">Cerca campagna<input type="search" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="grid grid-cols-2 gap-2 font-mono text-xs"><div className="silph-container">Campagne <strong className="block text-lg text-cyan-200">{campaigns.length}</strong></div><div className="silph-container">Attive <strong className="block text-lg text-emerald-300">{campaigns.filter(c=>c.status==='active').length}</strong></div></div>
      <ul className="space-y-1">{campaigns.filter(c=>c.name.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))).map(c=><li key={c.campaignId}>
        <button className="silph-tasto-menu w-full text-left break-words" disabled={busy} aria-pressed={selected===c.campaignId} onClick={()=>choose(c.campaignId)}>
          {c.name} · {c.status==='active'?(c.activeMasters>0?'Attiva':'In attesa di Master'):c.status==='archived'?'Archiviata':'In eliminazione'}
        </button>
      </li>)}</ul>
      {campaign&&<div className="space-y-2">
        <p className="text-sm break-words">{campaign.name} · revisione {campaign.lifecycleRevision}</p>
        <p className="text-xs">{campaign.activeMasters} Master operativi · {campaign.activeMemberships} membership attive</p>
        {campaign.status==='active'&&campaign.activeMasters===0&&<p className="text-xs text-slate-400">Nomina un Master per consentire l'accesso di gioco.</p>}
        <button className={silphSecondary} disabled={busy} onClick={()=>void inspectDeletion()}>Verifica impatto eliminazione</button>
        {impact&&impact.campaignId===campaign.campaignId&&<div className="silph-container space-y-1">
          <p className="text-xs">Conteggi preliminari, non manifest completo. Nessun dato eliminato.</p>
          <p className="text-xs">Personaggi: {impact.counts.trainers} · Pokémon: {impact.counts.trainer_pokemon} · Luoghi: {impact.counts.locations} · Documenti: {impact.counts.archive_documents} · Media: {impact.counts.media_assets}</p>
          <p className="text-xs">Eliminazione definitiva bloccata: verifica backup, dipendenze e storage ancora necessaria.</p>
        </div>}
        {campaign.status!=='deleting'&&<button className={silphSecondary} disabled={busy} onClick={()=>setConfirm(campaign.status==='active'?'archive':'reopen')}>{campaign.status==='active'?'Archivia campagna':'Riapri campagna'}</button>}
        <h3 className="silph-titolo-container">Membership</h3>
        <ul className="space-y-1">{members.map(m=><li key={m.userId} className="text-xs break-words">{m.displayName||m.email} · {m.role==='master'?'Master':'Giocatore'} · {m.status}</li>)}</ul>
        <label className="block text-xs" htmlFor="cam-platform-account">Account per nomina/revoca Master</label>
        <select id="cam-platform-account" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={target} onChange={e=>{setTarget(e.target.value);setConfirm(null);}}>
          <option value="">Seleziona account</option>
          {accounts.map(a=><option key={a.userId} value={a.userId}>{a.email} · {a.status}</option>)}
        </select>
        {account&&campaign.status!=='deleting'&&<div className="flex flex-wrap gap-2">
          {member?.role==='master'&&member.status==='active'?
            <button className={silphSecondary} disabled={busy} onClick={()=>setConfirm('revoke')}>Revoca Master</button>:
            <button className={silphAction} disabled={busy||!account.verified||account.status!=='active'} onClick={()=>setConfirm('grant')}>Nomina Master</button>}
        </div>}
      </div>}
      {confirm&&campaign&&<div className="silph-container space-y-2" role="group" aria-label="Conferma operazione">
        <p className="text-sm">{confirm==='archive'?'Archiviare la campagna? I giocatori perderanno l’accesso.':confirm==='reopen'?'Riaprire la campagna?':confirm==='revoke'?'Revocare il ruolo Master di '+account?.email+'?':'Nominare '+account?.email+' Master?'+(member?.role==='trainer'?' L’assegnazione al PG sarà rimossa.':'')}</p>
        <div className="flex flex-wrap gap-2"><button className={silphAction} disabled={busy} onClick={()=>void action()}>Conferma</button><button className={silphSecondary} disabled={busy} onClick={()=>setConfirm(null)}>Annulla</button></div>
      </div>}
      <p className="text-xs text-slate-400">Account consultabili: {accounts.length} (prima pagina, massimo 200). Le operazioni usano le revisioni del server; in caso di conflitto aggiorna l’elenco.</p>
    </>}
    </div></div></div>
  </section>;
}
