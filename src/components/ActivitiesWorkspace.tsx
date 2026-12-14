import {sameScene} from '../services/sceneSync';
import {visiblePoll} from '../services/visiblePoll';
import {DeviceHeaderButton,DeviceHeaderScope} from './DeviceHeader';
import {useEffect,useRef,useState} from 'react';
import {Clock,Hammer,Leaf,Wrench,Moon,TrendingUp,ChevronRight} from 'lucide-react';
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
// Scoped activity register, shared by Regia Attività and the Dashboard.
// Never infer day from wall-clock, never cache private state, never auto-retry a write.
export function ActivitiesWorkspace({client,membership,compact=false,onBack}:{client:BoundCampaignClient;membership:Membership;compact?:boolean;onBack?:()=>void}){
  const master=membership.role==='master',readOnly=membership.status==='archived';
  const [data,setData]=useState<Day|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const live=useRef(false),working=useRef(false);
  const [view,setView]=useState<'menu'|'crafting'|'foraging'|'repair'|'rest'|'training'>('menu');
  const [visited,setVisited]=useState<string[]>([]);
  const open=(v:typeof view)=>{setView(v);setVisited(old=>old.includes(v)?old:[...old,v]);};
  async function load(){
    const result=decode(await client.scoped<Day>(master?'/api/admin/activities/day':'/api/activities/day'),master,membership.trainerId);
    if(live.current)setData(old=>sameScene(old,result));
  }
  async function run(mutation?:{path:string;body:unknown},silent=false){
    if(working.current)return;
    working.current=true;if(!silent)setBusy(true);setError('');
    try{
      if(mutation)await client.scoped(mutation.path,'PUT',mutation.body);
      await load();
    }catch{
      if(live.current){setData(null);setError(mutation?'Configurazione non confermata. Aggiorna il registro prima di riprovare.':'Registro attività non disponibile.');}
    }finally{working.current=false;if(live.current)setBusy(false);}
  }
  useEffect(()=>{
    live.current=true;
    if(master)void run();
    let first=true;
    const stop=master?undefined:visiblePoll(async()=>{
      await run(undefined,!first);
      first=false;
    },5000);
    return()=>{live.current=false;stop?.();};
  },[client,master]);
  const write=(path:string,body:unknown)=>{if(master&&!readOnly&&data?.ready&&data.writable&&!busy)void run({path,body});};
  return <section aria-label="Registro Attività Secondarie" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-mono text-cyan-200 flex items-center gap-2"><Clock size={17}/>{master?'Regia Attività':'Attività Secondarie'}</h4>
      <DeviceHeaderButton kind="refresh" className={silphSecondary} disabled={busy} onClick={()=>void run()}>Aggiorna UT</DeviceHeaderButton>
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
        <div className="grid grid-cols-2 gap-2 text-xs font-mono sm:grid-cols-3"><div className="silph-container">PG abilitati <strong className="block text-lg text-cyan-200">{(data.trainers??[]).filter(t=>t.budget?.enabled).length}/{data.trainers?.length??0}</strong></div><div className="silph-container">UT consumate <strong className="block text-lg text-slate-100">{(data.trainers??[]).reduce((n,t)=>n+(t.budget?.spentUT??0),0)}</strong></div><div className="silph-container">UT residue <strong className="block text-lg text-cyan-200">{(data.trainers??[]).reduce((n,t)=>n+(t.budget?.remainingUT??0),0)}</strong></div></div>
        <div className="grid gap-3 md:grid-cols-2">{(data.trainers??[]).map(row=>row.budget&&<BudgetEditor key={data.day+':'+row.trainerId+':'+row.budget.revision} row={row} day={data.day!} disabled={busy||readOnly||!data.writable} save={body=>write('/api/admin/activities/budgets',body)}/>)}</div>
        {!data.trainers?.length&&<p>Nessun PG attivo.</p>}
      </div>:data.budget&&<>
        <Meter budget={data.budget}/>
        <p>{data.available?'Finestra attività aperta':'Attività non autorizzate dal Master'}</p>
      </>}
    </>}
    {!compact&&<ActivityRecords client={client} membership={membership}/>}
    {!master&&<>
    <div className="flex flex-wrap gap-2 items-center"><h5 className="font-mono text-xs uppercase text-slate-300">{master?'Supervisione e configurazione':'Scegli attività'}</h5>{(view!=='menu'||onBack)&&<DeviceHeaderButton kind="back" className="silph-tasto-menu ml-auto" onClick={()=>view!=='menu'?setView('menu'):onBack?.()}>{view!=='menu'?'Torna al menu':'Indietro'}</DeviceHeaderButton>}</div>
    <div hidden={view!=='menu'} className={view==='menu'?'grid gap-2 sm:grid-cols-2':'hidden'}>
    {([
      ['crafting','Crafting e cucina','Ricette, materiali e postazioni',Hammer,'text-orange-300'],
      ['foraging','Foraging','Raccolta e ricerca mirata',Leaf,'text-emerald-300'],
      ['repair','Riparazioni','Macchinari e componenti',Wrench,'text-sky-300'],
      ['rest','Riposo Extra','Riposo narrativo',Moon,'text-indigo-300'],
      ['training','Allenamento Pokémon','Richiedi e svolgi una sfida',TrendingUp,'text-amber-300']
    ] as [typeof view,string,string,typeof Clock,string][]).map(([v,label,description,Icon,color])=><button key={v} aria-label={v==='crafting'?'Apri Crafting e cucina':!master&&v==='repair'?'Apri Riparazioni':!master&&v==='training'?'Apri Allenamento Pokémon':label} className="silph-container flex items-center gap-3 text-left hover:border-cyan-500/50" onClick={()=>open(v)}><Icon className={color+' shrink-0'} size={22}/><span className="min-w-0 flex-1"><strong className="block text-sm">{label}</strong><span className="text-xs text-slate-400">{description}</span></span><ChevronRight size={16} className="text-slate-500 shrink-0"/></button>)}
    </div>
    {visited.includes('rest')&&!master&&<div hidden={view!=='rest'} className={silphPanel+' p-3 space-y-2'}><h5 className="text-indigo-300 font-mono">Riposo Extra</h5><p className="text-sm">{data?.ready&&data.budget?data.budget.remainingUT:'—'} UT residue per il giorno narrativo.</p><p className="text-xs text-slate-400">Riposo narrativo, senza consumo automatico delle UT, recupero PS/Volontà o ricarica. Il Master gestisce le eventuali conseguenze con gli strumenti esistenti. Le UT rimangono disponibili se la finestra viene riaperta.</p></div>}
    {visited.includes('repair')&&<div hidden={view!=='repair'}><DeviceHeaderScope active={view==='repair'}><RepairWorkspace client={client} membership={membership} onChanged={()=>void run()}/></DeviceHeaderScope></div>}
    {visited.includes('training')&&<div hidden={view!=='training'}><DeviceHeaderScope active={view==='training'}><TrainingWorkspace client={client} membership={membership} onChanged={()=>void run()}/></DeviceHeaderScope></div>}
    {!master&&(visited.includes('crafting')||visited.includes('foraging'))&&<div hidden={view!=='crafting'&&view!=='foraging'}><DeviceHeaderScope active={view==='crafting'||view==='foraging'}><CraftingPlayer client={client} membership={membership} onChanged={()=>void run()} requestedKind={view==='foraging'?'foraging':view==='crafting'?'crafting':undefined}/></DeviceHeaderScope></div>}
    </>}
  </section>;
}

export type ActivityConfigurationKind='crafting'|'foraging'|'repair'|'training';
export function ActivityConfiguration({client,membership,kind}:{client:BoundCampaignClient;membership:Membership;kind:ActivityConfigurationKind}){
  if(membership.role!=='master')return null;
  if(kind==='crafting'||kind==='foraging')return <CraftingMaster key={kind} client={client} readOnly={membership.status==='archived'} section={kind}/>;
  if(kind==='repair')return <RepairWorkspace client={client} membership={membership} onChanged={()=>{}}/>;
  return <TrainingWorkspace client={client} membership={membership} onChanged={()=>{}}/>;
}
