import {DeviceHeaderButton} from './DeviceHeader';
import {useEffect,useState} from 'react';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import {silphPanel,silphSecondary} from './silphTheme';

type Mode='sessions'|'history'|'invites';
type Participant={trainerId:number;name:string;role:'principal'|'helper';debitUT:number};
type Entry={recoveryDay?:number|null;wp?:{spent:number;recovered:number};id:string;kind:string;day:number;status:string;costUT:number;participants?:Participant[];executionDay?:number;interruption?:string|null;suspended?:boolean;needsReconciliation?:boolean;principalName?:string;helperName?:string;direction?:string};
type Page={ready:boolean;rows:Entry[];nextBefore:string|null};
const labels:Record<Mode,string>={sessions:'Sessioni in corso',history:'Storico attività',invites:'Inviti'};
const kinds:Record<string,string>={crafting:'Crafting / Cooking',foraging:'Foraging',repair:'Riparazione',pokemon_training:'Allenamento Pokémon'};
const statuses:Record<string,string>={started:'In corso',succeeded:'Completata',failed:'Fallita',pending:'In attesa di consenso',accepted:'Accettato',declined:'Rifiutato',cancelled:'Annullato',used:'Utilizzato'};
const interruptions:Record<string,string>={device_zero:'Batteria esaurita',access_revoked:'Accesso revocato',domain_impossible:'Condizione non più valida'};
const idPattern=/^[1-9][0-9]{0,19}$/;
function parsePage(v:Page,mode:Mode,master:boolean,trainerId:string|null):Page{
  if(typeof v?.ready!=='boolean'||!Array.isArray(v.rows)||v.rows.length>20||
      (v.nextBefore!==null&&(typeof v.nextBefore!=='string'||!idPattern.test(v.nextBefore)))||
      (!v.ready&&(v.rows.length!==0||v.nextBefore!==null)))throw new Error('Registro non valido.');
  const ids=new Set<string>();
  for(const r of v.rows){
    if(!r||typeof r.id!=='string'||!idPattern.test(r.id)||ids.has(r.id)||!Object.hasOwn(kinds,r.kind)||
      !Object.hasOwn(statuses,r.status)||!Number.isSafeInteger(r.day)||r.day<0||!Number.isSafeInteger(r.costUT)||r.costUT<1)throw new Error('Attività non valida.');
    ids.add(r.id);
    if(mode==='invites'){
      if(typeof r.principalName!=='string'||typeof r.helperName!=='string'||!(master?r.direction==='master':['incoming','outgoing'].includes(r.direction??'')))throw new Error('Invito non valido.');
    }else if(!Array.isArray(r.participants)||!r.participants.length||(!master&&(r.participants.length!==1||String(r.participants[0].trainerId)!==trainerId))||
      r.participants.some(p=>!p||typeof p.name!=='string'||!['principal','helper'].includes(p.role)||!Number.isSafeInteger(p.debitUT)||p.debitUT<1)||
      r.participants.reduce((sum,p)=>sum+p.debitUT,0)!==r.costUT)throw new Error('Partecipazione non valida.');
  }
  return v;
}
// Lazy read-only screens. Explicit refresh/pagination, no auto replay or
// persistent storage; each request stays bound to the mounted campaign.
export function ActivityRecords({client,membership}:{client:BoundCampaignClient;membership:Membership}){
  const [mode,setMode]=useState<Mode|null>(null);
  const [before,setBefore]=useState<string|null>(null),[reload,setReload]=useState(0);
  const [data,setData]=useState<Page|null>(null),[error,setError]=useState('');
  const master=membership.role==='master';
  useEffect(()=>{
    if(!mode)return;
    let active=true;setData(null);setError('');
    const path=(master?'/api/admin/activities/':'/api/activities/')+mode+(before?'/'+before:'');
    void client.scoped<Page>(path).then(v=>{if(active)setData(parsePage(v,mode,master,membership.trainerId));}).catch(()=>{if(active){setData(null);setError('Registro non disponibile.');}});
    return()=>{active=false;};
  },[client,master,membership.trainerId,mode,before,reload]);
  const select=(value:Mode)=>{setData(null);setError('');setBefore(null);setMode(value===mode?null:value);};
  return <section aria-label="Consultazione attività" className="space-y-2 border-t border-slate-800 pt-3">
    <div className="flex flex-wrap gap-2">{(Object.keys(labels) as Mode[]).map(k=><button key={k} className={'silph-tasto-menu '+(mode===k?'silph-tasto-menu-attivo':'')} aria-pressed={mode===k} onClick={()=>select(k)}>{labels[k]}</button>)}</div>
    {mode&&<>
      <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="font-mono text-cyan-200">{labels[mode]}</h5><DeviceHeaderButton kind="refresh" className={silphSecondary} onClick={()=>{setData(null);setError('');setReload(x=>x+1);}}>Aggiorna elenco</DeviceHeaderButton></div>
      {error?<p role="alert" className="text-sm text-amber-300">{error}</p>:!data?<p role="status">Caricamento…</p>:!data.ready?<p>Registro non ancora inizializzato.</p>:!data.rows.length?<p>Nessun elemento in questa pagina.</p>:data.rows.map(r=><article key={r.id} className={silphPanel+' p-3 space-y-1'}>
        <p className="font-mono text-cyan-200">{kinds[r.kind]} · #{r.id}</p>
        <p className="text-sm">{r.status==='failed'&&r.interruption?'Chiusura forzata':r.suspended?'Sospesa':statuses[r.status]} · Giorno {r.day}</p>
        {r.executionDay!==undefined&&r.executionDay!==r.day&&<p className="text-xs">Ripresa giorno {r.executionDay}</p>}
        {r.interruption&&<p className="text-xs text-amber-300">{interruptions[r.interruption]??'Interruzione registrata'}</p>}
        {r.needsReconciliation&&<p className="text-xs text-amber-300">Da riconciliare dal Master</p>}
        {mode==='invites'?<><p className="text-sm break-words">{r.principalName} → {r.helperName}</p><p className="text-xs">Costo previsto: {r.costUT} UT ciascuno</p></>:<>
          <p className="text-sm">{r.costUT} UT addebitate{master?' complessive':''}</p>
          {r.wp&&<p className="text-xs">WP spesi {r.wp.spent} · recuperati {r.wp.recovered}{r.recoveryDay!=null&&r.recoveryDay!==r.day?' · recupero giorno '+r.recoveryDay:''}</p>}
          {r.participants?.map(p=><p className="text-xs break-words" key={p.trainerId}>{p.name} · {p.role==='helper'?'Aiutante':'Principale'} · {p.debitUT} UT</p>)}
        </>}
      </article>)}
      <div className="flex flex-wrap gap-2">
        {before&&<button className={silphSecondary} onClick={()=>{setData(null);setBefore(null);}}>Prima pagina</button>}
        {data?.nextBefore&&<button className={silphSecondary} onClick={()=>{setData(null);setBefore(data.nextBefore);}}>Pagina successiva</button>}
      </div>
      {mode==='invites'&&<p className="text-xs text-slate-400">Solo consultazione. Le decisioni saranno abilitate con il dettaglio dell'attività proposta.</p>}
    </>}
  </section>;
}
