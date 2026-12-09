import {useEffect,useState} from 'react';
import type {BoundCampaignClient} from '../services/campaignSession';
import {FieldGroup,masterField as field} from './MasterRecordFields';
import {silphCompactAction,silphSecondary} from './silphTheme';
type Op={id:number;entity_id:number;trainer_name?:string;interaction_type:string;status:string;result_json?:string|null;reserved_quantity:number};
type Target={id:number;revision:number;category:string;config:{name:string};state:Record<string,string>};
type Effect={entityId:number;expectedRevision:number;state:Record<string,string>};
export function EntityOperationQueue({client,readOnly,instances,dimensions,onChanged}:{client:BoundCampaignClient;readOnly:boolean;instances:Target[];dimensions:Record<string,Record<string,string[]>>;onChanged:()=>Promise<void>}){
 const [ops,setOps]=useState<Op[]>([]),[ready,setReady]=useState(false),[selected,setSelected]=useState<number|null>(null),[effects,setEffects]=useState<Effect[]>([]),[consume,setConsume]=useState(false),[outcome,setOutcome]=useState('success'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{const r=await client.scoped<{ready:boolean;operations:Op[]}>('/api/admin/entities/operations');setReady(r.ready);setOps(r.operations);};
 useEffect(()=>{void load().catch(e=>setError(String(e)));},[client]);
 const op=ops.find(o=>Number(o.id)===selected&&o.status==='pending');
 const run=async(decision:string)=>{if(!op||busy||readOnly)return;setBusy(true);setError('');try{await client.scoped('/api/admin/entities/operations','POST',{action:'resolve',id:Number(op.id),decision,effects:decision==='approve'?effects:[],consume:decision==='approve'&&consume,outcome});setSelected(null);await Promise.all([load(),onChanged()]);}catch(e){setError(String(e));}finally{setBusy(false);}};
 return <FieldGroup title="Regia · richieste Entità"><button className={silphSecondary} onClick={()=>void load().catch(e=>setError(String(e)))}>Aggiorna richieste</button>
 {!ready&&<p className="text-xs">Registro interazioni non inizializzato.</p>}
 {ops.map(o=><div key={o.id} className="flex flex-wrap gap-2 items-center text-xs"><span>{o.trainer_name??'PG'} · {o.interaction_type} · {instances.find(i=>Number(i.id)===Number(o.entity_id))?.config.name??'Entità'} · {o.status}</span>{o.status!=='pending'&&!readOnly&&<button className={silphSecondary} disabled={busy} onClick={async()=>{setBusy(true);try{await client.scoped('/api/admin/entities/operations','POST',{action:'extra_attempt',id:Number(o.id),requestKey:crypto.randomUUID()});await load();}catch(e){setError(String(e));}finally{setBusy(false);}}}>+ Tentativo</button>}{o.status==='pending'&&<button className={silphCompactAction} onClick={()=>{setSelected(Number(o.id));setEffects([]);setConsume(false);setOutcome('success');}}>Valuta</button>}</div>)}
 {op&&<fieldset disabled={busy||readOnly} className="space-y-2 border border-slate-800 rounded p-2"><p>Richiesta #{op.id}</p>{op.result_json&&<p className="text-xs whitespace-pre-wrap">{JSON.stringify(JSON.parse(op.result_json))}</p>}
 <label>Esito narrativo<select className={field} value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="success">Successo</option><option value="failure">Fallimento</option></select></label>
 {Number(op.reserved_quantity)>0&&<label><input type="checkbox" checked={consume} onChange={e=>setConsume(e.target.checked)}/> Consuma componente riservato (altrimenti restituito)</label>}
 {instances.map(i=><details key={i.id}><summary>{i.config.name}</summary>{Object.entries(dimensions[i.category]??{}).map(([k,vs])=><label key={k} className="block text-xs">{k}<select className={field} value={effects.find(e=>e.entityId===Number(i.id))?.state[k]??''} onChange={e=>{const v=e.target.value;setEffects(old=>{const id=Number(i.id);const s={...(old.find(x=>x.entityId===id)?.state??{})};if(v)s[k]=v;else delete s[k];return [...old.filter(x=>x.entityId!==id),...(Object.keys(s).length?[{entityId:id,expectedRevision:Number(i.revision),state:s}]:[])];});}}><option value="">Nessuna modifica ({i.state[k]})</option>{vs.map(v=><option key={v}>{v}</option>)}</select></label>)}</details>)}
 <div className="flex gap-2 flex-wrap"><button className={silphCompactAction} onClick={()=>void run('approve')}>Conferma conseguenze</button><button className={silphSecondary} onClick={()=>void run('reject')}>Rifiuta</button><button className={silphSecondary} onClick={()=>void run('cancel')}>Annulla</button></div></fieldset>}
 {error&&<p role="alert">{error}</p>}</FieldGroup>;
}
