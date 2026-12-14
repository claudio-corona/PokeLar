import {DeviceHeaderButton} from './DeviceHeader';
import {useEffect,useRef,useState} from 'react';
import {CampaignSessionError,type BoundCampaignClient,type Membership} from '../services/campaignSession';
import {masterField} from './MasterRecordFields';
import {silphAction,silphSecondary,silphPanel} from './silphTheme';
import {EntityRollInput} from './entities/EntityRollInput';
import {PlayerMachinery,type MachineryConfig} from './entities/MachineryPanel';
import {PuzzleAttempt,type Challenge} from './entities/puzzles/PuzzleAttempt';
type Action={mode:string;label:string;pool?:number;formula?:string;quantity:number;components?:{id:number;name:string;free:number}[];machinery?:MachineryConfig};
type Machine={id:number;name:string;costUT:number|null;revision:string|null;enabled?:boolean;entityRevision?:number;positionRevision?:number;action?:Action};
type Session={id:string;name:string;trainerName:string;day:number;costUT:number;status:string;revision:number;suspended:boolean;interruption:string|null;attemptId:number;attemptStatus:string;evaluated:boolean;result:{mode?:string;result?:{successes?:number;outcome?:string};forcedClosure?:string}};
type Data={ready:boolean;writable:boolean;machines:Machine[];sessions:Session[];budget:{day:number|null;available:boolean;window:{revision:string}|null;budget:{revision:string;remainingUT:number}|null}|null};
function Configure({m,disabled,save}:{m:Machine;disabled:boolean;save:(body:unknown)=>void}){
 const [cost,setCost]=useState(m.costUT??1),[enabled,setEnabled]=useState(!!m.enabled);
 return <form className="space-y-2" onSubmit={e=>{e.preventDefault();if(!disabled&&Number.isInteger(cost)&&cost>0)save({entityId:m.id,costUT:cost,enabled,expectedRevision:m.revision});}}>
 <p className="font-mono text-cyan-200">{m.name}</p><label className="block text-xs">Costo UT<input className={masterField} type="number" min={1} max={2147483647} step={1} value={cost} disabled={disabled} onChange={e=>setCost(Number(e.target.value))}/></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={disabled} onChange={e=>setEnabled(e.target.checked)}/>Abilita riparazione</label>
 <button type="submit" className={silphAction} disabled={disabled||!Number.isInteger(cost)||cost<1||cost>2147483647}>Salva costo e disponibilità</button></form>;
}
export function Reconcile({s,disabled,save}:{s:Session;disabled:boolean;save:(body:unknown)=>void}){
 const [note,setNote]=useState('');
 const battery=s.interruption==='device_zero';
 return <div className="space-y-2"><label className="block text-xs">Motivazione Master<textarea className={masterField} maxLength={1000} value={note} disabled={disabled} onChange={e=>setNote(e.target.value)}/></label>
 <button className={silphAction} disabled={disabled||!note.trim()||!!s.interruption&&!battery} onClick={()=>save({sessionId:s.id,requestKey:crypto.randomUUID(),command:{revision:s.revision,action:battery?'force_close':'resume',reason:battery?'device_zero':'window_or_day',note}})}>{battery?'Chiudi per batteria esaurita':'Riautorizza sessione'}</button>
 <p className="text-xs">Nessun rimborso o nuovo tiro.</p></div>;
}
export function RepairWorkspace({client,membership,onChanged}:{client:BoundCampaignClient;membership:Membership;onChanged:()=>void}){
 const master=membership.role==='master',prefix=master?'/api/admin/activities/repair':'/api/activities/repair';
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[id,setId]=useState(''),[stock,setStock]=useState(''),[preview,setPreview]=useState<{command:Record<string,unknown>;costUT:number}|null>(null),[challenge,setChallenge]=useState<Challenge|null>(null);
 const live=useRef(false),lock=useRef(false);
 async function load(){const v=await client.scoped<Data>(prefix);if(live.current)setData(v);}
 async function run(work?:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(work)await work();await load();}catch(e){if(live.current){setError(e instanceof CampaignSessionError?e.message:'Operazione non confermata. Aggiorna il registro prima di riprovare.');setPreview(null);}}finally{lock.current=false;if(live.current)setBusy(false);}}
 useEffect(()=>{live.current=true;void run();const refresh=()=>{if(master&&!lock.current)void run();};window.addEventListener('pokelar:master-requests-changed',refresh);return()=>{live.current=false;window.removeEventListener('pokelar:master-requests-changed',refresh);};},[client,master]);
 const machine=data?.machines?.find(m=>String(m.id)===id),action=machine?.action,b=data?.budget;
 const disabled=busy||!data?.writable||membership.status==='archived';
 const open=!disabled&&!!b?.available&&b.day!==null&&!!b.window&&!!b.budget;
 const can=!!(open&&machine&&action&&machine.costUT!==null&&machine.costUT<=(b?.budget?.remainingUT??0)&&(!action.quantity||action.components?.some(c=>String(c.id)===stock)));
 async function prepare(extra:Record<string,unknown>={}){
  if(!machine||!action||!b?.window||!b.budget)return false;
  const command={day:b.day,windowRevision:b.window.revision,budgetRevision:b.budget.revision,entityId:machine.id,entityRevision:machine.entityRevision,repairRevision:machine.revision,positionRevision:machine.positionRevision,...(action.quantity?{inventoryId:Number(stock)}:{}),...extra};
  let prepared=false;
  await run(async()=>{const p=await client.scoped<{costUT:number}>(prefix+'/preview','POST',{command});if(live.current){setPreview({command,costUT:p.costUT});prepared=true;}});
  return prepared;
 }
 async function start(){if(!preview)return;await client.scoped(prefix+'/start','POST',{requestKey:crypto.randomUUID(),command:preview.command});if(live.current){setPreview(null);onChanged();}}
 const save=(path:string,method:string,body:unknown)=>void run(async()=>{await client.scoped(prefix+'/'+path,method,body);if(live.current)onChanged();});
 return <section aria-label="Riparazioni" className={silphPanel+' p-3 space-y-3 min-w-0'}>
 <div className="flex flex-wrap justify-between gap-2"><h5 className="font-mono text-cyan-200">Riparazioni</h5><DeviceHeaderButton kind="refresh" className={silphSecondary} disabled={busy} onClick={()=>{setPreview(null);void run();}}>Aggiorna riparazioni</DeviceHeaderButton></div>
 {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}
 {data?.ready===false&&<p>Riparazioni non ancora inizializzate.</p>}
 {data?.ready&&<>
 <label className="block text-xs">Macchinario<select aria-label="Macchinario riparazione" className={masterField} value={id} disabled={busy} onChange={e=>{setId(e.target.value);setStock('');setPreview(null);}}><option value="">Seleziona macchinario</option>{data.machines.map(m=><option key={m.id} value={m.id}>{m.name}{m.costUT===null?'':' · '+m.costUT+' UT'}</option>)}</select></label>
 {master&&machine&&<Configure key={machine.id+':'+machine.revision} m={machine} disabled={disabled} save={body=>save('config','PUT',body)}/>}
 {!master&&machine&&action&&<div className="space-y-2">
 <p className="text-sm">{machine.costUT} UT · {action.label}</p>
 {action.quantity>0&&<label className="block text-xs">Componente<select aria-label="Componente riparazione" className={masterField} value={stock} disabled={busy} onChange={e=>{setStock(e.target.value);setPreview(null);}}><option value="">Seleziona componente</option>{action.components?.map(c=><option key={c.id} value={c.id}>{c.name} · {c.free} disponibili</option>)}</select></label>}
 {action.machinery?<PlayerMachinery key={machine.id} config={action.machinery} components={action.components} inventoryId={stock?Number(stock):null} onSelectInventory={id=>setStock(String(id))} disabled={!open||machine.costUT===null||machine.costUT>(b?.budget?.remainingUT??0)||!!preview} onSubmit={v=>prepare({...v})}/>:action.mode==='test'&&action.pool?<EntityRollInput key={machine.id} pool={action.pool} formula={action.formula} disabled={!can||!!preview} label="Prepara prova" onSubmit={roll=>prepare({roll})}/>:<button className={silphSecondary} disabled={!can||!!preview} onClick={()=>prepare()}>Anteprima riparazione</button>}
 {preview&&<div className="space-y-2"><p className="text-sm">Conferma: {preview.costUT} UT, anche in caso di fallimento.</p><button className={silphAction} disabled={!can} onClick={()=>void run(start)}>Avvia riparazione</button><button className={silphSecondary} disabled={busy} onClick={()=>setPreview(null)}>Annulla anteprima</button></div>}
 </div>}
 {master&&<p className="text-xs">Le prove e gli effetti si valutano nella Regia · richieste Entità. Le riparazioni UT si chiudono con la stessa decisione, senza doppio addebito.</p>}
 {data.sessions.map(s=><article key={s.id} className="border border-slate-700 rounded p-3 space-y-2">
 <p className="font-mono text-cyan-200">{s.name}{master?' · '+s.trainerName:''}</p><p className="text-xs">{s.suspended?'Sospesa':s.status==='started'?'In corso':s.status==='succeeded'?'Completata':'Terminata'} · {s.costUT} UT · Giorno {s.day}</p>
 {s.interruption==='device_zero'&&<p className="text-xs text-amber-300">Batteria esaurita</p>}
 {s.result.result?.successes!==undefined&&<p className="text-xs">Successi: {s.result.result.successes}</p>}
 {s.status==='started'&&!s.suspended&&<p className="text-xs">{s.evaluated?'In attesa di decisione del Master':'Tentativo in corso'}</p>}
 {!master&&s.status==='started'&&!s.suspended&&s.result.mode==='minigame'&&!s.evaluated&&<button className={silphAction} disabled={busy} onClick={()=>void run(async()=>{const r=await client.scoped<{challenge:Challenge|null}>('/api/entities/operations','POST',{action:'puzzle_poll',id:s.attemptId});if(live.current)setChallenge(r.challenge);})}>Apri minigioco</button>}
 {master&&s.status==='started'&&s.suspended&&<Reconcile key={s.id+':'+s.revision} s={s} disabled={disabled} save={body=>save('reconcile','POST',body)}/>}
 </article>)}
 </>}
 {challenge&&<PuzzleAttempt key={challenge.operationId} client={client} initial={challenge} onClose={()=>{setChallenge(null);void run();}}/>}
 </section>;
}
