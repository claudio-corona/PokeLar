import {useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import {masterField} from './MasterRecordFields';
import {ActivityRecords} from './ActivityRecords';
import {TrainingWorkspace} from './TrainingWorkspace';
import {RepairWorkspace} from './RepairWorkspace';
import {CraftingPlayer} from './CraftingPlayer';
import {CraftingMaster} from './CraftingMaster';
import {silphAction,silphSecondary,silphPanel} from './silphTheme';

type WindowState={enabled:boolean;revision:string};
type Budget=WindowState&{budgetUT:number;spentUT:number;remainingUT:number};
type Row={trainerId:number;name:string;budget:Budget|null};
type Day={ready:false;day:null}|{ready:true;day:number|null;window:WindowState|null;trainerId?:number;available?:boolean;budget?:Budget|null;writable?:boolean;trainers?:Row[]};

const MAX=2147483647;
function validNumber(v:unknown):v is number{return typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=MAX;}
function validWindow(v:unknown):v is WindowState{
  if(!v||typeof v!=='object')return false;
  const w=v as WindowState;
  return typeof w.enabled==='boolean'&&typeof w.revision==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(w.revision);
}
function validBudget(v:unknown):v is Budget{
  if(!validWindow(v))return false;
  const b=v as Budget;
  return validNumber(b.budgetUT)&&validNumber(b.spentUT)&&validNumber(b.remainingUT)&&b.spentUT+b.remainingUT===b.budgetUT;
}
function decode(v:Day,master:boolean,trainerId:string|null):Day{
  if(v?.ready===false&&v.day===null)return {ready:false,day:null};
  if(v?.ready!==true||(v.day!==null&&!validNumber(v.day))||(v.day===null?v.window!==null:!validWindow(v.window)))throw new Error('Dati attività non validi.');
  if(master){
    if(typeof v.writable!=='boolean'||!Array.isArray(v.trainers)||v.trainers.some(t=>!t||!Number.isSafeInteger(t.trainerId)||t.trainerId<=0||typeof t.name!=='string'||(v.day===null?t.budget!==null:!validBudget(t.budget)))||new Set(v.trainers.map(t=>t.trainerId)).size!==v.trainers.length)throw new Error('Registro attività non valido.');
  }else if(String(v.trainerId)!==trainerId||typeof v.available!=='boolean'||(v.day===null?v.budget!==null:!validBudget(v.budget))||
    v.available!==(v.day!==null&&v.window?.enabled===true&&v.budget?.enabled===true))throw new Error('Budget personale non valido.');
  return v;
}
function Meter({budget}:{budget:Budget}){
  return <div className="space-y-1">
    <p className="font-mono text-lg text-cyan-200">{budget.remainingUT}/{budget.budgetUT} UT disponibili</p>
    <p className="text-xs text-slate-400">{budget.spentUT} UT consumate</p>
    <div role="progressbar" aria-label="UT residue" aria-valuemin={0} aria-valuemax={Math.max(1,budget.budgetUT)} aria-valuenow={budget.remainingUT} className="h-2 overflow-hidden rounded bg-slate-800">
      <div className="h-full bg-cyan-400" style={{width:budget.budgetUT?100*budget.remainingUT/budget.budgetUT+'%':'0%'}}/>
    </div>
  </div>;
}
function BudgetEditor({row,day,disabled,save}:{row:Row;day:number;disabled:boolean;save:(body:unknown)=>void}){
  const b=row.budget!;
  const [total,setTotal]=useState(String(b.budgetUT)),[enabled,setEnabled]=useState(b.enabled);
  const number=Number(total),valid=/^(0|[1-9][0-9]*)$/.test(total)&&validNumber(number)&&number>=b.spentUT;
  return <form className={silphPanel+' p-3 space-y-2'} onSubmit={e=>{e.preventDefault();if(!disabled&&valid)save({day,trainerId:row.trainerId,totalBudgetUT:number,enabled,expectedRevision:b.revision});}}>
    <h5 className="font-mono text-sm break-words">{row.name}</h5>
    <Meter budget={b}/>
    <label className="block text-xs">Budget UT · {row.name}<input className={masterField} type="number" step={1} min={b.spentUT} max={MAX} value={total} disabled={disabled} onChange={e=>setTotal(e.target.value)}/></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={disabled} onChange={e=>setEnabled(e.target.checked)}/>Abilita {row.name}</label>
    {!valid&&<p className="text-xs text-amber-300">Budget intero, non inferiore alle UT già consumate.</p>}
    <button className={silphAction} type="submit" disabled={disabled||!valid||(number===b.budgetUT&&enabled===b.enabled)}>Salva budget · {row.name}</button>
  </form>;
}
// Mounted only in the private CAM preview, keyed by campaign selection.
// Never infer day from wall-clock, never cache private state, never auto-retry a write.
export function ActivitiesWorkspace({client,membership}:{client:BoundCampaignClient;membership:Membership}){
  const master=membership.role==='master',readOnly=membership.status==='archived';
  const [data,setData]=useState<Day|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const live=useRef(false),working=useRef(false);
  const [cfOpen,setCfOpen]=useState(false);
  const [trainingOpen,setTrainingOpen]=useState(false);
  const [repairOpen,setRepairOpen]=useState(false);
  async function load(){
    const result=decode(await client.scoped<Day>(master?'/api/admin/activities/day':'/api/activities/day'),master,membership.trainerId);
    if(live.current)setData(result);
  }
  async function run(mutation?:{path:string;body:unknown}){
    if(working.current)return;
    working.current=true;setBusy(true);setError('');
    try{
      if(mutation)await client.scoped(mutation.path,'PUT',mutation.body);
      await load();
    }catch{
      if(live.current){setData(null);setError(mutation?'Configurazione non confermata. Aggiorna il registro prima di riprovare.':'Registro attività non disponibile.');}
    }finally{working.current=false;if(live.current)setBusy(false);}
  }
  useEffect(()=>{
    live.current=true;void run();
    // Player sees Master changes without reopening the panel; avoid resetting
    // unsaved Master input via polling. Master has explicit refresh.
    const timer=master?undefined:window.setInterval(()=>void run(),5000);
    return()=>{live.current=false;if(timer!==undefined)window.clearInterval(timer);};
  },[client,master]);
  const write=(path:string,body:unknown)=>{if(master&&!readOnly&&data?.ready&&data.writable&&!busy)void run({path,body});};
  return <section aria-label="Registro Attività Secondarie" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-mono text-cyan-200">Attività Secondarie</h4>
      <button className={silphSecondary} disabled={busy} onClick={()=>void run()}>Aggiorna UT</button>
    </div>
    {error&&<p role="alert" className="text-amber-300 text-sm">{error}</p>}
    {!data&&busy&&<p role="status">Caricamento registro UT…</p>}
    {data?.ready===false&&<p>Registro attività non ancora inizializzato.</p>}
    {data?.ready&&data.day===null&&<p>Giorno narrativo non impostato.</p>}
    {data?.ready&&data.day!==null&&data.window&&<>
      <p className="font-mono text-xs">Giorno narrativo {data.day}</p>
      {master?<div className="space-y-3">
        <p>Finestra globale: {data.window.enabled?'aperta':'chiusa'}</p>
        <button className={silphAction} disabled={busy||readOnly||!data.writable} onClick={()=>write('/api/admin/activities/window',{day:data.day,enabled:!data.window!.enabled,expectedRevision:data.window!.revision})}>{data.window.enabled?'Chiudi finestra attività':'Apri finestra attività'}</button>
        {(data.trainers??[]).map(row=>row.budget&&<BudgetEditor key={data.day+':'+row.trainerId+':'+row.budget.revision} row={row} day={data.day!} disabled={busy||readOnly||!data.writable} save={body=>write('/api/admin/activities/budgets',body)}/>)}
        {!data.trainers?.length&&<p>Nessun PG attivo.</p>}
      </div>:data.budget&&<>
        <Meter budget={data.budget}/>
        <p>{data.available?'Finestra attività aperta':'Attività non autorizzate dal Master'}</p>
      </>}
    </>}
    {!master&&data?.ready&&data.day!==null&&data.budget&&<details className={silphPanel+' p-3 space-y-2'}>
      <summary className="cursor-pointer font-mono text-cyan-200">Riposo Extra</summary>
      <p className="text-sm">{data.budget.remainingUT} UT residue per il giorno narrativo.</p>
      <p className="text-xs text-slate-400">Riposo narrativo, senza consumo automatico delle UT, recupero PS/Volontà o ricarica. Il Master gestisce le eventuali conseguenze con gli strumenti esistenti. Le UT rimangono disponibili se la finestra viene riaperta.</p>
    </details>}
    <ActivityRecords client={client} membership={membership}/>
    <button className={silphSecondary} aria-pressed={repairOpen} onClick={()=>setRepairOpen(v=>!v)}>{master?'Gestisci Riparazioni':'Apri Riparazioni'}</button>
    {repairOpen&&<RepairWorkspace client={client} membership={membership} onChanged={()=>void run()}/>}
    <button className={silphSecondary} aria-pressed={trainingOpen} onClick={()=>setTrainingOpen(v=>!v)}>{master?'Gestisci Allenamento Pokémon':'Apri Allenamento Pokémon'}</button>
    {trainingOpen&&<TrainingWorkspace client={client} membership={membership} onChanged={()=>void run()}/>}
    <button className={silphSecondary} aria-pressed={cfOpen} onClick={()=>setCfOpen(v=>!v)}>{master?'Configura Crafting e Foraging':'Apri Crafting e Foraging'}</button>
    {cfOpen&&(master?<CraftingMaster client={client} readOnly={readOnly}/>:<CraftingPlayer client={client} membership={membership} onChanged={()=>void run()}/>)}
    <p className="text-xs text-slate-400">Anteprima CAM: alcune autorizzazioni speciali e altre attività sono ancora da completare.</p>
  </section>;
}
