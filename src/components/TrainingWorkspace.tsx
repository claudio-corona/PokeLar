import {visiblePoll} from '../services/visiblePoll';
import {SceneSync,sameScene} from '../services/sceneSync';
import {TrainingPokemonCard,type TrainingPokemonSummary} from './TrainingPokemonCard';
import {DeviceHeaderButton} from './DeviceHeader';
import {Dices,CheckCircle2,XCircle} from 'lucide-react';
import {PokemonTrainingWorkspace} from './PokemonTrainingWorkspace';
import {useEffect,useMemo,useRef,useState} from 'react';
import {CampaignSessionError,type BoundCampaignClient,type Membership} from '../services/campaignSession';
import {masterField} from './MasterRecordFields';
import {silphAction,silphSecondary,silphPanel} from './silphTheme';
type Test={attribute:string;skill:string;modifier:number};
type Choices={attributes:Record<string,number>;skills:string[]};
type Approval={activity:string;difficulty:number;pokemonTest:Test;trainerTest:Test};
type Session={id:string;revision:number;status:string;suspended:boolean;result:{phase:string;attempt:number;pool:number;difficulty:number;earned:number;test:Test;forcedClosure?:string;willRecovery?:{pokemon?:{recovered:number};trainer?:{recovered:number}};rolls:{phase:string;attempt:number;successes:number;dice:number[]|null;willFate?:boolean}[]}};
type Entry={will?:{pokemon:number;trainer:number};id:string;pokemonName:string;trainerName:string;day:number;status:string;revision:string;description:string;approval:Approval|null;session:Session|null;choices?:{pokemon:Choices;trainer:Choices}|null};
type Catalogue={sessions?:{pokemonId:number;phase:string;revision:string}[];requests?:{pokemonId:number;name:string;activity:string}[];ready:boolean;day:number|null;writable:boolean;entries:Entry[];pokemon:(TrainingPokemonSummary&{id:number})[];budget:{available:boolean;window:{revision:string}|null;budget:{remainingUT:number;revision:string}|null}|null};
const attrs:Record<string,string>={str:'Forza',dex:'Destrezza',vit:'Vitalità',ins:'Intuito',spe:'Velocità',tough:'Grinta',cool:'Carisma',beauty:'Bellezza',cute:'Grazia',clever:'Astuzia'};
const statuses:Record<string,string>={requested:'In attesa',approved:'Approvato',declined:'Rifiutato',started:'Avviato',succeeded:'Completato',failed:'Fallito'};
const initial=(c:Choices):Test=>({attribute:Object.keys(c.attributes)[0]??'',skill:c.skills[0]??'',modifier:0});
function TestFields({label,choices,value,set,disabled}:{label:string;choices:Choices;value:Test;set:(v:Test)=>void;disabled:boolean}){
 return <fieldset className="space-y-2 border border-slate-700 rounded p-2"><legend className="text-xs">{label}</legend>
 <label className="block text-xs">Attributo<select aria-label={label+' attributo'} className={masterField} value={value.attribute} disabled={disabled} onChange={e=>set({...value,attribute:e.target.value})}>{Object.entries(choices.attributes).map(([k,v])=><option key={k} value={k}>{attrs[k]??k} ({v})</option>)}</select></label>
 <label className="block text-xs">Skill<select aria-label={label+' skill'} className={masterField} value={value.skill} disabled={disabled} onChange={e=>set({...value,skill:e.target.value})}>{choices.skills.map(k=><option key={k}>{k}</option>)}</select></label>
 <label className="block text-xs">Modificatore<input className={masterField} type="number" min={-50} max={50} step={1} value={value.modifier} disabled={disabled} onChange={e=>set({...value,modifier:Number(e.target.value)})}/></label>
 </fieldset>;
}
export function ApprovalForm({entry,disabled,save}:{entry:Entry;disabled:boolean;save:(a:Approval|null)=>void}){
 const c=entry.choices;
 const [activity,setActivity]=useState(entry.description),[difficulty,setDifficulty]=useState(1),[p,setP]=useState(()=>c?initial(c.pokemon):{attribute:'',skill:'',modifier:0}),[t,setT]=useState(()=>c?initial(c.trainer):{attribute:'',skill:'',modifier:0});
 return <form className="space-y-2" onSubmit={e=>{e.preventDefault();if(c&&activity.trim()&&!disabled)save({activity,difficulty,pokemonTest:p,trainerTest:t});}}>
 {c?<><label className="block text-xs">Sfida<input className={masterField} maxLength={1000} value={activity} disabled={disabled} onChange={e=>setActivity(e.target.value)}/></label>
 <label className="block text-xs">Difficoltà<input className={masterField} type="number" min={1} max={50} step={1} value={difficulty} disabled={disabled} onChange={e=>setDifficulty(Number(e.target.value))}/></label>
 <TestFields label="Prova Pokémon" choices={c.pokemon} value={p} set={setP} disabled={disabled}/><TestFields label="Prova allenatore" choices={c.trainer} value={t} set={setT} disabled={disabled}/>
 <button className={silphAction} type="submit" disabled={disabled||!activity.trim()||!Number.isInteger(difficulty)||difficulty<1||difficulty>50}>Approva allenamento</button></>:<p className="text-xs">Pokémon o condizioni non disponibili.</p>}
 <button type="button" className={silphSecondary} disabled={disabled} onClick={()=>save(null)}>Rifiuta richiesta</button></form>;
}
function RollForm({s,disabled,submit,will}:{s:Session;will?:number;disabled:boolean;submit:(mode:string,evidence:unknown,pushFate:boolean)=>void}){
 const [pushFate,setPushFate]=useState(false);
 const [mode,setMode]=useState('digital'),[manual,setManual]=useState(''),[successes,setSuccesses]=useState(0);
 const dice=manual.trim()?manual.trim().split(/[\s,]+/).map(Number):[];
 const valid=mode==='digital'||(mode==='successes'?Number.isInteger(successes)&&successes>=0&&successes<=s.result.pool:dice.length===s.result.pool&&dice.every(d=>Number.isInteger(d)&&d>=1&&d<=6));
 return <div className="space-y-2">
 <div className="rounded-xl border border-cyan-500/30 bg-slate-900 p-3 space-y-2"><p className="font-bold text-sm text-cyan-200">{s.result.phase==='pokemon'?'Prova Pokémon · tentativo '+s.result.attempt+'/2':'Prova allenatore'}</p><p className="text-xs text-slate-300">{attrs[s.result.test.attribute]??s.result.test.attribute} + {s.result.test.skill}{s.result.test.modifier?' · Modificatore '+s.result.test.modifier:''}</p><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-xs text-slate-400">{s.result.phase==='pokemon'?'Difficoltà '+s.result.difficulty+' successi':'Bonus difficoltà: +'+s.result.difficulty+' TP'} · WP {will??'—'}</span><strong className="flex items-center gap-2 text-2xl font-mono text-cyan-200"><Dices className="size-5"/>{s.result.pool} D6</strong></div></div>
 <label className="block text-xs">Modalità<select className={masterField} value={mode} disabled={disabled} onChange={e=>setMode(e.target.value)}><option value="digital">Dadi digitali</option><option value="manual">Dadi fisici</option><option value="successes">Successi dichiarati</option></select></label>
 {mode==='manual'&&<label className="block text-xs">Facce dei dadi, separate da virgole<input className={masterField} value={manual} disabled={disabled} onChange={e=>setManual(e.target.value)}/></label>}
 {mode==='successes'&&<label className="block text-xs">Successi<input className={masterField} type="number" min={0} max={s.result.pool} value={successes} disabled={disabled} onChange={e=>setSuccesses(Number(e.target.value))}/></label>}
 <label className="flex gap-2 text-xs"><input type="checkbox" checked={pushFate} disabled={disabled||s.result.pool<1||will===0&&!pushFate} onChange={event=>setPushFate(event.target.checked)}/>Pushing Fate · 1 WP · +1 successo protetto</label>
 <button className={silphAction} disabled={disabled||!valid||pushFate&&will===0} onClick={()=>submit(mode,mode==='digital'?null:mode==='manual'?dice:successes,pushFate)}>{mode==='digital'?'Tira '+s.result.pool+' D6':'Registra prova'}</button></div>;
}
export function TrainingReconcile({s,disabled,save}:{s:Session;disabled:boolean;save:(command:unknown)=>void}){
 const [note,setNote]=useState(''),[reason,setReason]=useState('window_or_day');
 return <div className="space-y-2"><label className="block text-xs">Decisione Master<select className={masterField} value={reason} onChange={e=>setReason(e.target.value)} disabled={disabled}><option value="window_or_day">Riautorizza la stessa fase</option><option value="access_revoked">Accesso revocato (verificato dal server)</option><option value="domain_impossible">Proprietà o PG non più valido</option></select></label><label className="block text-xs">Motivazione<textarea className={masterField} value={note} maxLength={1000} disabled={disabled} onChange={e=>setNote(e.target.value)}/></label><button className={silphAction} disabled={disabled||!note.trim()} onClick={()=>save({revision:s.revision,action:reason==='window_or_day'?'resume':'force_close',reason,note})}>Conferma riconciliazione</button></div>;
}
export function TrainingWorkspace({client,membership,onChanged}:{client:BoundCampaignClient;membership:Membership;onChanged:()=>void}){
 const master=membership.role==='master',prefix=master?'/api/admin/activities/training':'/api/activities/training';
 const [data,setData]=useState<Catalogue|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<number[]>([]),[description,setDescription]=useState('');
 const live=useRef(false),lock=useRef(false);
 const sync=useMemo(()=>new SceneSync(),[client,prefix]);
 async function load(){await sync.read(()=>client.scoped<Catalogue>(prefix),v=>{if(live.current&&sync.isActive())setData(old=>sameScene(old,v));},e=>{throw e;});}
 async function run(path?:string,body?:unknown){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{if(path){sync.invalidate();await client.scoped(prefix+'/'+path,'POST',body);if(live.current&&sync.isActive()){onChanged();if(path==='request'){setSelected([]);setDescription('');}}}await load();}
  catch(e){if(live.current&&sync.isActive()){setData(null);setError(e instanceof CampaignSessionError?e.message:'Operazione non confermata. Aggiorna il registro prima di riprovare.');}}
  finally{lock.current=false;if(live.current&&sync.isActive())setBusy(false);}
 }
 useEffect(()=>{live.current=true;sync.activate();let first=true;const stop=visiblePoll(async()=>{if(first){first=false;return run();}if(!lock.current)await load().catch(e=>{if(live.current&&sync.isActive()){setError(String(e));setData(null);}});},3000);return()=>{live.current=false;sync.dispose();stop();};},[client,sync]);
 const budget=data?.budget?.budget,windowState=data?.budget?.window;
 const disabled=busy||!data?.writable||membership.status==='archived';
 const open=!disabled&&!!data?.budget?.available&&data.day!==null&&!!budget&&!!windowState;
 const context=()=>({day:data!.day,windowRevision:windowState!.revision,budgetRevision:budget!.revision});
 const key=()=>crypto.randomUUID();
 if(data?.ready===false)return <PokemonTrainingWorkspace client={client} membership={membership} sessions={data.sessions} requests={data.requests} onChanged={()=>{void run();onChanged();}}/>;
 return <section aria-label="Allenamento Pokémon" className={silphPanel+' p-3 space-y-3 min-w-0'}>
 <div className="flex flex-wrap justify-between gap-2"><h5 className="font-mono text-cyan-200">Allenamento Pokémon</h5><DeviceHeaderButton kind="refresh" className={silphSecondary} disabled={busy} onClick={()=>void run()}>Aggiorna allenamento</DeviceHeaderButton></div>
 {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}
 {data?.ready&&<>
 {!master&&<div className="space-y-2"><p className="text-sm">Richiesta gratuita · 2 UT per Pokémon all'avvio.</p>
 <div className="flex items-center justify-between gap-2 font-mono text-xs"><span className="uppercase text-amber-300">Seleziona Pokémon</span><span className="text-cyan-200">{selected.length} selezionati · {selected.length*2} UT</span></div>
 <div role="group" aria-label="Pokémon da allenare" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">{data.pokemon.map(p=><TrainingPokemonCard key={p.id} pokemon={p} checked={selected.includes(p.id)} disabled={!open} onChange={checked=>setSelected(old=>checked?[...old,p.id]:old.filter(id=>id!==p.id))}/>)}</div>
 {!data.pokemon.length&&<p className="text-xs text-slate-400">Nessun Pokémon disponibile per l'allenamento. Ogni Pokémon deve essere fuori dalla Poké Ball, in modalità «Segue» o «Resta» nel tuo luogo, non impegnato in una lotta e non già allenato oggi.</p>}
 <label className="block text-xs">Descrizione dell'allenamento<textarea className={masterField} maxLength={1000} value={description} disabled={!open} onChange={e=>setDescription(e.target.value)}/></label>
 <button className={silphAction} disabled={!open||!description.trim()||!selected.length||2*selected.length>(budget?.remainingUT??0)||selected.some(id=>!data.pokemon.some(p=>p.id===id))} onClick={()=>void run('request',{requestKey:key(),command:{...context(),pokemonIds:selected,description}})}>Richiedi allenamento</button></div>}
 {data.entries.length===0&&<p className="text-sm">Nessuna richiesta o sessione.</p>}
 {data.entries.map(e=><article key={e.id} className="border border-slate-700 rounded p-3 space-y-2">
 <p className="font-mono text-cyan-200 break-words">{e.pokemonName}{master?' · '+e.trainerName:''}</p>
 <p className="text-xs">{e.session?.suspended?'Sospeso':statuses[e.session?.status??e.status]??e.status} · Giorno {e.day}</p><p className="text-sm break-words">{e.description}</p>
 {e.approval&&<p className="text-xs">{e.approval.activity} · Difficoltà {e.approval.difficulty}</p>}
 {master&&e.status==='requested'&&<ApprovalForm key={e.id+':'+e.revision} entry={e} disabled={disabled} save={approval=>void run('decide',{entryId:e.id,revision:e.revision,approval})}/>}
 {!master&&e.status==='approved'&&<button className={silphAction} disabled={!open||(budget?.remainingUT??0)<2} onClick={()=>void run('start',{requestKey:key(),command:{...context(),entryId:e.id,entryRevision:e.revision}})}>Avvia · 2 UT</button>}
 {e.session&&<><p className="text-xs">2 UT addebitate · WP Pokémon {e.will?.pokemon??'—'} · WP allenatore {e.will?.trainer??'—'}</p>
 {e.session.result.rolls.map((r,i)=><p key={i} className="text-xs">{r.phase==='pokemon'?'Pokémon':'Allenatore'} · tentativo {r.attempt}: {r.successes} successi{r.dice?' ('+r.dice.join(', ')+')':''}</p>)}
 {master&&e.session.status==='succeeded'&&<p className="text-sm">TP guadagnati: {e.session.result.earned}</p>}
 {!master&&['succeeded','failed'].includes(e.session.status)&&<div role="status" className={'rounded-xl border p-3 space-y-2 '+(e.session.status==='succeeded'?'border-emerald-500/40 bg-emerald-950/20':'border-rose-500/40 bg-rose-950/20')}><strong className="flex items-center gap-2">{e.session.status==='succeeded'?<CheckCircle2 className="size-5 text-emerald-300"/>:<XCircle className="size-5 text-rose-300"/>}{e.session.status==='succeeded'?'Allenamento completato':'Allenamento fallito'}</strong><div className="grid grid-cols-3 gap-2 text-xs font-mono">{[['TP ottenuti',e.session.result.earned],['WP Pokémon',e.session.result.willRecovery?.pokemon?.recovered??0],['WP allenatore',e.session.result.willRecovery?.trainer?.recovered??0]].map(([label,n])=><div key={label} className="rounded-lg border border-slate-800 bg-slate-900 p-2"><span className="block text-slate-400">{label}</span><strong className="block text-lg text-cyan-200">+{n}</strong></div>)}</div></div>}
 {!master&&e.session.status==='started'&&!e.session.suspended&&<RollForm key={e.session.id+':'+e.session.revision} s={e.session} will={e.will?.[e.session.result.phase==='pokemon'?'pokemon':'trainer']} disabled={!open} submit={(mode,evidence,pushFate)=>void run('roll',{requestKey:key(),sessionId:e.session!.id,command:{revision:e.session!.revision,windowRevision:windowState!.revision,phase:e.session!.result.phase,attempt:e.session!.result.attempt,mode,evidence,pushFate}})}/>}
 {e.session.suspended&&<p className="text-xs text-amber-300">Richiede riconciliazione del Master.</p>}{master&&e.session.status==='started'&&<TrainingReconcile key={e.session.id+':'+e.session.revision} s={e.session} disabled={disabled} save={command=>void run('reconcile',{sessionId:e.session!.id,requestKey:key(),command})}/>}</>}
 </article>)}</>}
 </section>;
}
