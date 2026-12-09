import {useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {silphCompactAction,silphSecondary} from '../silphTheme';
import {masterField as field,FieldGroup} from '../MasterRecordFields';
import {PuzzleAttempt,type Challenge} from './puzzles/PuzzleAttempt';
import {TERMINAL_THEMES,type TerminalThemeId} from './terminalThemes';
type Policy={id:number;titleVisible:boolean;readable:boolean;acquirable:boolean;reveal:string;seconds:number;replay:boolean};
type Config={theme:string;mode:string;prompt:string;palette:string[];itemId:number|null;documents:Policy[]};
type MasterData={ready:boolean;revision:number|null;config:Config|null;hasSecret:boolean;documents:{id:number;title:string}[];catalog:{themes:string[];accessModes:string[];revealModes:string[]}};
const initial=():Config=>({theme:'corporate',mode:'free',prompt:'',palette:[],itemId:null,documents:[]});
const secretModes=['password','pin','symbols','security_question','colors','external_clue'];
export function MasterTerminal({client,id,readOnly}:{client:BoundCampaignClient;id:number;readOnly:boolean}){
 const path='/api/admin/entities/'+id+'/terminal';
 const [data,setData]=useState<MasterData|null>(null),[config,setConfig]=useState<Config>(initial),[answer,setAnswer]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{const r=await client.scoped<MasterData>(path);setData(r);setConfig(r.config??initial());setAnswer('');};
 useEffect(()=>{setData(null);void load().catch(e=>setError(String(e)));},[client,id]);
 const change=(p:Partial<Config>)=>setConfig(old=>({...old,...p}));
 const update=(id:number,p:Partial<Policy>)=>change({documents:config.documents.map(d=>d.id===id?{...d,...p}:d)});
 const save=async()=>{if(busy||readOnly||!data?.ready)return;setBusy(true);setError('');try{await client.scoped(path,'POST',{expectedRevision:data.revision,config,answer});await load();}catch(e){setError(String(e));}finally{setBusy(false);}};
 return <FieldGroup title="Profilo terminale · configurazione riservata">
 {!data?.ready?<p>{error||'Terminale non inizializzato.'}</p>:<fieldset disabled={readOnly||busy} className="space-y-2">
 <label>Tema<select className={field} value={config.theme} onChange={e=>change({theme:e.target.value})}>{data.catalog.themes.map(t=><option key={t} value={t}>{TERMINAL_THEMES[t as TerminalThemeId]?.label??t}</option>)}</select></label>
 <label>Modalità accesso<select className={field} value={config.mode} onChange={e=>{change({mode:e.target.value,itemId:null});setAnswer('');}}>{data.catalog.accessModes.map(t=><option key={t}>{t}</option>)}</select></label>
 <label>Domanda / indizio pubblico<input className={field} value={config.prompt} onChange={e=>change({prompt:e.target.value})}/></label>
 {secretModes.includes(config.mode)&&<label>Risposta (vuoto per mantenere quella esistente)<input className={field} type="password" autoComplete="new-password" value={answer} onChange={e=>setAnswer(e.target.value)}/></label>}
 {['symbols','colors'].includes(config.mode)&&<label>Palette (separata da virgole)<input className={field} value={config.palette.join(',')} onChange={e=>change({palette:e.target.value.split(',').map(s=>s.trim())})}/></label>}
 {config.mode==='virtual_item'&&<label>ID oggetto ARCHIVE / inventario reale<input className={field} type="number" min={1} value={config.itemId??''} onChange={e=>change({itemId:e.target.value?Number(e.target.value):null})}/></label>}
 <p>Documenti ARCHIVE</p><select className={field} value="" onChange={e=>{if(e.target.value)change({documents:[...config.documents,{id:Number(e.target.value),titleVisible:false,readable:false,acquirable:false,reveal:'permanent',seconds:0,replay:false}]});}}><option value="">Aggiungi documento</option>{data.documents.filter(d=>!config.documents.some(p=>p.id===Number(d.id))).map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select>
 {config.documents.map(d=><div key={d.id} className="border rounded border-slate-800 p-2 space-y-1 text-xs"><b>{data.documents.find(x=>Number(x.id)===d.id)?.title??'Documento non disponibile'}</b>
 <label className="block"><input type="checkbox" checked={d.titleVisible} onChange={e=>update(d.id,{titleVisible:e.target.checked,...(!e.target.checked?{readable:false,acquirable:false}:{})})}/> Titolo visibile</label>
 <label className="block"><input type="checkbox" disabled={!d.titleVisible} checked={d.readable} onChange={e=>update(d.id,{readable:e.target.checked,...(!e.target.checked?{acquirable:false}:{})})}/> Consultabile</label>
 <label className="block"><input type="checkbox" disabled={!d.readable} checked={d.acquirable} onChange={e=>update(d.id,{acquirable:e.target.checked})}/> Acquisibile con conferma Master</label>
 <select className={field} value={d.reveal} onChange={e=>update(d.id,{reveal:e.target.value,seconds:e.target.value==='permanent'?0:15})}>{data.catalog.revealModes.map(r=><option key={r}>{r}</option>)}</select>
 {d.reveal!=='permanent'&&<><label>Secondi<input className={field} type="number" min={1} max={86400} value={d.seconds} onChange={e=>update(d.id,{seconds:Number(e.target.value)})}/></label><label><input type="checkbox" checked={d.replay} onChange={e=>update(d.id,{replay:e.target.checked})}/> Replay consentito</label></>}
 <button className={silphSecondary} onClick={()=>change({documents:config.documents.filter(p=>p.id!==d.id)})}>Rimuovi</button></div>)}
 <button className={silphCompactAction} onClick={()=>void save()}>Salva profilo e revoca vecchi accessi</button>
 </fieldset>}{error&&<p role="alert">{error}</p>}</FieldGroup>;
}
type PlayerData={theme:TerminalThemeId;mode:string;prompt:string;palette:string[];granted:boolean;documents:{id:number;title:string;readable:boolean;acquirable:boolean;replay:boolean}[];items:{id:number;name:string}[]};
type OpenDoc={id:number;title:string;text:string|null;reveal:string;expiresAt:number|null;serverNow:number;filePath:string|null};
export function PlayerTerminal({client,id,onClose}:{client:BoundCampaignClient;id:number;onClose:()=>void}){
 const path='/api/entities/'+id+'/terminal';
 const [data,setData]=useState<PlayerData|null>(null),[answer,setAnswer]=useState(''),[stock,setStock]=useState<number|null>(null),[doc,setDoc]=useState<OpenDoc|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[remaining,setRemaining]=useState<number|null>(null);
 const [challenge,setChallenge]=useState<Challenge|null>(null);
 const [file,setFile]=useState<string|null>(null);const active=useRef(true);
 useEffect(()=>{active.current=true;let running=false;const refresh=async()=>{if(running)return;running=true;try{const d=await client.scoped<PlayerData>(path);if(active.current){setData(d);setDoc(old=>!d.granted||old&&!d.documents.some(x=>x.id===old.id&&x.readable)?null:old);}}catch(e){if(active.current){setData(null);setDoc(null);setError(String(e));}}finally{running=false;}};void refresh();const t=window.setInterval(refresh,2000);return()=>{active.current=false;window.clearInterval(t);};},[client,id]);
 useEffect(()=>{if(!doc||doc.expiresAt===null){setRemaining(null);return;}const end=performance.now()+Math.max(0,doc.expiresAt-doc.serverNow)*1000;const tick=()=>{const n=Math.max(0,Math.ceil((end-performance.now())/1000));setRemaining(n);if(n===0){setNotice(doc.reveal==='simulated_delete'?'File eliminato dalla memoria temporanea':doc.reveal==='power_loss'?'Caduta di tensione sul modulo archivio':'Finestra di visualizzazione scaduta');setDoc(null);}};tick();const t=window.setInterval(tick,250);return()=>window.clearInterval(t);},[doc]);
 useEffect(()=>{let alive=true;let url:string|null=null;setFile(null);if(doc?.filePath)void client.media(doc.filePath).then(v=>{if(!alive){client.releaseMedia(v);return;}url=v;setFile(v);}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;if(url)client.releaseMedia(url);};},[client,doc?.filePath]);
 const receipt=useRef<{fingerprint:string;requestKey:string}|null>(null);
 async function request(purpose:'unlock'|'copy',documentId?:number){if(busy)return;setBusy(true);setError('');try{const body={action:'start',entityId:id,type:'ACCESS',terminalPurpose:purpose,...(purpose==='copy'?{documentId}:data?.mode==='virtual_item'?{inventoryId:stock}:secretModes.includes(data?.mode??'')?{answer}:{})};const fingerprint=JSON.stringify(body);if(receipt.current?.fingerprint!==fingerprint)receipt.current={fingerprint,requestKey:crypto.randomUUID()};const r=await client.scoped<{challenge?:Challenge}>('/api/entities/operations','POST',{...body,requestKey:receipt.current.requestKey});if(r.challenge)setChallenge(r.challenge);receipt.current=null;setNotice('Richiesta inviata alla regia Master.');setAnswer('');}catch(e){setError(String(e));}finally{setBusy(false);}}
 async function open(id:number,replay=false){if(busy)return;setBusy(true);setDoc(null);try{const d=await client.scoped<OpenDoc>(path,'POST',{documentId:id,replay});if(active.current)setDoc(d);}catch(e){setError(String(e));}finally{setBusy(false);}}
 const theme=TERMINAL_THEMES[data?.theme??'corporate']??TERMINAL_THEMES.corporate;
 return <section className={theme.bgCanvas+' '+theme.border+' '+theme.bodyText+' border rounded p-3 space-y-2'}><div className="flex justify-between"><b className={theme.accentText}>{theme.label}</b><button className={silphSecondary} onClick={onClose}>Chiudi</button></div>
 {challenge&&data&&!data.granted&&<PuzzleAttempt key={challenge.operationId} client={client} initial={challenge} onClose={()=>setChallenge(null)}/>}
 {data&&!data.granted&&!challenge&&<><p>{data.prompt||'ACCESS · autorizzazione richiesta'}</p>{secretModes.includes(data.mode)&&<input aria-label="Credenziale terminale" className={field} type={data.mode==='pin'?'password':'text'} value={answer} onChange={e=>setAnswer(e.target.value)}/>}
 {['symbols','colors'].includes(data.mode)&&data.palette.map(v=><button key={v} className={silphSecondary} onClick={()=>setAnswer(old=>old+v)}>{v}</button>)}
 {data.mode==='virtual_item'&&<select className={field} value={stock??''} onChange={e=>setStock(e.target.value?Number(e.target.value):null)}><option value="">Seleziona oggetto</option>{data.items.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select>}
 <button className={silphCompactAction} disabled={busy||data.mode==='virtual_item'&&stock===null} onClick={()=>void request('unlock')}>Richiedi accesso</button></>}
 {data?.granted&&<><p>Accesso autorizzato</p>{data.documents.map(d=><div key={d.id} className="flex flex-wrap gap-2 items-center text-xs"><span>{d.title}{!d.readable?' · protetto':''}</span>{d.readable&&<button className={silphSecondary} disabled={busy} onClick={()=>void open(d.id)}>Consulta</button>}{d.readable&&d.replay&&<button className={silphSecondary} disabled={busy} onClick={()=>void open(d.id,true)}>Replay</button>}</div>)}</>}
 {doc&&data?.granted&&data.documents.some(d=>d.id===doc.id&&d.readable)&&<article className={theme.bgPanel+' p-3 rounded space-y-2'}><b>{doc.title}</b>{remaining!==null&&<p>Rivelazione: {remaining}s</p>}<pre className={'whitespace-pre-wrap break-words text-sm '+(doc.reveal==='glitch_video'?'animate-pulse contrast-150':doc.reveal==='blinking_code'?'animate-pulse':doc.reveal==='progressive_corrupt'&&remaining!==null&&remaining<(doc.expiresAt!-doc.serverNow)*0.45?'blur-[2px] opacity-60 contrast-150':'')}>{doc.text}</pre>{file&&<iframe title="Allegato autorizzato" src={file} sandbox="" className="w-full min-h-64 border border-slate-700"/>}{data.documents.some(d=>d.id===doc.id&&d.acquirable)&&<button className={silphCompactAction} disabled={busy} onClick={()=>void request('copy',doc.id)}>Richiedi acquisizione in ARCHIVE</button>}<button className={silphSecondary} onClick={()=>setDoc(null)}>Chiudi documento</button></article>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>;
}
