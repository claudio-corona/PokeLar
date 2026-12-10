import {useEffect,useRef,useState} from 'react';
import {CampaignSessionClient} from '../services/campaignSession';
import {RecordFields,masterField} from './MasterRecordFields';
import {silphAction,silphSecondary} from './silphTheme';

type Kind='items'|'species'|'natures'|'moves'|'abilities'|'move-properties';
type Row={dbId:number;name:string;modelRevision:string;fields?:Record<string,string|null>;[key:string]:unknown};
const labels:Record<Kind,string>={items:'Strumenti',species:'Specie',natures:'Nature',moves:'Mosse',abilities:'Abilità','move-properties':'Legenda mosse'};
const itemFields=['name','category','description','effect','cost','specialProperties','isHealingItem','isConsumable','isStackable','defaultMaxUses','healingUnits'];
const blank={isCustom:false,name:'',category:'Strumento Base',description:'',effect:'',cost:'',specialProperties:'',isHealingItem:false,isConsumable:true,isStackable:true,defaultMaxUses:null,healingUnits:null};
type Status={mode:string;counts:Record<string,number>;quarantine:Record<string,number>;audit:{action:string;entity_type:string;entity_id:string|null;created_at:string}[]};

export default function PlatformCatalogConsole({client}:{client:CampaignSessionClient}){
  const [kind,setKind]=useState<Kind>('items'),[rows,setRows]=useState<Row[]>([]),[query,setQuery]=useState('');
  const [editing,setEditing]=useState<Row|null>(null),[draft,setDraft]=useState<Record<string,unknown>|null>(null);
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState<Status|null>(null);
  const live=useRef(true),working=useRef(false);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  const run=async(fn:()=>Promise<void>)=>{if(working.current)return;working.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(live.current)setError(String(e));}finally{working.current=false;if(live.current)setBusy(false);}};
  const path=(k:Kind)=>'/api/platform/catalog/'+k;
  const load=async(k:Kind)=>{setRows([]);setEditing(null);setDraft(null);const data=await client.platform<{items?:Row[];entries?:Row[]}>(path(k));if(live.current)setRows(data.items??data.entries??[]);};
  const save=()=>void run(async()=>{
    if(!draft||!window.confirm('Salvare modifiche al catalogo condiviso da tutte le campagne?'))return;
    const payload=kind==='items'?{...draft,...(editing?{expectedModelRevision:editing.modelRevision}:{isCustom:draft.isCustom===true})}:{fields:draft,expectedModelRevision:editing?.modelRevision};
    await client.platform(path(kind)+(editing?'/'+editing.dbId:''),editing?'PATCH':'POST',payload);
    if(live.current)await load(kind);
  });
  const result=rows.filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="silph-container space-y-2">
    <h3 className="silph-titolo-container">Enciclopedie universali e stato sistema</h3>
    <p className="text-xs">Cataloghi condivisi, non appartenenti a una campagna. Modifica descrizioni e strumenti; gli editor completi e gli import non sono ancora collegati.</p>
    {error&&<p role="alert" className="text-sm break-words text-rose-300">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button className={silphSecondary} disabled={busy} onClick={()=>{setOpen(!open);if(!open)void run(()=>load(kind));else{setRows([]);setDraft(null);setEditing(null);}}}>Cataloghi universali</button>
      <button className={silphSecondary} disabled={busy} onClick={()=>void run(async()=>{setStatus(null);const v=await client.platform<Status>('/api/platform/status');if(live.current)setStatus(v);})}>Stato sistema</button>
    </div>
    {status&&<div className="space-y-1">
      <p className="text-xs">Modalità: collaudo privato. Campagne: {status.counts.campaign_config} · Account: {status.counts.app_users} · Membership: {status.counts.campaign_memberships}</p>
      <p className="text-xs">Record in quarantena: {Object.values(status.quarantine).reduce((a,b)=>a+b,0)}. Produzione ed eliminazione definitiva non abilitate.</p>
      <ul className="max-h-44 overflow-auto text-xs">{status.audit.map((a,i)=><li className="break-words" key={i}>{a.created_at} · {a.action} · {a.entity_type}</li>)}</ul>
    </div>}
    {open&&<>
      <label className="block text-xs">Enciclopedia<select className={masterField} disabled={busy} value={kind} onChange={e=>{const k=e.target.value as Kind;setKind(k);setQuery('');void run(()=>load(k));}}>{Object.entries(labels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
      <label className="block text-xs">Cerca voce<input className={masterField} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <button className={silphSecondary} disabled={busy} onClick={()=>void run(()=>load(kind))}>Aggiorna catalogo universale</button>
      {kind==='items'&&<button className={silphAction} disabled={busy} onClick={()=>{setEditing(null);setDraft({...blank});}}>Nuovo strumento</button>}
      <p className="text-xs">{result.length} risultati · prime 50 voci</p>
      <ul className="max-h-64 overflow-auto space-y-1">{result.slice(0,50).map(r=><li key={r.dbId}><button className="silph-tasto-menu w-full text-left break-words" disabled={busy} onClick={()=>{setEditing(r);setDraft(kind==='items'?Object.fromEntries(itemFields.map(k=>[k,r[k]??null])):{...r.fields});}}>{r.name}</button></li>)}</ul>
      {draft&&<div className="space-y-2"><h4>{editing?.name??'Nuovo strumento'}</h4>
        <fieldset disabled={busy}><RecordFields data={draft} onChange={setDraft}/></fieldset>
        <button className={silphAction} disabled={busy} onClick={save}>Salva catalogo universale</button>
        <button className={silphSecondary} disabled={busy} onClick={()=>{setDraft(null);setEditing(null);}}>Annulla</button>
      </div>}
    </>}
  </section>;
}
