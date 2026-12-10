import { useEffect, useRef, useState } from 'react';
import { Copy, Dice5, RefreshCw, Save } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { masterField } from './MasterRecordFields';
import { silphMasterAction } from './silphTheme';

type Method='GET'|'POST'|'PUT';
export type PrivateRequest=<T>(path:string,method?:Method,body?:unknown)=>Promise<T>;
export const legacyPrivateRequest:PrivateRequest=(path,method='GET',body)=>apiRequest(path,{method,body});
const root='/api/admin/private-workspace';
type Mode='test'|'chance'|'damage';
export type FreeRollSeed={label:string;base:number;mode?:Mode;modifier?:number};
type Roll={requestId:string;label:string;mode:Mode;base:number;modifier:number;pool:number;difficulty:number;dice:number[];successes:number;outcome:string;createdAt:string};
type Workspace={notes:string;revision:number;rolls:Roll[]};
const outcomeNames:Record<string,string>={success:'Successo',failure:'Fallimento',critical_failure:'Fallimento critico',triggered:'Effetto attivato',not_triggered:'Effetto non attivato',raw_successes:'Successi grezzi (non danno finale)'};
function describe(r:Roll){return r.label+' · '+r.base+(r.modifier>=0?' + ':' − ')+Math.abs(r.modifier)+' = '+r.pool+'d6 · '+r.dice.join(', ')+' · '+r.successes+' successi'+(r.mode==='test'?' / difficoltà '+r.difficulty:'')+' · '+(outcomeNames[r.outcome]??r.outcome);}
export function MasterFreeRoll({request=legacyPrivateRequest,seed,readOnly=false}:{request?:PrivateRequest;seed?:FreeRollSeed;readOnly?:boolean}){
  const [label,setLabel]=useState(seed?.label??''),[base,setBase]=useState(seed?.base??3),[modifier,setModifier]=useState(seed?.modifier??0),[difficulty,setDifficulty]=useState(1),[mode,setMode]=useState<Mode>(seed?.mode??'test');
  const [rolls,setRolls]=useState<Roll[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loaded,setLoaded]=useState(false),[notice,setNotice]=useState('');
  const pending=useRef(false),alive=useRef(true),retry=useRef<{fingerprint:string;requestId:string}|undefined>(undefined);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{if(seed){setLabel(seed.label);setBase(seed.base);setMode(seed.mode??'test');setModifier(seed.modifier??0);}},[seed]);
  const load=async()=>{if(pending.current)return;pending.current=true;setBusy(true);setError('');try{const data=await request<Workspace>(root);if(alive.current){setRolls(data.rolls);setLoaded(true);}}catch(e){if(alive.current)setError(String(e));}finally{pending.current=false;if(alive.current)setBusy(false);}};
  useEffect(()=>{void load();},[request]);
  const pool=base+modifier;
  const valid=Number.isInteger(base)&&base>=1&&base<=50&&Number.isInteger(modifier)&&modifier>=-49&&modifier<=49&&pool>=1&&pool<=50&&Number.isInteger(difficulty)&&difficulty>=1&&difficulty<=50;
  async function roll(){
    if(pending.current||!valid||readOnly||!loaded)return;
    const input={label,base,modifier,mode,difficulty};
    const fingerprint=JSON.stringify(input);
    if(retry.current?.fingerprint!==fingerprint)retry.current={fingerprint,requestId:crypto.randomUUID()};
    pending.current=true;setBusy(true);setError('');setNotice('');
    try{const data=await request<{roll:Roll;rolls:Roll[]}>(root+'/roll','POST',{...input,requestId:retry.current.requestId});if(alive.current){setRolls(data.rolls);retry.current=undefined;}}catch(e){if(alive.current)setError(String(e));}finally{pending.current=false;if(alive.current)setBusy(false);}
  }
  return <div className="space-y-2 font-mono text-xs">
    <p className="text-slate-400">Tiro privato del Master. Non attiva moduli, azioni, danni o effetti.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="sm:col-span-2">Descrizione<input className={masterField} maxLength={160} value={label} disabled={busy||readOnly} onChange={e=>setLabel(e.target.value)}/></label>
      <label>Tipo di tiro<select className={masterField} value={mode} disabled={busy||readOnly} onChange={e=>setMode(e.target.value as Mode)}><option value="test">Prova ordinaria</option><option value="chance">Chance Dice</option><option value="damage">Danno · soli successi grezzi</option></select></label>
      <label>Riserva base<input className={masterField} type="number" min={1} max={50} step={1} value={base} disabled={busy||readOnly} onChange={e=>setBase(Number(e.target.value))}/></label>
      <label>Modificatore<input className={masterField} type="number" min={-49} max={49} step={1} value={modifier} disabled={busy||readOnly} onChange={e=>setModifier(Number(e.target.value))}/></label>
      {mode==='test'&&<label>Difficoltà (successi)<input className={masterField} type="number" min={1} max={50} step={1} value={difficulty} disabled={busy||readOnly} onChange={e=>setDifficulty(Number(e.target.value))}/></label>}
    </div>
    <p className="text-cyan-200">Riserva finale: {pool}d6</p>
    <div className="flex flex-wrap gap-2"><button type="button" className={silphMasterAction} disabled={busy||!valid||!loaded||readOnly} onClick={()=>void roll()}><Dice5 size={14}/>Tira</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>void load()}><RefreshCw size={14}/>Aggiorna storico</button></div>
    {error&&<p role="alert" className="text-amber-200">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <div aria-label="Storico tiri privati" className="max-h-72 overflow-auto space-y-2">
      {rolls.map(r=><article key={r.requestId} className="rounded-lg border border-slate-800 bg-slate-900 p-2 space-y-1">
        <p className="text-cyan-200 font-bold">{r.label} · {r.pool}d6</p>
        <div className="flex flex-wrap gap-1">{r.dice.map((die,i)=><span key={i} className={'rounded border px-2 py-1 font-bold '+((r.mode==='chance'?die===6:die>=4)?'border-emerald-500/40 text-emerald-300':'border-slate-700 text-slate-300')}>{die}</span>)}</div>
        <p>{r.successes} successi{r.mode==='test'?' / difficoltà '+r.difficulty:''} · {outcomeNames[r.outcome]??r.outcome}</p>
        <button type="button" className={silphMasterAction} onClick={()=>{void navigator.clipboard.writeText(describe(r)).then(()=>setNotice('Risultato copiato.')).catch(()=>setNotice('Copia non disponibile.'));}}><Copy size={12}/>Copia risultato</button>
      </article>)}
      {loaded&&!rolls.length&&<p className="text-slate-400">Nessun tiro registrato.</p>}
    </div>
    <p className="text-[10px] text-slate-400">Ultimi 100 tiri; le richieste ripetute nello storico restituiscono lo stesso risultato.</p>
  </div>;
}
export function MasterPrivateNotes({request=legacyPrivateRequest,readOnly=false,onDirty}:{request?:PrivateRequest;readOnly?:boolean;onDirty?:(value:boolean)=>void}){
  const [saved,setSaved]=useState<Pick<Workspace,'notes'|'revision'>>(),[draft,setDraft]=useState(''),[latest,setLatest]=useState<Pick<Workspace,'notes'|'revision'>>(),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
  const alive=useRef(true),working=useRef(false);
  const dirty=!!saved&&draft!==saved.notes;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{onDirty?.(dirty||busy&&!!saved);},[dirty,busy,saved,onDirty]);
  useEffect(()=>{if(!dirty&&!busy)return;const handler=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[dirty,busy]);
  async function run(fn:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);setStatus('');try{await fn();}catch(e){if(alive.current)setStatus(String(e));}finally{working.current=false;if(alive.current)setBusy(false);}}
  const reload=()=>run(async()=>{const data=await request<Workspace>(root);if(!alive.current)return;if(dirty){setLatest(data);setStatus('Versione server caricata senza cancellare la bozza.');}else{setSaved(data);setDraft(data.notes);setLatest(undefined);}});
  useEffect(()=>{void reload();},[request]);
  const save=()=>run(async()=>{if(!saved||readOnly||latest)return;const data=await request<Pick<Workspace,'notes'|'revision'>>(root+'/notes','PUT',{notes:draft,expectedRevision:saved.revision});if(alive.current){setSaved(data);setDraft(data.notes);setStatus('Appunti salvati.');}});
  return <div className="space-y-2 font-mono text-xs">
    <p className="text-slate-400">Privati per account e campagna. Non vengono inviati ai giocatori né salvati nel browser.</p>
    {saved&&<label className="block">Appunti privati<textarea rows={8} maxLength={20000} className={masterField+' resize-y'} disabled={readOnly||busy} value={draft} onChange={e=>setDraft(e.target.value)}/></label>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={silphMasterAction} disabled={!dirty||busy||readOnly||!!latest} onClick={()=>void save()}><Save size={14}/>Salva appunti</button>
      <button type="button" className={silphMasterAction} disabled={busy} onClick={()=>void reload()}><RefreshCw size={14}/>Ricarica appunti</button>
    </div>
    {dirty&&<p className="text-amber-200">Bozza non salvata.</p>}
    {latest&&<div className="rounded-lg border border-amber-500/30 p-2 space-y-2"><p>Versione server · revisione {latest.revision}</p><pre className="whitespace-pre-wrap break-words max-h-40 overflow-auto">{latest.notes}</pre>
      <button type="button" className={silphMasterAction} disabled={busy} onClick={()=>{if(window.confirm('Sostituire la bozza con la versione server?')){setSaved(latest);setDraft(latest.notes);setLatest(undefined);}}}>Usa versione server</button>
      <button type="button" className={silphMasterAction} disabled={busy||readOnly} onClick={()=>{if(window.confirm('Hai confrontato le versioni? Mantieni la tua bozza sulla nuova revisione; dovrai salvare esplicitamente.')){setSaved(latest);setLatest(undefined);}}}>Mantieni bozza</button>
    </div>}
    {status&&<p role="status" className="text-amber-200">{status}</p>}
  </div>;
}
