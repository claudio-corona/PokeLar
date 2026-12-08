import {useEffect,useRef,useState} from 'react';
import {CampaignSessionClient} from '../services/campaignSession';
import {silphAction,silphSecondary} from './silphTheme';
type Account={userId:string;email:string;displayName:string|null;status:string;platformRole:'admin'|'standard';authRevision:string;verified:boolean};
type Result={users:Account[];nextAfter:string|null};
export default function PlatformAccountConsole({client,onChanged}:{client:CampaignSessionClient;onChanged:()=>Promise<void>}){
  const [query,setQuery]=useState(''),[search,setSearch]=useState('');
  const [rows,setRows]=useState<Account[]>([]),[next,setNext]=useState<string|null>(null);
  const [selected,setSelected]=useState(''),[status,setStatus]=useState('active'),[role,setRole]=useState<'admin'|'standard'>('standard');
  const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [invite,setInvite]=useState(''),[inviteStatus,setInviteStatus]=useState('');
  const generation=useRef(0),working=useRef(false);
  const account=rows.find(a=>a.userId===selected);
  const load=async(q:string,after='0',append=false)=>{
    const seq=++generation.current;setError('');setBusy(true);setConfirm(false);
    if(!append){setRows([]);setSelected('');setNext(null);}
    try{
      const data=await client.platform<Result>('/api/platform/users?'+new URLSearchParams({q,after}).toString());
      if(seq!==generation.current)return;
      setRows(old=>append?[...old,...data.users]:data.users);setNext(data.nextAfter);setSearch(q);
    }catch(e){if(seq===generation.current){setRows([]);setSelected('');setNext(null);setError(String(e));}}
    finally{if(seq===generation.current)setBusy(false);}
  };
  useEffect(()=>()=>{++generation.current;},[]);
  const save=async()=>{
    if(!account||!confirm||working.current)return;
    const seq=generation.current;working.current=true;setBusy(true);setConfirm(false);setError('');
    try{
      await client.platform('/api/platform/users/'+account.userId,'PATCH',{status,platformRole:role,expectedAuthRevision:account.authRevision});
      if(seq!==generation.current)return;
      await client.refresh();
      if(seq!==generation.current)return;
      await onChanged();
      if(seq===generation.current)await load(search);
    }catch(e){if(seq===generation.current){setError(String(e));setRows([]);setSelected('');setNext(null);}}
    finally{working.current=false;if(seq===generation.current)setBusy(false);}
  };
  const inviteAccount=async()=>{
    if(working.current||busy||!invite.trim()||!window.confirm('Invitare '+invite.trim()+' senza attribuire ruoli o campagne?'))return;
    const seq=generation.current;working.current=true;setBusy(true);setError('');setInviteStatus('');
    try{
      await client.platform('/api/platform/users','POST',{email:invite.trim()});
      if(seq!==generation.current)return;
      setInviteStatus('Invito registrato. Il giocatore deve accedere con Google usando questo indirizzo. Nessuna membership assegnata.');
      const email=invite.trim();setInvite('');await onChanged();
      if(seq===generation.current)await load(email);
    }catch(e){if(seq===generation.current)setError(String(e));}
    finally{working.current=false;setBusy(false);}
  };
  return <section className="silph-container space-y-2">
    <h3 className="silph-titolo-container">Account globali</h3>
    <p className="text-xs text-slate-400">La disabilitazione globale interrompe tutti gli accessi. Non elimina PG o membership.</p>
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    <form className="space-y-2" onSubmit={e=>{e.preventDefault();void inviteAccount();}}>
      <label className="block text-xs">Email nuovo account<input className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" type="email" required maxLength={191} value={invite} disabled={busy} onChange={e=>setInvite(e.target.value)}/></label>
      <button className={silphSecondary} disabled={busy||!invite.trim()} type="submit">Registra invito</button>
      {inviteStatus&&<p role="status" className="text-xs break-words">{inviteStatus}</p>}
    </form>
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void load(query.trim());}}>
      <label className="block text-xs w-full" htmlFor="cam-account-search">Ricerca per nome o email</label>
      <input id="cam-account-search" className="flex-1 min-w-0 bg-slate-950 border border-slate-600 rounded p-2 text-sm" value={query} maxLength={191} disabled={busy} onChange={e=>setQuery(e.target.value)}/>
      <button className={silphSecondary} disabled={busy} type="submit">Cerca</button>
    </form>
    {rows.length>0&&<>
      <label htmlFor="cam-account-result" className="block text-xs">Account</label>
      <select id="cam-account-result" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={selected} onChange={e=>{
        const found=rows.find(a=>a.userId===e.target.value);setSelected(e.target.value);setConfirm(false);
        if(found){setStatus(found.status);setRole(found.platformRole);}
      }}>
        <option value="">Seleziona account</option>
        {rows.map(a=><option key={a.userId} value={a.userId}>{a.email} · {a.status}</option>)}
      </select>
    </>}
    {next&&<button className={silphSecondary} disabled={busy} onClick={()=>void load(search,next,true)}>Carica altri account</button>}
    {account&&<div className="space-y-2">
      <p className="text-xs break-words">{account.displayName||account.email} · {account.verified?'Identità verificata':'Identità non verificata'}</p>
      <label htmlFor="cam-account-status" className="block text-xs">Stato globale</label>
      <select id="cam-account-status" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={status} onChange={e=>{setStatus(e.target.value);setConfirm(false);}}>
        {!['active','disabled','revoked'].includes(account.status)&&<option value={account.status} disabled>{account.status}</option>}
        <option value="active">Attivo</option><option value="disabled">Disabilitato</option><option value="revoked">Revocato</option>
      </select>
      <label htmlFor="cam-account-role" className="block text-xs">Ruolo piattaforma</label>
      <select id="cam-account-role" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={role} onChange={e=>{setRole(e.target.value as 'admin'|'standard');setConfirm(false);}}>
        <option value="standard">Standard</option><option value="admin">Admin</option>
      </select>
      <button className={silphAction} disabled={busy||!['active','disabled','revoked'].includes(status)||(status==='active'&&!account.verified)||(status===account.status&&role===account.platformRole)} onClick={()=>setConfirm(true)}>Salva sicurezza account</button>
      {confirm&&<div className="silph-container space-y-2" role="group" aria-label="Conferma account">
        <p className="text-sm break-words">Confermare {account.email}: {status}, {role}? Le sessioni precedenti saranno invalidate.</p>
        <div className="flex flex-wrap gap-2"><button className={silphAction} disabled={busy} onClick={()=>void save()}>Conferma</button><button className={silphSecondary} disabled={busy} onClick={()=>setConfirm(false)}>Annulla</button></div>
      </div>}
    </div>}
  </section>;
}
