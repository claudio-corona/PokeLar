import {useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient} from '../services/campaignSession';
import {silphAction,silphSecondary} from './silphTheme';

type Member={userId:string;email:string;displayName:string|null;role:'master'|'trainer';status:string;revision:string;trainerId:string|null};
type Peer={id:number;name:string;trainerType:string};

// Membership is local. No global user directory, platform role editor or
// destructive account operations. Parent key includes account/scope/revision.
export default function CampaignMembershipConsole({client,readOnly}:{client:BoundCampaignClient;readOnly:boolean}){
  const [members,setMembers]=useState<Member[]>([]),[peers,setPeers]=useState<Peer[]>([]);
  const [selected,setSelected]=useState(''),[pg,setPg]=useState(''),[email,setEmail]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
  const [confirm,setConfirm]=useState<'active'|'revoked'|'invite'|null>(null);
  const generation=useRef(0),working=useRef(false);
  const member=members.find(m=>m.userId===selected&&m.role==='trainer');
  const reload=async()=>{
    const seq=++generation.current;
    setLoaded(false);setMembers([]);setPeers([]);setConfirm(null);
    const [u,p]=await Promise.all([
      client.scoped<{users:Member[]}>('/api/admin/users'),
      client.scoped<{peers:Peer[]}>('/api/trainers/peers')
    ]);
    if(seq!==generation.current)return;
    setMembers(u.users);setPeers(p.peers.filter(x=>x.trainerType==='PG'));setLoaded(true);
    setSelected('');setPg('');
  };
  useEffect(()=>{
    let live=true;void reload().catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;++generation.current;};
  },[client]);
  const action=async()=>{
    if(readOnly||!confirm||working.current)return;
    const seq=generation.current,op=confirm;
    working.current=true;setBusy(true);setError('');setConfirm(null);
    try{
      if(op==='invite'){
        await client.scoped('/api/admin/users','POST',{email:email.trim(),status:'pending',trainerId:null,expectedMembershipRevision:null});
      }else if(member){
        await client.scoped('/api/admin/users/'+member.userId,'PATCH',{
          expectedMembershipRevision:member.revision,trainerId:op==='active'?pg:null,status:op
        });
      }
      if(seq===generation.current){setEmail('');await reload();}
    }catch(e){if(seq===generation.current){setError(String(e));setLoaded(false);setMembers([]);setPeers([]);}}
    finally{working.current=false;setBusy(false);}
  };
  return <section className="silph-container space-y-3">
    <h3 className="silph-titolo-container">Giocatori della campagna</h3>
    <p className="text-xs text-slate-400">Le assegnazioni valgono solo per questa campagna. Più account possono controllare lo stesso PG.</p>
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    <button className={silphSecondary} disabled={busy} onClick={()=>{setError('');void reload().catch(e=>setError(String(e)));}}>Aggiorna giocatori</button>
    {!loaded?<p className="text-xs">Elenco non disponibile.</p>:<>
      <ul className="space-y-1">{members.map(m=><li key={m.userId} className="text-xs break-words">
        {m.displayName||m.email} · {m.role==='master'?'Master':'Giocatore'} · {m.status}
        {m.trainerId&&' · '+(peers.find(p=>String(p.id)===m.trainerId)?.name||'PG non disponibile')}
      </li>)}</ul>
      {!readOnly&&<>
        <label htmlFor="cam-member-select" className="block text-xs">Account della campagna</label>
        <select id="cam-member-select" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={selected} onChange={e=>{
          const id=e.target.value;setSelected(id);setPg(members.find(m=>m.userId===id)?.trainerId??'');setConfirm(null);
        }}>
          <option value="">Seleziona giocatore</option>
          {members.filter(m=>m.role==='trainer').map(m=><option key={m.userId} value={m.userId}>{m.email} · {m.status}</option>)}
        </select>
        {member&&<>
          <label htmlFor="cam-member-pg" className="block text-xs">PG assegnato</label>
          <select id="cam-member-pg" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" disabled={busy} value={pg} onChange={e=>{setPg(e.target.value);setConfirm(null);}}>
            <option value="">Seleziona PG</option>
            {peers.map(p=><option key={p.id} value={String(p.id)}>{p.name} · {members.filter(m=>m.status==='active'&&m.trainerId===String(p.id)).length} account</option>)}
          </select>
          <div className="flex flex-wrap gap-2">
            <button className={silphAction} disabled={busy||!peers.some(p=>String(p.id)===pg)} onClick={()=>setConfirm('active')}>Assegna / attiva</button>
            <button className={silphSecondary} disabled={busy||member.status==='revoked'} onClick={()=>setConfirm('revoked')}>Revoca accesso locale</button>
          </div>
        </>}
        <label htmlFor="cam-invite-email" className="block text-xs">Invita account già registrato</label>
        <input id="cam-invite-email" type="email" autoComplete="off" className="w-full bg-slate-950 border border-slate-600 rounded p-2 text-sm" value={email} disabled={busy} onChange={e=>{setEmail(e.target.value);setConfirm(null);}}/>
        <button className={silphSecondary} disabled={busy||!email.trim().includes('@')} onClick={()=>setConfirm('invite')}>Aggiungi in attesa</button>
        {confirm&&<div className="silph-container space-y-2" role="group" aria-label="Conferma assegnazione">
          <p className="text-sm break-words">{confirm==='invite'?'Invitare '+email.trim()+' in attesa di assegnazione?':confirm==='active'?'Assegnare '+member?.email+' a '+peers.find(p=>String(p.id)===pg)?.name+'?':'Revocare l’accesso locale di '+member?.email+' senza eliminare il PG?'}</p>
          <div className="flex flex-wrap gap-2"><button className={silphAction} disabled={busy} onClick={()=>void action()}>Conferma</button><button className={silphSecondary} disabled={busy} onClick={()=>setConfirm(null)}>Annulla</button></div>
        </div>}
      </>}
    </>}
  </section>;
}
